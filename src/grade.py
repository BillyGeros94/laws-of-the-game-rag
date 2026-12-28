"""Grade the search results with a language model: which passages actually answer the question?

The searches find candidates by wording; a small reranker then failed on everyday words
("dives" against a passage that says "simulation") and on questions that need two rules.
A language model reads the question and each candidate and scores it:

    3  states the rule the question asks about (or one of the rules it needs)
    2  states part of it, or something needed to apply it
    1  same topic, but does not help answer
    0  unrelated

Retrieval keeps the passages scored GRADE_MIN or more (at most MAX_SOURCES). When there are none,
or grading fails, it falls back to the top hybrid search results (src/retrieve.py), and the answer
model refuses if they do not answer. The model only grades: answers are still written from the
passage text.
"""
import json
import re
import sys

from openai import BadRequestError

from config import GRADE_MODEL, GRADE_PASSAGE_CHARS
from lexical import expand, terms

PIECE_CHARS = 250   # a long line (a flattened table) is looked at in pieces of this size

GRADE_PROMPT = """You grade passages from the IFAB Laws of the Game and related IFAB documents for a question.

Score every passage:
3 = it states the rule the question asks about, or one of the rules the answer needs
2 = it states part of that rule, or something needed to apply it
1 = same topic, but it does not help answer the question
0 = unrelated

- People ask in everyday words; the Laws use their own terms (a dive is simulation, being
  booked is a caution, being sent off is a sending-off, the ref or a linesman is a match
  official). Grade by meaning, not by shared words.
- When the question is whether something is a foul, a handball or a penalty, the passage that says what makes it
  an offence is a 3: careless, reckless or excessive force for a push, trip, charge or any other contact between
  players; the handball definition for a ball on the hand or arm; the holding advice for shirt pulling.
- When it asks about a card, also give 3 to a list of cautions or sending-off offences that names the act.
- When it asks how a referee should judge or whether referees may differ, the passage on the referee's opinion is a 3.
- A question may need two rules (for example what happens, and how play restarts): give 3 to
  a passage for each.
- Grade only what each passage says. Do not use your own knowledge of the Laws to fill gaps.
- If the question is not about the rules of football, every passage is 0.

Reply with JSON only, a score for every passage number: {"scores": {"1": 0, "2": 3, ...}}"""


def excerpt(text, wanted):
    """At most GRADE_PASSAGE_CHARS of a passage: its opening, then the lines that share the most terms
    with the question, in their own order. Cutting every passage after its opening hid rules that
    stand further down, such as the last case of a list."""
    if len(text) <= GRADE_PASSAGE_CHARS:
        return text
    pieces = []                                       # (line number, piece)
    for n, line in enumerate(text.split("\n")):
        while len(line) > PIECE_CHARS:
            cut = line.rfind(" ", 0, PIECE_CHARS)
            cut = cut if cut > 0 else PIECE_CHARS
            pieces.append((n, line[:cut]))
            line = line[cut:].lstrip(" ")
        pieces.append((n, line))
    shared = [len(wanted & set(terms(piece))) for _, piece in pieces]
    chosen, length = {0}, len(pieces[0][1])
    for i in sorted(range(1, len(pieces)), key=lambda i: (-shared[i], i)):
        if length + 1 + len(pieces[i][1]) <= GRADE_PASSAGE_CHARS:
            chosen.add(i)
            length += 1 + len(pieces[i][1])
    out, last = "", None
    for i in sorted(chosen):
        if last is not None:
            out += " ...\n" if i > last + 1 else " " if pieces[i][0] == pieces[last][0] else "\n"
        out += pieces[i][1]
        last = i
    return out if last == len(pieces) - 1 else out + " ..."


def format_passages(passages, question):
    """Numbered passages, each with its location line and the part of its text that fits the question."""
    wanted = set(terms(expand(question)))
    blocks = []
    for number, (location, text) in enumerate(passages, start=1):
        blocks.append(f"[{number}] {location}\n{excerpt(text, wanted)}")
    return "\n\n".join(blocks)


def parse_scores(content, count):
    """{position: score} for positions 0..count-1, or None if the reply is unusable.

    Scores outside 0-3 and unknown numbers are ignored; passages it did not score count as 0.
    A reply that scores fewer than half of the passages is treated as a failure."""
    match = re.search(r"\{.*\}", content or "", flags=re.DOTALL)
    if not match:
        return None
    try:
        raw = json.loads(match.group(0)).get("scores")
    except (json.JSONDecodeError, AttributeError):
        return None
    if not isinstance(raw, dict):
        return None
    scores = {}
    for key, value in raw.items():
        try:
            position, score = int(key) - 1, int(value)
        except (TypeError, ValueError):
            continue
        if 0 <= position < count and 0 <= score <= 3:
            scores[position] = score
    if len(scores) < count / 2:
        return None
    return {position: scores.get(position, 0) for position in range(count)}


def grade(question, passages, effort="low"):
    """Scores for passages, a list of (location line, text). Returns {position: score}, or
    None when the call fails or the reply is unusable; the caller then falls back."""
    from generate import get_client   # here, not at the top: generate imports retrieve
    request = dict(
        model=GRADE_MODEL,
        temperature=0,
        max_completion_tokens=2000,   # gpt-oss counts its reasoning here
        extra_body={"reasoning_effort": effort},
        messages=[{"role": "system", "content": GRADE_PROMPT},
                  {"role": "user", "content": f"Question: {question}\n\nPassages:\n\n"
                                              f"{format_passages(passages, question)}"}],
    )
    for json_mode in (True, False):   # the provider rejects replies failing its JSON check
        try:
            extra = {"response_format": {"type": "json_object"}} if json_mode else {}
            response = get_client().chat.completions.create(**request, **extra)
        except BadRequestError:
            continue
        except Exception as error:   # rate limit, network, missing key
            print(f"grading skipped: {type(error).__name__}", file=sys.stderr)
            return None
        scores = parse_scores(response.choices[0].message.content, len(passages))
        if scores is not None:
            return scores
    print("grading skipped: the model's reply was unusable", file=sys.stderr)
    return None
