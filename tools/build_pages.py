"""Build the site's static pages: the 17 Laws (web/laws/), How it answers (web/how/) and Not found (web/404.html).

The Laws pages show the same passages the search reads (functions/_data/chunks.json), so they can never
disagree with the answers. The text is repaired only where extraction broke it: the overlap between two
passages of one long block is shown once, the page's running head ("Offside") is taken out of the
sentences it was glued to, and headings run into their first sentence are split off.

Run from the repository root after the index changes:
    python tools/build_pages.py
"""
import html
import json
import re
from pathlib import Path
from urllib.parse import quote

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"
SITE = "https://laws.vasilisgerontatis.com"   # the Pages project's address (og:url and og:image need it whole)
REPO = "https://github.com/BillyGeros94/laws-of-the-game-rag"
IFAB = "https://www.theifab.com/laws-of-the-game-documents/"

# What each Law covers, in plain words.
LAWS = [
    ("The Field of Play", "The pitch: its surface, markings and sizes, the goal and penalty areas, the goals, the flagposts and the technical area."),
    ("The Ball", "The ball's size, weight and pressure, and what happens when it bursts or becomes defective during a match."),
    ("The Players", "How many players a team has, substitutions and how they are made, and extra people who come onto the pitch."),
    ("The Players' Equipment", "What players must wear and what they may not: compulsory kit, colours, jewellery and other equipment."),
    ("The Referee", "The referee's authority, powers and duties, including when to play advantage and how injured players are dealt with."),
    ("The Other Match Officials", "The assistant referees, the fourth official, the additional assistant referees and the video match officials."),
    ("The Duration of the Match", "Two halves of 45 minutes, the half-time break, time added for stoppages, and abandoned matches."),
    ("The Start and Restart of Play", "The kick-off and the dropped ball: when each is used and how it is taken."),
    ("The Ball in and out of Play", "When the ball is out of play, and when it stays in play, including when it touches a match official."),
    ("Determining the Outcome of a Match", "When a goal is scored, which team wins, and how a tie is settled, including kicks from the penalty mark."),
    ("Offside", "When a player is in an offside position, when that becomes an offence, when there is no offence, and the free kick."),
    ("Fouls and Misconduct", "Direct and indirect free kick offences, handball, cautions and sendings-off, and denying an obvious goal-scoring opportunity."),
    ("Free Kicks", "Direct and indirect free kicks: the signals, how they are taken, the 9.15 m distance and the offences."),
    ("The Penalty Kick", "How a penalty kick is taken, where everyone must be, and what follows an offence by the kicker, the goalkeeper or anyone else."),
    ("The Throw-in", "When a throw-in is given, how it is taken, and the offences."),
    ("The Goal Kick", "When a goal kick is given, how it is taken, and the offences."),
    ("The Corner Kick", "When a corner kick is given, how it is taken, and the offences."),
]

# Questions to try: from the evaluation sets (data/eval/calls.csv and questions.csv), where one fits the Law.
QUESTIONS = {
    1: ["How far is the penalty mark from the midpoint between the goalposts?", "How big is the penalty area?"],
    2: ["The match ball bursts during play. How is play restarted?"],
    3: ["What is the minimum number of players a team must have for a match to start or continue?",
        "A substitute runs onto the pitch without the referee's permission. What card?"],
    4: ["What items make up a player's compulsory equipment?"],
    5: ["A player is fouled but his team still has a clear attacking chance. What should the referee do?",
        "In which situations does an injured player not have to leave the field of play after assessment or treatment?"],
    6: ["What are the duties of the assistant referees?"],
    7: ["How long does a match last?"],
    8: ["The kick-off is shot straight into the opponents' goal. Does it count?",
        "A dropped ball is kicked straight into the opponents' goal without touching anyone else. Does it count?"],
    9: ["The ball is on the touchline, not over it. Is it still in play?",
        "The ball rebounds off the crossbar and stays on the field. Is it still in play?",
        "What happens if the ball touches the referee and goes directly into the goal?"],
    10: ["The ball is on the goal line between the posts but has not wholly crossed it. Is it a goal?",
         "The goalkeeper throws the ball the length of the pitch straight into the opponents' goal. Does it count?"],
    11: ["A striker is level with the second-last defender when the ball is played to him. Is he offside?",
         "Can a player be offside if he receives the ball straight from a throw-in?",
         "A shot hits the post and the rebound falls to an attacker who was in an offside position when his team-mate shot. He scores. Is it offside?"],
    12: ["A player takes his shirt off to celebrate a goal. Does he get a card?",
         "Inside the penalty area a defender trips an attacker while genuinely trying to play the ball and denies an obvious goal-scoring opportunity. What card?",
         "When is touching the ball with the hand or arm a handball offence?",
         "What is the penalty for a player who dives to win a free kick?"],
    13: ["A defender trips an attacker just outside the penalty area. Is it a penalty?",
         "A player pushes an opponent in the back in midfield. What free kick is given?"],
    14: ["The goalkeeper comes off his line early at a penalty and saves it. What happens?",
         "At a penalty a defender enters the penalty area too early and the kick is scored. What happens?"],
    15: ["A throw-in goes directly into the opponents' goal without touching anyone. What is given?",
         "The ball goes over the touchline after a defender last touched it. What is the restart?"],
    16: ["A goal kick goes all the way into the opponents' goal without anyone touching it. Does the goal count?",
         "A player takes a goal kick and it goes directly into his own goal. What is given?"],
    17: ["A defender is the last to touch the ball before it goes over his own goal line, not into the goal. What is the restart?",
         "The goalkeeper holds the ball in his hands inside his area for more than eight seconds. What is given?"],
}

# The test results shown on How it answers: 87 questions, first unseen, then again after the improvements (update after each run).
TESTS = {
    "unseen": ("71 of 87", "questions answered correctly the first time the system saw them (82%)"),
    "calls": ("74 of 87", "answered correctly after the improvements, on the same questions (85%)"),
    "refused": ("5 of 5", "questions the Laws can't answer were refused, not guessed"),
    "wrong": ("7 of 87", "were given a wrong ruling after the improvements"),
}

e = lambda s: html.escape(str(s), quote=True)


# ---------------------------------------------------------------- page shell
THEME_BTN = """<button class="theme" type="button" aria-label="Theme">
        <svg class="auto" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor"/></svg>
        <svg class="moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>
        <svg class="sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>
      </button>"""


PASSAGES = len(json.loads((ROOT / "functions" / "_data" / "chunks.json").read_text(encoding="utf-8")))


def page(*, title, description, path, image, current, body, script="/assets/page.js", passages=PASSAGES):
    here = ' aria-current="page"'
    nav = "".join(
        f'<a href="{href}"{here if key == current else ""}>{label}</a>'
        for key, href, label in (("ask", "/", "Ask"), ("laws", "/laws/", "The 17 Laws"), ("referee", "/referee/", "You're the referee"), ("how", "/how/", "How it answers")))
    full = f"{title} · Laws of the Game" if title != "Laws of the Game" else title
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{e(full)}</title>
<meta name="description" content="{e(description)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Laws of the Game">
<meta property="og:locale" content="en_GB">
<meta property="og:title" content="{e(title)}">
<meta property="og:description" content="{e(description)}">
<meta property="og:url" content="{SITE}{path}">
<meta property="og:image" content="{SITE}/assets/share/{image}.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Laws of the Game: {e(title)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{e(title)}">
<meta name="twitter:description" content="{e(description)}">
<meta name="twitter:image" content="{SITE}/assets/share/{image}.png">
<meta name="color-scheme" content="dark light">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="preload" href="/assets/fonts/mona-sans.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/assets/fonts/hanken-grotesk.woff2" as="font" type="font/woff2" crossorigin>
<script src="/assets/theme.js"></script>
<link rel="stylesheet" href="/assets/app.css">
<script type="module" src="{script}"></script>
<script defer src="/assets/track.js" data-to="https://site-analytics.billymatrix7.workers.dev/hit"></script>
</head>
<body>
<a class="skip" href="#main">Skip to the content</a>
<div class="wrap">
  <header class="top">
    <a class="brand" href="/" aria-label="Laws of the Game, home"><svg class="mark" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="7" fill="#15151b"/><path d="M4.7 20.2C4.7 12.6 8.7 7.6 14.3 6L15 8.6C11.9 9.8 10.4 12 10.1 15A5.2 5.2 0 1 1 4.7 20.2ZM16.7 20.2C16.7 12.6 20.7 7.6 26.3 6L27 8.6C23.9 9.8 22.4 12 22.1 15A5.2 5.2 0 1 1 16.7 20.2Z" fill="#ff8ad8"/></svg>LAWS OF THE GAME</a>
    <button class="menu" type="button" aria-expanded="false" aria-controls="nav"><span aria-hidden="true"></span>Menu</button>
    <nav class="nav" id="nav" aria-label="Main">{nav}</nav>
    <div class="meta"><span class="mono">IFAB 2026/27 · {passages} passages</span>
      {THEME_BTN}</div>
  </header>

  <main id="main">
{body}
  </main>

  <footer>
    <p>Answers come only from the IFAB Laws of the Game 2026/27, IFAB circulars 32 to 34 and two IFAB trial documents. Not an official IFAB service; check the Laws for any match decision.</p>
    <p>Questions and answers are saved for up to 180 days, so they can be shared and the app can improve. Please leave out personal details. Visits are counted without cookies.</p>
    <a class="mono" href="{REPO}">Source on GitHub</a>
  </footer>
</div>
</body>
</html>
"""


def scene_figure(family, call, label=None):
    """An empty pitch that page.js fills with a drawn call."""
    extra = f' data-label="{e(label)}"' if label else ""
    return (f'<figure class="pitch scene mini" data-family="{e(family)}" data-call="{e(call)}"{extra}>'
            '<svg viewBox="0 0 105 68" role="img" aria-label="Illustration"><g class="lines"></g><g class="play"></g></svg>'
            '<div class="labels" aria-hidden="true"></div><span class="tag call"></span>'
            '<button type="button" class="replay" aria-label="Replay the illustration">↻<span class="rl"> Replay</span></button></figure>')


# ---------------------------------------------------------------- the Laws' text
def overlap(prev, cur, least=30):
    """Length of the longest end of prev that cur starts with (a long block split with overlap)."""
    top = min(len(prev), len(cur))
    for k in range(top, least - 1, -1):
        if prev.endswith(cur[:k]):
            return k
    return 0


HEAD_LINE = re.compile(r"^(\d{1,2})\.\s+([A-Z][^.:;•]{2,60})$")

# The referee and assistant referee signal pages are pictures; extraction kept only their captions,
# run together ("FREE KICK FREE KICK CORNER KICK..."). Each caption line is replaced, word for word, here;
# the build warns about any run of capitals left, so a re-index that changes these lines is caught.
DIAGRAM = "⟦diagram⟧The signal diagrams are pictures in the IFAB book; only their captions were extracted, so they are left out here."
REPAIRS = [
    ("Review – TV Signal NEW CORNER KICK NEW PENALTY KICKNEW THROW-IN Penalty kick Other equipment Referees may be permitted to use:",
     "⟦h3⟧Other equipment\nReferees may be permitted to use:"),
    ("Refer to graphics for approved referee signals. Review – TV Signal NEW CORNER KICK NEW PENALTY KICKNEW THROW-INThrow-in",
     "Refer to graphics for approved referee signals.\n" + DIAGRAM),
    ("Advantage (1) FREE KICK Advantage (2) FREE KICK Indirect free kick FREE KICK FREE KICK Direct free kick\n", ""),
    ("Red and yellow card CORNER KICK GOAL KICK OFFSIDE PENALTY KICK• Check – /f_inger to ear, other hand/arm extended Review – TV Signal Check: finger to ear, other hand/arm extended Corner kick Goal kick CORNER KICK GOAL KICK OFFSIDE PENALTY KICK Review – TV Signal NEW CORNER KICK NEW PENALTY KICKNEW THROW-IN", ""),
    ("Free kick for attacking team Substitution Free kick for defending team FREE KICK FREE KICK CORNER KICK GOAL KICK OFFSIDE PENALTY KICK1 2 2 1\n", ""),
    ("CORNER KICK GOAL KICK OFFSIDE PENALTY KICK FREE KICK Corner kick Goal kick Throw-in for defending teamThrow-in for attacking team FREE KICK FREE KICK\n",
     DIAGRAM + "\n"),
    ("CORNER KICK GOAL KICK OFFSIDE PENALTY KICKCORNER KICK GOAL KICK OFFSIDE PENALTY KICK FREE KICKFREE KICK Offside in the middle of the field Offside Offside on the near side of the field Offside on the far side of the field 2c2b 1 2a", ""),
]
# Diagram captions the chunker took for sub-headings (see the README's known limitations).
NOT_SUBHEADINGS = {"Free kick for attacking team"}


def law_sections(chunks, title):
    """The Law's passages as [{heading, pages:[lo,hi], blocks:[(kind, text)]}] in book order."""
    running = re.compile(r"([.:;,)\]’”])[ \t]+" + re.escape(title) + r"(?=\n|$)")
    groups, prev = [], ""
    cur = {"heading": "", "pages": [None, None], "blocks": [], "sub": ""}

    def new_group(heading):
        nonlocal cur
        if cur["blocks"] or cur["heading"]:
            groups.append(cur)
        cur = {"heading": heading, "pages": [None, None], "blocks": [], "sub": ""}

    for c in chunks:
        raw = c["text"]
        text = raw[overlap(prev, raw):].strip()
        prev = raw
        text = running.sub(r"\1", text)
        for old, new in REPAIRS:
            text = text.replace(old, new)
        heading = (c["heading"] or "").strip()
        if heading and heading != cur["heading"]:
            new_group(heading)
        if heading and text.startswith(heading):
            text = text[len(heading):].lstrip()
        sub = (c["subheading"] or "").strip()
        if sub in NOT_SUBHEADINGS:
            sub = ""
        if sub and sub != cur["sub"]:
            cur["sub"] = sub
            cur["blocks"].append(("h3", sub))
            if text.startswith(sub):
                text = text[len(sub):].lstrip()
        lo, hi = cur["pages"]
        cur["pages"] = [min(lo or 999, c["page_start"]), max(hi or 0, c["page_end"])]
        lines = [line.strip() for line in text.split("\n") if line.strip()]
        # a passage that starts inside an item repeats the item's own line, which the page already shows
        if len(lines) > 1 and lines[0].startswith("•") and lines[1].startswith("◦") and ("li", lines[0].lstrip("• ").strip()) in cur["blocks"]:
            lines = lines[1:]
        for line in lines:
            if line == title:
                continue
            m = HEAD_LINE.match(line)
            if m and line != cur["heading"]:
                new_group(line)
                cur["pages"] = [c["page_start"], c["page_end"]]
                continue
            if line.startswith("⟦h3⟧"):
                cur["sub"] = line[4:]
                cur["blocks"].append(("h3", line[4:]))
            elif line.startswith("⟦diagram⟧"):
                cur["blocks"].append(("diag", line[9:]))
            elif line.startswith("•"):
                cur["blocks"].append(("li", line.lstrip("• ").strip()))
            elif line.startswith("◦"):          # an item inside the one above it
                cur["blocks"].append(("li2", line.lstrip("◦ ").strip()))
            elif line.startswith("*"):
                cur["blocks"].append(("fn", line))
            else:
                cur["blocks"].append(("p", line))
    new_group("")
    return [g for g in groups if g["blocks"]]


def pages_label(lo, hi):
    return f"p. {lo}" if lo == hi else f"pp. {lo}–{hi}"


def blocks_html(blocks):
    out, in_list, inner, loose = [], False, False, False
    for kind, text in blocks:
        if kind == "li2" and not inner and not (out and out[-1].endswith("</li>") and in_list and not loose):
            kind = "li"                       # its opening line is a paragraph: a list of its own, set in
            if not loose:
                if in_list:
                    out.append("</ul>")
                out.append('<ul class="set-in">'); in_list = loose = True
        elif loose:
            out.append("</ul>"); in_list = loose = False
        if kind in ("li", "li2") and not in_list:
            out.append("<ul>"); in_list = True
        if inner and kind != "li2":
            out.append("</ul></li>"); inner = False
        if kind == "li2":
            if not inner:
                out[-1] = out[-1][:-len("</li>")]      # inside the item above, which stays open around it
                out.append("<ul>"); inner = True
            out.append(f"<li>{e(text)}</li>")
            continue
        if kind != "li" and in_list:
            out.append("</ul>"); in_list = False
        if kind == "li":
            out.append(f"<li>{e(text)}</li>")
        elif kind == "h3":
            out.append(f"<h3>{e(text)}</h3>")
        elif kind == "diag":
            out.append(f'<p class="diag mono">{e(text)}</p>')
        elif kind == "fn":
            out.append(f'<p class="fn">{e(text)}</p>')
        else:
            out.append(f"<p>{e(text)}</p>")
    if inner:
        out.append("</ul></li>")
    if in_list:
        out.append("</ul>")
    return "\n".join(out)


def heading_title(h):
    return re.sub(r"^\d{1,2}\.\s+", "", h)


# ---------------------------------------------------------------- pages
def law_page(n, sections, n_passages, span, scenes):
    name, plain = LAWS[n - 1]
    figs = ""
    if scenes:
        mixed = len({s["family"] for s in scenes}) > 1   # name the family only where it tells two calls apart
        items = "\n".join(
            f'<div class="sfig">{scene_figure(s["family"], s["call"])}<p class="cap"><b>{e(s["call"])}</b>'
            + (f'<span class="mono">{e(s["label"])}</span>' if mixed else "") + "</p></div>"
            for s in scenes)
        figs = f"""
    <section class="scenes" aria-labelledby="sc-h">
      <h2 class="mono" id="sc-h">Law {n}, drawn · tap one to replay it</h2>
      <div class="scenegrid">
{items}
      </div>
      <p class="mono illus-note">Illustrations: typical cases, not every case.</p>
    </section>"""
    tries = "\n".join(f'<li><a href="/?q={quote(q)}">{e(q)}</a></li>' for q in QUESTIONS.get(n, []))
    toc = "\n".join(
        f'<li><a href="#s-{i}">{e(heading_title(s["heading"]) or "Introduction")}</a></li>'
        for i, s in enumerate(sections, 1))
    def section_html(i, s):
        where = pages_label(*s["pages"])
        top = (f'<h2>{e(s["heading"])}<span class="mono">{where}</span></h2>' if s["heading"]
               else f'<p class="mono pg">{where}</p>')
        return f'<section id="s-{i}">\n{top}\n{blocks_html(s["blocks"])}\n</section>'
    text = "\n".join(section_html(i, s) for i, s in enumerate(sections, 1))
    prev_link = f'<a href="/laws/{n - 1}/"><span class="mono">← Law {n - 1}</span>{e(LAWS[n - 2][0])}</a>' if n > 1 else '<span></span>'
    next_link = f'<a class="nx" href="/laws/{n + 1}/"><span class="mono">Law {n + 1} →</span>{e(LAWS[n][0])}</a>' if n < 17 else '<a class="nx" href="/how/"><span class="mono">Next →</span>How it answers</a>'
    body = f"""    <p class="crumbs mono"><a href="/laws/">The 17 Laws</a> / Law {n}</p>
    <section class="lawhead">
      <b class="lawno" aria-hidden="true">{n}</b>
      <div>
        <p class="mono">Law {n} · {pages_label(*span)} · {n_passages} passages</p>
        <h1 class="ptitle">{e(name)}</h1>
        <p class="lede">{e(plain)}</p>
      </div>
    </section>{figs}
    <div class="lawbody">
      <aside class="lawside">
        <h2 class="mono">Questions to try</h2>
        <ul class="tries">
{tries}
        </ul>
        <h2 class="mono">In this Law</h2>
        <ol class="toc">
{toc}
        </ol>
      </aside>
      <article class="paper lawtext">
        <p class="mono note">The text the answers are built from, as extracted from the IFAB book; its diagrams and layout are lost. The official Laws are at <a href="{IFAB}">theifab.com</a>.</p>
{text}
      </article>
    </div>
    <nav class="pager" aria-label="Other Laws">{prev_link}{next_link}</nav>"""
    return page(title=f"Law {n}: {name}", description=f"Law {n}, {name}: {plain}", path=f"/laws/{n}/",
                image="laws", current="laws", body=body)


def laws_index(counts):
    cards = "\n".join(
        f'<a class="lawcard" href="/laws/{i}/"><b>{i}</b><span><strong>{e(name)}</strong><small>{e(plain)}</small>'
        f'<em class="mono">{counts[i]} passages</em></span></a>'
        for i, (name, plain) in enumerate(LAWS, 1))
    body = f"""    <section class="phead">
      <p class="mono">IFAB Laws of the Game 2026/27</p>
      <h1 class="ptitle">The 17 Laws.</h1>
      <p class="lede">Each Law in plain words, its calls drawn on the pitch, questions to try, and the text the answers are built from.</p>
    </section>
    <div class="lawcards">
{cards}
    </div>
    <p class="mono after">Also read by the search: the VAR protocol, the practical guidelines for match officials, the glossary, IFAB circulars 32 to 34 and two trial protocols.</p>"""
    return page(title="The 17 Laws", description="The 17 Laws of the Game in plain words, with their calls drawn and the text the answers are built from.",
                path="/laws/", image="laws", current="laws", body=body)


def how_page():
    stats = "\n".join(f'<div><b>{e(v)}</b><span>{e(t)}</span></div>' for v, t in TESTS.values())
    body = f"""    <section class="phead">
      <p class="mono">How it answers</p>
      <h1 class="ptitle">Four steps. Every time.</h1>
      <p class="lede">It answers only from the Laws of the Game. When the Laws don't say, it says so instead of guessing.</p>
    </section>

    <ol class="howsteps">
      <li><span class="mono">01 · Search</span><h2>Find the passages</h2>
        <p>Your question is compared with {PASSAGES} passages from the Laws of the Game 2026/27, three IFAB circulars and two trial protocols, both by meaning and by exact words. The sixteen closest go on. A question nowhere near anything in the Laws is refused here.</p></li>
      <li><span class="mono">02 · Grade</span><h2>Keep the ones that answer</h2>
        <p>A language model reads those sixteen, and the passages on the referee's judgement, and scores how well each one answers the question. The ones that state the rule go on with the best search results, at most six in all. A rule the answer can't do without, such as the list of yellow-card offences, is always kept.</p></li>
      <li><span class="mono">03 · Answer</span><h2>Write from them alone</h2>
        <p>A larger model writes the answer from those passages and nothing else, citing each one by number. If they don't answer the question, it must say <q>The provided documents do not contain this.</q></p></li>
      <li><span class="mono">04 · Check</span><h2>Prove every line</h2>
        <p>Every quote in the answer is looked up word for word in its passage and marked only if it is there. The call (offside, a red card, a penalty) must come from a fixed list, quote a passage that was read, and belong to a Law that can make it. If any check fails, no call is shown.</p></li>
    </ol>

    <section class="howsec" aria-labelledby="t-h">
      <h2 class="mono" id="t-h">The tests</h2>
      <div class="stats">
{stats}
      </div>
      <p class="small">Measured in December 2026 on 87 questions written after the system was built, each with its expected ruling and the words of the Law behind it. A partly correct answer counts as half. The first test showed what to improve, so the second score is on questions that guided the work. It declines far fewer questions than before, and gives two more wrong rulings: seven, up from five. Since 28 December 2026 it also says when a decision is left to the referee. That version was checked on 14 questions, 13 of them right, and not on all 87.</p>
    </section>

    <section class="howsec" aria-labelledby="c-h">
      <h2 class="mono" id="c-h">What it can't do</h2>
      <ul class="cant">
        <li><b>See the match.</b> It judges the situation you describe. Many calls turn on details, and on the referee's opinion; when they do, it says it depends.</li>
        <li><b>Go beyond these documents.</b> No competition rules, suspensions, other sports, futsal or match news.</li>
        <li><b>Read the diagrams.</b> About 30 pages of the book have images (handball, signals); their pictures are lost, only their words are read.</li>
        <li><b>Be always right.</b> Language models make mistakes, even with these checks. For a real match decision, check the Laws.</li>
        <li><b>Draw your exact case.</b> The pitch drawings are illustrations: one typical case of the call, not your situation.</li>
        <li><b>Answer in other languages.</b> The search model reads English only.</li>
      </ul>
    </section>

    <section class="howsec" aria-labelledby="u-h">
      <h2 class="mono" id="u-h">Under the hood</h2>
      <dl class="hood">
        <div><dt class="mono">Search</dt><dd>bge-small embeddings and keyword (BM25) search, merged</dd></div>
        <div><dt class="mono">Grade</dt><dd>gpt-oss-20b</dd></div>
        <div><dt class="mono">Call</dt><dd>qwen3.8-27b</dd></div>
        <div><dt class="mono">Answer</dt><dd>gpt-oss-120b, temperature 0</dd></div>
        <div><dt class="mono">Runs on</dt><dd>Cloudflare Pages, Workers AI and Groq; answers saved for 180 days</dd></div>
      </dl>
      <p class="small">The design choices, the full evaluation and its failures are in the <a href="{REPO}#readme">README</a>.</p>
    </section>"""
    return page(title="How it answers", description="Search, grade, answer, check: how every answer is built only from the Laws of the Game, and how it is tested.",
                path="/how/", image="how", current="how", body=body)


def referee_page():
    body = f"""    <div class="phead"><p class="mono" id="g-kicker">Five situations a round</p>
      <h1 class="ptitle">You're the referee.</h1>
      <p class="lede">Read what happened, make the call, then see what the Laws say. Nobody has a yellow card yet, unless it says so.</p></div>
    <noscript><p class="lede">The game needs JavaScript. The Laws themselves are on <a href="/laws/">the 17 Laws</a>.</p></noscript>
    <section class="game" id="game" aria-label="The game" hidden>
      <div class="gplay" id="g-play">
        <article class="paper">
          <div class="gtop"><span class="mono" id="g-count"></span><span class="gdots" id="g-dots" aria-hidden="true"></span></div>
          <h2 id="g-q" tabindex="-1"></h2>
          <div class="gcalls" id="g-calls" role="group" aria-label="Your call"></div>
          <div class="gresult" id="g-result" aria-live="polite"></div>
        </article>
        <figure class="pitch scene" id="g-scene">
          <svg viewBox="0 0 105 68" role="img" aria-label="Illustration"><g class="lines"></g><g class="play"></g></svg>
          <div class="labels" aria-hidden="true"></div>
          <span class="tag illus"></span><span class="tag call"></span>
          <button type="button" class="replay" aria-label="Replay the illustration">↻<span class="rl"> Replay</span></button>
        </figure>
      </div>
      <article class="paper gend" id="g-end" hidden></article>
    </section>"""
    return page(title="You're the referee", description="Five situations. You make the call, then see what the Laws of the Game say.",
                path="/referee/", image="home", current="referee", body=body, script="/assets/referee.js")


def not_found():
    body = f"""    <section class="nf">
      <div>
        <p class="mono">404 · Not found</p>
        <h1 class="ptitle">Out of play.</h1>
        <p class="lede">This page has gone wholly over the line. Restart from the Ask page.</p>
        <p class="nf-acts"><a class="btn solid" href="/">Restart from the Ask page →</a> <a class="btn" href="/laws/">The 17 Laws</a></p>
      </div>
      {scene_figure("in_play", "Out of play", "This page")}
    </section>"""
    return page(title="Out of play", description="This page is not on the pitch.", path="/404", image="home",
                current=None, body=body)


def write(rel, text):
    p = WEB / rel
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(text, encoding="utf-8", newline="\n")


def main():
    chunks = json.loads((ROOT / "functions" / "_data" / "chunks.json").read_text(encoding="utf-8"))
    scenes = json.loads((ROOT / "tools" / "scenes.json").read_text(encoding="utf-8"))
    counts, problems = {}, []
    everything = "\n".join(c["text"] for c in chunks)
    problems += [f"repair no longer matches: {old[:70]}" for old, _ in REPAIRS if old not in everything]
    for n in range(1, 18):
        mine = [c for c in chunks if c["doc_type"] == "laws" and re.match(rf"Law {n}\s+\|", c["section"])]
        title = re.sub(r"^Law \d+\s*\|\s*", "", mine[0]["section"]).strip()
        sections = law_sections(mine, title)
        span = (min(c["page_start"] for c in mine), max(c["page_end"] for c in mine))
        counts[n] = len(mine)
        for s in sections:
            for kind, text in s["blocks"]:
                if re.search(r"\b[A-Z]{3,}(?:[ -][A-Z]{2,}){2,}", text):
                    problems.append(f"Law {n}: capitals run: {text[:90]}")
        write(f"laws/{n}/index.html", law_page(n, sections, len(mine), span, scenes.get(str(n), [])))
    write("laws/index.html", laws_index(counts))
    write("how/index.html", how_page())
    write("referee/index.html", referee_page())
    write("404.html", not_found())
    print(f"wrote 17 Laws pages, the Laws index, How it answers, the referee game and 404 ({sum(counts.values())} passages)")
    for p in problems:
        print("check:", p)


if __name__ == "__main__":
    main()
