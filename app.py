"""Laws of the Game: ask a question about the IFAB Laws, get an answer that cites its passages.

Run locally from the project folder:  streamlit run app.py
"""
import os
import sys
from pathlib import Path

import streamlit as st
from openai import APIError, RateLimitError

# The pipeline modules live in src/ and use paths relative to the project folder
# (index/, data/), so make both work wherever the app is started from.
ROOT = Path(__file__).resolve().parent
os.chdir(ROOT)
sys.path.insert(0, str(ROOT / "src"))

from config import REFUSAL   # noqa: E402  (needs the path set above)
from generate import is_refusal   # noqa: E402
from rag import answer       # noqa: E402
from retrieve import get_corpus, get_model, pages   # noqa: E402
import ui                    # noqa: E402

BRAND = "Laws of the Game"
GLYPH = ('<path class="s" d="M8 8.5h10M8 12.5h10M8 16.5h6" stroke-width="2" stroke-linecap="round"/>')  # a page of text
EXAMPLES = [   # (topic, question)
    ("Substitutes", "How many substitutes can a team use?"),
    ("Offside", "Is a player offside when receiving the ball from a throw-in?"),
    ("Handball", "When is handling the ball not an offence?"),
    ("Restarts", "What happens if the ball hits the referee and a goal is scored?"),
]

st.set_page_config(page_title="Laws of the Game · Answers with citations", page_icon=":material/menu_book:")


@st.cache_resource(show_spinner="Loading the Laws...")
def warm_up():
    """Load the embedding model and the index once per server process."""
    get_model()
    get_corpus()
    return True


def show_sources(hits, refused, by_gate):
    """The retrieved passages as numbered rows; each opens to the text the model was given."""
    ui.label("Sources")
    if by_gate:
        note = "No passage was close enough to answer from. The nearest ones are listed below."
    elif refused:
        note = "The passages reviewed for this question. None of them answers it."
    else:
        note = "The passages the answer is drawn from. Numbers in the answer refer to this list."
    st.markdown(f'<div class="lead">{note}</div>', unsafe_allow_html=True)
    for number, hit in enumerate(hits, start=1):
        score = f"relevance {hit['grade']}/3" if "grade" in hit else f"distance {hit['distance']:.3f}"
        with st.expander(f"{number:02d} {hit['title']} · {pages(hit)} · {score}"):
            parts = (hit["section"], hit["heading"], hit.get("subheading", ""))
            where = " › ".join(part for part in parts if part)
            st.markdown(f'<div class="mono">{hit["doc_type"]} · {hit["status"]}</div>'
                        + (f'<div class="note" style="margin:.3rem 0 .6rem">{where}</div>' if where else ""),
                        unsafe_allow_html=True)
            st.text(hit.get("context") or hit["text"])   # what the model was given


ui.apply(width="780px")
ui.top_bar(BRAND, GLYPH)
warm_up()

ui.hero("IFAB Laws of the Game 2026/27 · Circulars 32–34 · Trial protocols",
        "The Laws of the Game,", "answered with citations.",
        "Ask about any Law, restart or sanction. Every answer is drawn only from the official IFAB documents "
        "and cites the passages it comes from, with their pages.")

with st.form("ask", border=False):
    question = st.text_input("Your question", key="question", label_visibility="collapsed",
                             placeholder="Ask about a Law, a restart or a sanction")
    submitted = st.form_submit_button("Ask", type="primary")

asked = None
if submitted:
    asked = question.strip()
    if not asked:
        st.info("Type a question first.")
elif "pending" in st.session_state:
    asked = st.session_state.pop("pending")

if not asked:
    ui.label("Examples")
    with st.container(key="rows"):
        for i, (topic, q) in enumerate(EXAMPLES):
            if st.button(f"`{i + 1:02d}` **{topic}** {q}", key=f"row_{i}", width="stretch"):
                st.session_state.pending = q
                st.rerun()
else:
    try:
        with st.spinner("Searching the Laws..."):
            result = answer(asked)
    except RateLimitError:
        st.warning("The language model has reached its usage limit. A per-minute limit clears within a minute; "
                   "a daily limit resets the next day.")
        st.stop()
    except RuntimeError as error:   # e.g. the API key is not set; the message names no secret
        st.error(str(error))
        st.stop()
    except APIError as error:
        st.error(f"The language model service returned an error ({type(error).__name__}). Please try again shortly.")
        st.stop()

    # Refused by the gate (no model call) or by the model itself. An answer that covers
    # part of the question and refuses the rest is shown as an answer.
    refused = result["refused"] or is_refusal(result["answer"])
    ui.label("Answer")
    st.markdown(f'<div class="note" style="margin:-.3rem 0 .5rem">{asked}</div>', unsafe_allow_html=True)
    if refused:
        st.markdown(f"{REFUSAL} The question may fall outside the Laws, or need different wording.")
    else:
        st.markdown(result["answer"] or "No answer was returned.")
        if result["finish_reason"] == "length":
            st.caption("The answer reached its length limit and may be incomplete.")
    show_sources(result["hits"], refused, by_gate=result["refused"])

ui.foot("Source: The IFAB, Laws of the Game 2026/27 · Independent reference, not affiliated with The IFAB")
