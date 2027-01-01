"""Record the Python prompts, messages, score parsing and refusal checks for the JS parity test.

Writes tests/parity/prompt_fixtures.json (not committed). Needs tests/parity/fixtures.json.
Run from the repository root: python tests/parity/make_prompt_fixtures.py
"""
import json
import sys
from pathlib import Path

sys.path.insert(0, "src")
from config import TOP_K  # noqa: E402
from generate import SYSTEM_PROMPT, build_messages, explained, is_refusal, judge_note, own_part, normalize_citations  # noqa: E402
from grade import GRADE_PROMPT, format_passages, parse_scores  # noqa: E402
from retrieve import breadcrumb, get_corpus  # noqa: E402

OUT = Path("tests/parity/prompt_fixtures.json")


def main():
    chunks, *_ = get_corpus()
    cases = json.loads(Path("tests/parity/fixtures.json").read_text(encoding="utf-8"))["cases"]
    examples = []
    for c in cases:
        passages = [(breadcrumb(chunks[i]), chunks[i]["text"]) for i in c["pool"]]
        hits = [chunks[i] for i in c["hybrid"][:TOP_K]]
        examples.append({
            "question": c["question"], "pool": c["pool"], "hits": c["hybrid"][:TOP_K],
            "grade_user": f"Question: {c['question']}\n\nPassages:\n\n{format_passages(passages, c['question'])}",
            "answer_messages": build_messages(c["question"], hits),
        })

    replies = [
        '{"scores": {"1": 3, "2": 0, "3": 2}}', '{"scores": {"1": 3}}', '{"scores": {"1": "3", "2": " 2 "}}',
        'Sure! {"scores": {"1": 1, "2": 2, "3": 3}} done', '{"scores": {"0": 3, "4": 3, "1": 9, "2": -1, "3": 2}}',
        '{"scores": [3, 2, 1]}', '{"score": {"1": 3}}', 'no json here', '', '{"scores": {"1": 2.7, "2": true, "3": null}}',
        '{"scores": {"1": 3, "2": 3}} {"x": 1}', '{"scores": {"1": 0, "2": 0, "3": 0}}', '{bad json}',
        '{"scores": {"01": 3, "2": 1, "3": "x"}}',
    ]
    parse = [[r, n, parse_scores(r, n)] for r in replies for n in (3, 4)]

    texts = [
        "The provided documents do not contain this.", "The provided documents do not contain this. [1]",
        "**The provided documents do not contain this.**", '"The provided documents do not contain this."',
        "Answer: The provided documents do not contain this.", "**Decision:** The provided documents do not contain this.",
        "The provided documents do not contain this. But Law 11 says [1].", "the provided documents do not contain this.",
        "  The provided documents do not contain this.  ", "A player is offside [1].", "",
        "Decision: Not determinable from the provided documents.",
    ]
    refusals = [[t, is_refusal(t)] for t in texts]
    cites = ["See 【1】 and 【2†L4-L9】 and 【3†source】.", "No marks [1].", "【12】【x】【4†】"]
    citations = [[t, normalize_citations(t)] for t in cites]

    moments = json.loads(Path("tests/parity/moments.json").read_text(encoding="utf-8"))
    sayings = [[q, explained(q), judge_note(q), own_part(q)] for m in moments.values() for q in m["fits"] + m["does_not"]]

    OUT.write_text(json.dumps({
        "grade_prompt": GRADE_PROMPT, "system_prompt": SYSTEM_PROMPT, "examples": examples,
        "parse": [[r, n, None if s is None else [s[p] for p in range(n)]] for r, n, s in parse],
        "refusals": refusals, "citations": citations, "sayings": sayings,
    }, ensure_ascii=False), encoding="utf-8")
    print(f"{len(examples)} examples, {len(parse)} parse cases, {len(refusals)} refusal cases written to {OUT}")


if __name__ == "__main__":
    main()
