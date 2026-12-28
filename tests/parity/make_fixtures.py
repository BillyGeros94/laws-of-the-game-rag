"""Record what the Python search does, step by step, for the JavaScript parity test.

Writes tests/parity/fixtures.json (not committed; rebuild with this script):
  corpus: the BM25 terms of every chunk, the vocabulary and the idf
  cases:  per question, the spelling fixes, keyword query, query terms, query vectors,
          distances, dense order, keyword scores and order, fused candidates, the hybrid
          and dense results, and the grade pool

Run from the repository root: python tests/parity/make_fixtures.py
"""
import csv
import difflib
import json
import random
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, "src")
from config import CANDIDATES, QUERY_PREFIX, TOP_K  # noqa: E402
from lexical import correct_spelling, expand, rrf, terms  # noqa: E402
from retrieve import breadcrumb, distinct, get_corpus, get_model, grade_pool  # noqa: E402

OUT = Path("tests/parity/fixtures.json")

EXTRA = [
    # spelling
    "When is a player offsdie?", "What happens at a penalti kick?", "Can the goalkeper handle a throw-in?",
    "How many substitutes are alowed?", "What is a dropped bal?", "Explain the advantge rule",
    # fan terms
    "Can the keeper pick up a backpass?", "Is diving a booking?", "When is a player sent off?",
    "What counts as time-wasting by the keeper?", "Can the linesman overrule the ref?",
    "What is a professional foul?", "How does a penalty shootout work?", "Is time wasting a caution?",
    # punctuation, case and quotes
    "WHAT IS THE PENALTY AREA?", "the referee’s powers", "player's equipment", "Players\u2019 equipment",
    "goal-line technology", "Law 12 — fouls", "11 v 11?", "Is a 4-4-2 allowed",
    # off-topic and odd input
    "How is offside decided in futsal?", "What's the best pizza in Naples?",
    "τι είναι οφσάιντ", "Ποδόσφαιρο offside κανόνας", "⚽ penalty?", "İstanbul referee rules",
    "café rules", "naïve handball question", "", "    ", "?!?", "a",
    # long and repetitive
    "offside " * 40, "Can a player be offside from a throw-in, a goal kick or a corner kick, and what "
    "happens if the ball rebounds off the goalkeeper or a defender after a deliberate save?",
    "handball handball handball deliberately arm hand shoulder",
    # VAR and trials
    "When can the VAR intervene?", "What is the goalkeeper injury trial?",
    "Can a coach be shown a red card?",
    # keep new cases last: workers_ai_vectors.json follows this order
    # football words the Laws do not use: never respelled, some with the Laws' own term added
    "A striker swears at the ref", "Can a goalie wear an earring?", "The keeper catches a ball that bounced back",
    "He already has a yellow and shouts at the linesman", "A defender runs into the box too early at a penalty",
]


def vector(text):
    return get_model().encode(QUERY_PREFIX + text, normalize_embeddings=True)


def main():
    chunks, vectors, bm25, vocabulary = get_corpus()
    with open("data/eval/questions.csv", encoding="utf-8-sig") as f:
        questions = [row["question"] for row in csv.DictReader(f)]

    cases = []
    for question in questions + EXTRA:
        corrected, fixes = correct_spelling(question, vocabulary)
        expanded = expand(corrected)
        query_terms = terms(expanded)
        v_hybrid = vector(corrected)
        v_dense = vector(question)
        distances = 1 - vectors @ v_hybrid
        dense_order = [int(i) for i in np.argsort(distances, kind="stable")]
        scores = bm25.scores(query_terms)
        keyword_order = [int(i) for i in np.argsort(-scores, kind="stable") if scores[i] > 0]
        candidates = [int(i) for i in rrf(dense_order[:CANDIDATES], keyword_order[:CANDIDATES])]
        dense_distances = 1 - vectors @ v_dense
        dense_only = [int(i) for i in np.argsort(dense_distances, kind="stable")]
        cases.append({
            "question": question,
            "corrected": corrected,
            "fixes": fixes,
            "expanded": expanded,
            "terms": query_terms,
            "vector_hybrid": [float(x) for x in v_hybrid],
            "vector_dense": [float(x) for x in v_dense],
            "distances": [float(x) for x in distances],
            "dense_order": dense_order[:CANDIDATES],
            "keyword_scores": [float(x) for x in scores],
            "keyword_order": keyword_order[:CANDIDATES],
            "candidates": candidates,
            "hybrid": distinct(candidates, chunks, TOP_K),
            "pool": grade_pool(candidates, chunks),
            "dense": distinct(dense_only, chunks, TOP_K),
        })

    # Spelling: generated typos of corpus words plus junk, with difflib's choice for each.
    rng = random.Random(7)
    vocab_list = sorted(vocabulary)
    long_words = [w for w in vocab_list if len(w) >= 5]
    letters = "abcdefghijklmnopqrstuvwxyz"
    typos = set()
    while len(typos) < 500:
        w = list(rng.choice(long_words))
        i = rng.randrange(len(w))
        kind = rng.randrange(4)
        if kind == 0 and len(w) > 5:
            del w[i]
        elif kind == 1 and i + 1 < len(w):
            w[i], w[i + 1] = w[i + 1], w[i]
        elif kind == 2:
            w.insert(i, w[i])
        else:
            w[i] = rng.choice(letters)
        typos.add("".join(w))
    while len(typos) < 600:
        typos.add("".join(rng.choice(letters + "-'0123456789") for _ in range(rng.randrange(5, 16))))
    spelling = [[t, (difflib.get_close_matches(t, vocabulary, n=1, cutoff=0.85) or [None])[0]]
                for t in sorted(typos)]

    corpus = {
        "ids": [c["chunk_id"] for c in chunks],
        "breadcrumbs": [breadcrumb(c) for c in chunks],
        "doc_terms": [dict(d) for d in bm25.docs],
        "idf": bm25.idf,
        "avg_length": bm25.avg_length,
        "vocabulary": sorted(vocabulary),
    }
    OUT.write_text(json.dumps({"corpus": corpus, "cases": cases, "spelling": spelling},
                              ensure_ascii=False), encoding="utf-8")
    print(f"{len(cases)} cases written to {OUT}")


if __name__ == "__main__":
    main()
