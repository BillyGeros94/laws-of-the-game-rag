"""Laws of the Game: ask a question about the IFAB Laws, get an answer that cites its passages.

Run locally from the project folder:  streamlit run app.py
"""
import json
import os
import re
import sys
from pathlib import Path

import streamlit as st
from openai import APIError, RateLimitError

# The pipeline modules live in src/ and use paths relative to the project folder
# (index/, data/), so make both work wherever the app is started from.
ROOT = Path(__file__).resolve().parent
os.chdir(ROOT)
sys.path.insert(0, str(ROOT / "src"))

from config import GRADE_MIN, GRADE_POOL, REFUSAL   # noqa: E402  (needs the path set above)
from generate import generate, is_refusal            # noqa: E402
from highlight import claims, views                  # noqa: E402
from ingest import MIN_INDEX_CHARS                    # noqa: E402  (the same filter the index used)
from rag import gate_refuses                          # noqa: E402
from retrieve import get_corpus, get_model, retrieve  # noqa: E402
import ui                                             # noqa: E402
from ui import esc, show                              # noqa: E402

# Questions tested in the evaluation, with how they came out there: (tag, question, citations, 0 = refused).
CASES = [
    ("Law 9", "What happens if the ball touches the referee and goes directly into the goal?", 1),
    ("Law 11", "When is a player in an offside position?", 1),
    ("Law 12", "For how long may a goalkeeper control the ball with their hands before a corner kick is awarded?", 2),
    ("Law 12", "Can a player be sent off for what they say?", 1),
    ("Law 15", "What happens when a team deliberately delays a throw-in?", 3),
    ("Not in the Laws", "How is offside decided in futsal?", 0),
]
CASE_LAWS = {int(tag.split()[1]) for tag, _, _ in CASES if tag.startswith("Law ")}

st.set_page_config(page_title="Laws of the Game · Answers with citations", page_icon="assets/favicon.png",
                   layout="wide")
ss = st.session_state
ss.setdefault("view", "ask")


@st.cache_resource(show_spinner="Loading the Laws...")
def warm_up():
    """Load the embedding model and the index once per server process."""
    get_model()
    get_corpus()
    return True


@st.cache_data
def library():
    """Passages per Law and in total (from the indexed chunks), and each PDF's official download link."""
    chunks = [c for c in map(json.loads, open("data/processed/chunks.jsonl", encoding="utf-8"))
              if len(c["text"]) >= MIN_INDEX_CHARS]
    laws = {}
    for c in chunks:
        m = re.match(r"Law (\d+)\s*\|\s*(.+)", c["section"])
        if m:
            n = int(m.group(1))
            laws.setdefault(n, [m.group(2).strip(), 0])[1] += 1
    links = dict(re.findall(r"- `([^`]+\.pdf)`: <([^>]+)>", open("data/SOURCES.md", encoding="utf-8").read()))
    return len(chunks), dict(sorted(laws.items())), links


PASSAGES, LAWS, LINKS = library()


# ---- actions (run before the page is drawn) ----
def ask(question):
    ss.update(view="ask", asked=question, result=None, focus=None, hint="", jump="top")


def submit():
    question = ss.get("question", "").strip()
    if question:
        ask(question)
    else:
        ss.hint = "Type a question first."


def home():
    ss.update(view="ask", asked=None, result=None, focus=None, jump="top")


def open_laws(n=None):
    ss.update(view="laws", focus=n, jump=f".st-key-law_{n}" if n else "top")


def open_method():
    ss.update(view="how", jump="top")


def start_law_question(n, name):
    ss.update(view="ask", asked=None, result=None, focus=n, question=f"Under Law {n}, {name}, ",
              hint="Finish the question and press Ask the Laws.", jump="top")


def scroll(target):
    """Streamlit keeps the scroll position across views; move to the top (or to a Law row) once per jump."""
    script = ("<script>(() => { const t = " + json.dumps(target) + "; let tries = 0;"
              " const go = () => { const el = t === 'top' ? null : document.querySelector(t);"
              " if (t !== 'top' && !el && tries++ < 40) return setTimeout(go, 50);"
              " if (el) el.scrollIntoView({block: 'center'});"
              " else document.querySelectorAll('[data-testid=\"stMain\"], [data-testid=\"stAppViewContainer\"]')"
              ".forEach(e => e.scrollTop = 0), window.scrollTo(0, 0); }; go();"
              # on phones the thumb index is a sideways-scrolling row: bring the lit tab into it
              " let waits = 0; const lit = () => { const tab = document.querySelector('.st-key-thumb button[kind=\"primary\"]');"
              " const row = document.querySelector('.st-key-thumb');"
              " if (!tab || !row) { if (waits++ < 120) setTimeout(lit, 250); return; }"
              " if (row.scrollWidth > row.clientWidth) row.scrollLeft = tab.closest('[data-testid=\"stElementContainer\"]')"
              ".offsetLeft - row.clientWidth / 2; }; lit(); })();</script>")
    with st.container(key="jump"):
        st.html(script, unsafe_allow_javascript=True)


# ---- pieces of the answer page ----
def law_of(hit):
    m = re.match(r"Law (\d+)\s*\|\s*(.+)", hit["section"])
    return (int(m.group(1)), m.group(2).strip()) if m else (None, hit["section"] or hit["title"])


def doc_label(hit):
    if hit["doc_type"] == "laws":
        return hit["title"]
    if hit["doc_type"] == "circular":
        m = re.search(r"no\. (\d+)", hit["title"])
        return f"Circular no. {m.group(1)}" if m else hit["title"]
    return "Trial protocol"


def page_label(hit):
    a, b = hit["page_start"], hit["page_end"]
    return str(a) if a == b else f"{a}–{b}"


def where(hit):
    n, name = law_of(hit)
    return f"Law {n} · p.{page_label(hit)}" if n else f"{doc_label(hit)} · p.{page_label(hit)}"


def lines_html(lines):
    out = []
    for text, marked in lines:
        text = esc(text)
        out.append(f"<mark>{text}</mark>" if marked else text)
    joined = ""
    for i, piece in enumerate(out):
        nxt = lines[i + 1][0] if i + 1 < len(lines) else ""
        joined += piece + ("<br>" if nxt.startswith("•") else (" " if nxt else ""))
    return joined


def sheet(hit, number, cited, refused, claim_list):
    n, name = law_of(hit)
    title = f"Law {n} · {name}" if n else name
    heading = re.sub(r"^\d+(\.\d+)?\.?\s*", "", hit["heading"] or "")
    sub = hit.get("subheading") or ""
    hd = " · ".join(x for x in (heading, sub) if x)
    clause = re.match(r"(\d+(?:\.\d+)?)", hit["heading"] or "")
    short, full, cut_top, cut_end = views(hit.get("context") or hit["text"], claim_list if cited and not refused else [])
    grade = hit.get("grade")
    bars = "".join(f'<i class="{"f" if grade is not None and grade >= k else ""}"></i>' for k in (1, 2, 3))
    relevance = (f'<span class="gr" aria-label="Relevance {grade} of 3"><span class="mo">Relevance</span>{bars}</span>'
                 if grade is not None else '<span class="mo" style="color:var(--pmuted)">Not graded</span>')
    trial = '<span class="trial">Trial · not in force</span>' if hit["status"] == "trial" else ""
    link = LINKS.get(hit["filename"])
    pdf = (f'<a href="{esc(link)}#page={hit["page_start"]}" target="_blank" rel="noopener">IFAB PDF p.{hit["page_start"]} ↗</a>'
           if link else "")
    cls = "sheet" + (" cited" if cited and not refused else " dim")
    return f"""
<article class="{cls}" id="src-{number}">
<div class="shd"><span class="mo">{esc(doc_label(hit))}</span><span class="pg">{esc(page_label(hit))}</span></div>
<div class="lawh">{esc(title)}</div>
{f'<p class="hd">{esc(hd)}</p>' if hd else ''}
<div class="txt"><span class="cl">{clause.group(1) if clause else '§'}</span><div>
<p class="ptx short">{'<span class="cut">… </span>' if cut_top else ''}{lines_html(short)}{'<span class="cut"> …</span>' if cut_end else ''}</p>
<p class="ptx full">{lines_html(full)}</p></div></div>
<div class="sft"><span class="sn" aria-label="{'Cited source' if cited else 'Source'} {number}">{number}</span>{relevance}{trial}
<details><summary><span class="more">Full passage</span><span class="less">Less</span></summary></details>{pdf}</div>
</article>"""


def answer_html(text, hits):
    """The answer as Markdown, HTML-escaped, with each [n] turned into a yellow citation chip."""
    text = re.sub(r"^\s*\**\s*(?:Answer|Decision)\s*:?\s*\**\s*:?\s*\n", "", text.strip())
    text = text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")

    def chip(m):
        n = int(m.group(1))
        if not 1 <= n <= len(hits):
            return m.group(0)
        w = esc(where(hits[n - 1]))
        return f'<a class="cite" href="#src-{n}" target="_self" aria-label="Source {n}: {w}">{n}<span class="tip">{w}</span></a>'
    return re.sub(r"\[(\d+)\]", chip, text)


def steps(stage, result=None):
    """The VAR strip's four steps. stage 0: searching and grading; 1: answering; 2: finished."""
    search = ("Searched " if stage else "Searching ", str(PASSAGES), " passages", "done" if stage else "now")
    if result and not result["graded"]:
        grade = ("Grading ", "unavailable", "", "done")
    else:
        grade = ("Graded the best " if stage else "Grading the best ", str(GRADE_POOL), "", "done" if stage else "now")
    if not stage:
        return [search, grade, ("Keep", "", "", ""), ("Answer", "", "", "")]
    if result["by_gate"]:
        keep = ("None ", "close enough", "", "done")
    elif result["kept"]:
        keep = ("Kept ", str(result["kept"]), "", "done")
    else:
        keep = ("None relevant · read ", str(len(result["hits"])), "", "done")
    if stage == 1:
        return [search, grade, keep, ("Answering", "", "", "now")]
    if result["refused"]:
        return [search, grade, keep, ("", "Red card", " · not in the Laws", "done")]
    c = result["citations"]
    return [search, grade, keep, ("Answered · ", str(c), " citation" if c == 1 else " citations", "done")]


def run(question, strip_box):
    """Search, grade and answer, updating the VAR strip as each step finishes."""
    strip_box.markdown(ui.strip("Checking", "", steps(0)), unsafe_allow_html=True)
    hits = retrieve(question)
    graded = any("grade" in h for h in hits)
    result = {"question": question, "hits": hits, "graded": graded, "answer": "", "finish_reason": None,
              "kept": sum(1 for h in hits if h.get("grade", -1) >= GRADE_MIN), "by_gate": gate_refuses(hits)}
    if result["by_gate"]:
        result.update(refused=True, answer=REFUSAL, citations=0)
        return result
    result["refused"] = False
    strip_box.markdown(ui.strip("Checking", "", steps(1, result)), unsafe_allow_html=True)
    out = generate(question, hits)
    result.update(answer=out["answer"], finish_reason=out["finish_reason"])
    # Refused by the model. An answer that covers part of the question and refuses the rest is shown as an answer.
    result["refused"] = is_refusal(result["answer"])
    result["citations"] = len({n for n in map(int, re.findall(r"\[(\d+)\]", result["answer"])) if 1 <= n <= len(hits)})
    return result


def refusal_text(result):
    first = ("These documents don’t answer this. It searched the Laws of the Game 2026/27, Circulars 32–34 "
             "and the two trial protocols.")
    n = len(result["hits"])
    if result["by_gate"]:
        why = "No passage came close enough to the question to answer from, so the answer model was never asked."
    elif result["kept"]:
        why = (f"It kept {result['kept']} passage{'s' if result['kept'] != 1 else ''} as relevant, but the answer model "
               "found nothing in them that answers the question.")
    else:
        why = (f"None of the passages it graded was relevant, and the answer model found nothing to cite in the "
               f"closest {n}.")
    return first, why


def answer_page():
    question = ss.asked
    head = st.empty()
    st.button("New question", key="back", on_click=home)
    show(f'<h1 class="qh">{esc(question)}</h1>')
    strip_box = st.empty()
    result = ss.get("result")
    if result is None:
        try:
            result = run(question, strip_box)
        except RateLimitError:
            stopped(strip_box, "The free language-model key has reached its limit. A per-minute limit clears within a "
                               "minute; a daily limit resets the next day.")
            return
        except RuntimeError as error:   # e.g. the API key is not set; the message names no secret
            stopped(strip_box, str(error))
            return
        except APIError as error:
            stopped(strip_box, f"The language model service returned an error ({type(error).__name__}). "
                               "Please try again shortly.")
            return
        ss.result = result
    strip_box.markdown(ui.strip("Check complete", "done", steps(2, result)), unsafe_allow_html=True)

    hits, refused = result["hits"], result["refused"]
    cited_numbers = set() if refused else {n for n in map(int, re.findall(r"\[(\d+)\]", result["answer"]))}
    lead = next((h for i, h in enumerate(hits, 1) if i in cited_numbers), hits[0] if hits else None)
    if refused or lead is None:
        head.markdown(f'<div class="run"><span class="mo">Not in the Laws</span><span class="dl"></span>'
                      f'<span class="mo">{len(hits)} pages read</span></div>', unsafe_allow_html=True)
    else:
        n, name = law_of(lead)
        left = f"Law {n} · {name}" if n else name
        head.markdown(f'<div class="run"><span class="mo">{esc(left)}</span><span class="dl"></span>'
                      f'<span class="mo">p.{esc(page_label(lead))}</span></div>', unsafe_allow_html=True)

    with st.container(key="result"):
        left, right = st.columns([0.92, 1.08])
        with left:
            if refused:
                first, why = refusal_text(result)
                show('<div class="verdict"><span class="bigcard red" aria-hidden="true"></span><div><b>Not in the Laws</b>'
                     '<span class="mo">Refused · nothing citable</span></div></div>'
                     f'<p class="refp">{esc(first)} {esc(why)}</p>'
                     '<p class="refp">So it shows a red card instead of guessing. The question may fall outside the Laws, or need '
                     'different wording. The pages it read are shown with it.</p>'
                     '<div class="foot2 mo"><span>Off-topic refused in testing: 5 of 5</span>'
                     '<span>Confidently wrong: 0</span></div>')
            else:
                c = result["citations"]
                show('<div class="verdict"><span class="bigcard" aria-hidden="true"></span><div><b>Answered</b>'
                     f'<span class="mo">{c} citation{"s" if c != 1 else ""} · from {len(hits)} '
                     f'passage{"s" if len(hits) != 1 else ""}</span></div></div>')
                with st.container(key="body"):
                    st.markdown(answer_html(result["answer"] or "No answer was returned.", hits), unsafe_allow_html=True)
                    if result["finish_reason"] == "length":
                        st.caption("The answer reached its length limit and may be incomplete.")
                show('<div class="foot2 mo"><span>Graded by gpt-oss-20b</span><span>Written by gpt-oss-120b</span>'
                     '<span>Yellow lines: what the answer relied on</span></div>')
        with right:
            per_source = claims(result["answer"]) if not refused else {}
            cited = [(i, h) for i, h in enumerate(hits, 1) if i in cited_numbers]
            other = [(i, h) for i, h in enumerate(hits, 1) if i not in cited_numbers]
            title = "Closest pages read" if refused else f"The pages it cites · {len(cited)}"
            note = "None citable" if refused else "Click a number to jump"
            parts = [f'<div class="sh" style="border-bottom-width:1px"><span class="mo" style="color:var(--ink)">'
                     f'{title}</span><span class="mo">{note}</span></div><div class="sheets">']
            parts += [sheet(h, i, True, refused, per_source.get(i, [])) for i, h in cited]
            if other and not refused:
                parts.append(f'<div class="mo also">Also kept, not cited · {len(other)}</div>')
            parts += [sheet(h, i, False, refused, []) for i, h in other]
            parts.append("</div>")
            show("".join(parts))


def stopped(strip_box, message):
    strip_box.markdown(ui.strip("Check stopped", "err", steps(0)), unsafe_allow_html=True)
    show(f'<div class="notice">{esc(message)}</div>')
    st.button("Try again", key="retry", on_click=ask, args=(ss.asked,))


def home_page():
    show("""<section class="hero">
<div class="mo">IFAB Laws of the Game 2026/27 · Circulars 32–34 · 2 trial protocols</div>
<h1 class="disp">Ask the Laws.<span class="tail">Every answer cites its page.</span></h1>
<p class="lead">Questions about the rules of football, answered only from The IFAB’s own documents, with the exact lines
marked. If the documents don’t say, it shows a red card instead of guessing.</p></section>""")
    with st.container(key="ask"):
        with st.form("ask_form", border=False):
            box, go = st.columns([1, 0.27])
            box.text_input("Your question", key="question", label_visibility="collapsed",
                           placeholder="When is a player offside?")
            go.form_submit_button("Ask the Laws", type="primary", on_click=submit)
    if ss.get("hint"):
        show(f'<p class="hint">{esc(ss.hint)}</p>')
    show(ui.board([(PASSAGES, "Passages indexed"), (6, "IFAB documents"), ("94%", "On the evaluation"),
                   (0, "Confidently wrong")]))
    show('<section class="sec">' + ui.section_head("Try a case", "Questions from the evaluation") + "</section>")
    with st.container(key="cases"):
        for row in range(0, len(CASES), 2):
            for col, (i, (tag, q, cites)) in zip(st.columns(2), enumerate(CASES[row:row + 2], row)):
                with col, st.container(key=f"case_{i}"):
                    verdict = (f'<span class="mini" aria-hidden="true"></span>Yellow card in testing · {cites} '
                               f'citation{"s" if cites != 1 else ""}' if cites else
                               '<span class="mini red" aria-hidden="true"></span>Red card in testing')
                    show(f'<div class="case" aria-hidden="true"><span class="h"><span class="mo">Case {i + 1:02d} · '
                         f'{esc(tag)}</span><span>↗</span></span><span class="q">{esc(q)}</span>'
                         f'<span class="v mo">{verdict}</span></div>')
                    st.button(q, key=f"casebtn_{i}", on_click=ask, args=(q,))


def laws_page():
    show('<section class="sec" style="padding-top:44px">'
         + ui.section_head("Contents", "The 17 Laws · passages indexed · pick one to ask about it") + "</section>")
    items = list(LAWS.items())
    half = (len(items) + 1) // 2
    with st.container(key="toc"):
        for col, chunk in zip(st.columns(2), (items[:half], items[half:])):
            with col:
                for n, (name, count) in chunk:
                    with st.container(key=f"law_{n}"):
                        on = " on" if ss.get("focus") == n else ""
                        case = '<span class="mo ex">Case</span>' if n in CASE_LAWS else ""
                        show(f'<div class="law{on}" aria-hidden="true"><span class="n">{n}</span>'
                             f'<span class="nm">{esc(name)}{case}</span><span class="dl"></span>'
                             f'<span class="mo">{count}</span></div>')
                        st.button(f"Ask about Law {n}, {name}", key=f"lawbtn_{n}", on_click=start_law_question,
                                  args=(n, name))


def method_page():
    show(f"""<section class="hero">
<div class="mo">Method · 26 hand-written evaluation questions</div>
<h1 class="disp">94% on the evaluation.<span class="tail">Zero confidently wrong.</span></h1>
<p class="lead">Every answer is written only from passages a grader judged relevant. When nothing qualifies, it refuses.
So its one miss is a red card, never an invented rule.</p>
{ui.board([("20/21", "Right passage found"), ("19.5", "Of 21 answers correct"), (0, "Confidently wrong"),
           ("5/5", "Off-topic refused")])}
</section>
<section class="sec">{ui.section_head("How a question is answered", "Set out like a Law")}
<article class="sheet lawsheet">
<div class="shd"><span class="mo">Laws of the Game RAG · Method</span><span class="pg">01</span></div>
<div class="lawh">The answering procedure</div>
<div class="steps">
<span class="cl">1</span><div><h3>Parse</h3><p>Six IFAB PDFs are split into passages, {PASSAGES} of them searchable. Each keeps its Law, section and
heading, so it always knows where it sits in the book.</p></div>
<span class="cl">2</span><div><h3>Search</h3><p>The question is matched by meaning (bge-small embeddings) and by exact wording
(BM25), and the two rankings are merged by reciprocal rank fusion.</p></div>
<span class="cl">3</span><div><h3>Grade</h3><p>gpt-oss-20b scores the best {GRADE_POOL} passages from 0 to 3 and keeps every 2 or 3,
up to six. <mark>This step finds what both searches miss.</mark></p></div>
<span class="cl">4</span><div><h3>Answer or refuse</h3><p>gpt-oss-120b writes only from the kept passages and numbers every
source. If nothing is relevant, it refuses.</p></div>
</div></article></section>
<section class="sec">{ui.section_head("Grading finds what search misses", "Right passage sent · 21 answerable")}
<div class="bars" role="img" aria-label="Right passage sent: dense search 18 of 21, hybrid search 18 of 21, hybrid plus grader 20 of 21">
<div class="bl"><span class="mo">Dense</span><div class="trk"><div class="fl" style="width:85.7%"></div></div><span class="v">18/21</span></div>
<div class="bl"><span class="mo">Hybrid</span><div class="trk"><div class="fl" style="width:85.7%"></div></div><span class="v">18/21</span></div>
<div class="bl"><span class="mo" style="color:var(--ink)">+ Grader</span><div class="trk"><div class="fl y" style="width:95.2%"></div></div><span class="v">20/21</span></div>
</div>
<p class="hint" style="max-width:760px">Both searches miss the simulation rule for “dives to win a free kick” and the
ball-touches-the-referee rule. The grader finds both.</p></section>
<section class="sec">{ui.section_head("Notes and limits")}
<ol class="notes">
<li><span>1</span><div><b>Only 26 questions.</b> One question moves the score by several points.</div></li>
<li><span>2</span><div><b>Tuned on the same questions.</b> There is no separate test set yet.</div></li>
<li><span>3</span><div><b>One known miss.</b> A question that needs two rules at once (the ball touches the referee in the
penalty area) is refused.</div></li>
<li><span>4</span><div><b>The grader is a model.</b> A separate run found 19 of 21, so results vary a little.</div></li>
<li><span>5</span><div><b>A shared free key.</b> About three questions a minute, for every visitor together.</div></li>
<li><span>6</span><div><b>Not the official word.</b> An independent reference, not affiliated with The IFAB.</div></li>
</ol></section>""")


# ---- the page ----
ui.apply()
on_answer = ss.view == "ask" and bool(ss.get("asked"))
with st.container(key="topbar", horizontal=True, vertical_alignment="center", wrap=False):
    st.markdown(ui.BRAND, unsafe_allow_html=True, width="content")
    with st.container(key="nav", horizontal=True, wrap=False, horizontal_alignment="right", gap=None):
        st.button("Ask", key="nav_ask", on_click=home, type="primary" if ss.view == "ask" else "secondary")
        st.button("Laws", key="nav_laws", on_click=open_laws, type="primary" if ss.view == "laws" else "secondary")
        st.button("Method", key="nav_how", on_click=open_method,
                  type="primary" if ss.view == "how" else "secondary")

thumb_slot = st.empty()   # filled after the page, so it can light the Law just answered
if ss.get("jump"):
    scroll(ss.pop("jump"))

warm_up()
if ss.view == "laws":
    laws_page()
elif ss.view == "how":
    method_page()
elif on_answer:
    answer_page()
else:
    home_page()
show(ui.footer())

active_law = ss.get("focus") if ss.view in ("laws", "ask") else None
result = ss.get("result") if on_answer else None
if result and result["hits"] and not result["refused"]:
    cited_first = re.search(r"\[(\d+)\]", result["answer"])
    i = int(cited_first.group(1)) - 1 if cited_first else 0
    active_law = law_of(result["hits"][min(i, len(result["hits"]) - 1)])[0]
with thumb_slot.container(key="thumb"):
    show('<div class="mo lbl">Laws</div>')
    for n, (name, _) in LAWS.items():
        st.button(str(n), key=f"tab_{'c' if n in CASE_LAWS else 'n'}{n}", on_click=open_laws, args=(n,),
                  help=f"Law {n}: {name}", type="primary" if active_law == n else "secondary")
