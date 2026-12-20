"""Reference results of src/highlight.py for the JavaScript port (web/assets/highlight.js).

Cases: generated answers built from real passages (sentences copied, trimmed or reworded, citations in
every pattern: single, back to back, repeated, across paragraphs, none), plus edge texts. Writes
tests/parity/highlight_fixtures.json. Run from the project folder: python tests/parity/make_highlight_fixtures.py
"""
import json
import random
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "src"))
from highlight import claims, marked, segments, views, words  # noqa: E402

chunks = json.loads((ROOT / "functions" / "_data" / "chunks.json").read_text(encoding="utf-8"))
rng = random.Random(11)
FILLER = ["The referee decides.", "In short, play goes on.", "This is covered below.", "**Answer:**",
          "- It depends on the situation.", "Note: competitions may differ.", "\u2022 See the Law.", "\u2014"]


def sentence_from(text):
    lines = segments(text)
    s = rng.choice(lines) if lines else text[:80]
    w = s.split()
    r = rng.random()
    if r < 0.3 and len(w) > 6:      # trimmed
        a = rng.randrange(0, len(w) // 2)
        s = " ".join(w[a:a + rng.randint(4, len(w) - a)])
    elif r < 0.5 and len(w) > 4:    # reworded: some words dropped, some swapped
        w = [x for x in w if rng.random() > 0.25]
        if len(w) > 3:
            i = rng.randrange(len(w) - 1)
            w[i], w[i + 1] = w[i + 1], w[i]
        s = " ".join(w)
    return s


def make_answer(n_sources):
    paras = []
    for _ in range(rng.randint(1, 4)):
        parts = []
        for _ in range(rng.randint(1, 4)):
            kind = rng.random()
            if kind < 0.15:
                parts.append(rng.choice(FILLER))
                continue
            k = rng.randint(1, n_sources + (1 if rng.random() < 0.1 else 0))   # sometimes a number with no source
            text = sentence_from(cases_src[k - 1]["text"]) if k <= n_sources else "Something unrelated about cricket bats."
            cite = rng.choice([f" [{k}]", f" [{k}] [{max(1, k - 1)}]", f"[{k}]", f" [{k}][{k}]", ""])
            quote = rng.random() < 0.3
            parts.append(("\u201c" + text + "\u201d" if quote else text) + cite + rng.choice([".", "", ";"]))
        sep = rng.choice([" ", "\n", " "])
        paras.append(sep.join(parts))
    return "\n\n".join(paras)


cases = []
for _ in range(300):
    n = rng.randint(1, 4)
    cases_src = rng.sample(chunks, n)
    cases.append({"answer": make_answer(n), "passages": [c["text"] for c in cases_src]})

# edge cases
long_text = " ".join(f"Sentence number {i} about substitutes and the technical area rules." for i in range(60))
cases += [
    {"answer": "", "passages": [chunks[0]["text"]]},
    {"answer": "No citations here at all.", "passages": [chunks[1]["text"]]},
    {"answer": "[1]", "passages": [""]},
    {"answer": "x [1] y [2] z [10]", "passages": ["One. Two.", "Three: four; five!", "six"]},
    {"answer": "The substitutes rules in the technical area apply [1].", "passages": [long_text]},
    {"answer": "Emoji \u26bd\U0001f7e5 red card offence serious foul play [1] and more \U0001f600 text [1].",
     "passages": ["A red card \U0001f7e5 is shown for serious foul play. Violent conduct too. Other offences."]},
    {"answer": "Fancy  spaces\u00a0and\ttabs about kick-off restarts play [1]",
     "passages": ["The kick-off\u00a0restarts play.\u2028Next line\u2029para; done: end!  Kick-off   restarts play after a goal."]},
]

out = []
for c in cases:
    cl = claims(c["answer"])
    item = {"answer": c["answer"], "passages": c["passages"], "claims": {str(k): v for k, v in cl.items()},
            "results": []}
    for k, text in enumerate(c["passages"], start=1):
        claim_list = cl.get(k, [])
        lines = segments(text)
        short, full, cut_top, cut_end = views(text, claim_list)
        item["results"].append({"segments": lines, "marked": marked(lines, claim_list),
                                "short": short, "full": full, "cut_top": cut_top, "cut_end": cut_end})
    out.append(item)
out.append({"words": [[t, sorted(words(t))] for t in
                      ["The ball is IN the goal of a team", "Kick-off\u2019s re-start, x-y: ABC def", "\u00c9t\u00e9 na\u00efve caf\u00e9 \u0130stanbul"]]})
(Path(__file__).with_name("highlight_fixtures.json")).write_bytes(
    json.dumps(out, ensure_ascii=False, indent=0).encode("utf-8"))
print(f"{len(out) - 1} cases, {sum(len(c['results']) for c in out[:-1])} passages")
