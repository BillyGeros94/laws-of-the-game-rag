"""Retrieve the passages that answer a question.

Three modes (config.RETRIEVAL_MODE):
- dense:  embedding search only.
- hybrid: embedding search plus BM25 keyword search, merged by reciprocal rank fusion.
- grade:  hybrid, then a language model grades the merged candidates (src/grade.py).
          This is the mode the app uses; dense and hybrid are kept for comparison
          (python src/eval.py --retrieval-only --mode dense).

The index holds about 300 chunks, so every search scores every chunk; no approximate
search is needed. Chroma is only the store the chunks and their vectors are read from.
"""
import re
import sys
from functools import lru_cache

import chromadb
import numpy as np
from sentence_transformers import SentenceTransformer

from config import (CANDIDATES, COLLECTION, GRADE_MIN, GRADE_POOL, INDEX_DIR, MAX_SOURCES, SEARCH_KEEP, MAX_TOP1_DISTANCE,
                    MODEL_NAME, QUERY_PREFIX, RETRIEVAL_MODE, TOP_K)
from grade import grade
from lexical import BM25, correct_spelling, expand, rrf, terms, words

MODES = ("dense", "hybrid", "grade")


def breadcrumb(meta):
    """Location line, e.g. 'Laws of the Game 2026/27 > Law 12 - Fouls and Misconduct >
    4. Disciplinary action > Cautions for unsporting behaviour'. Placed in front of a chunk
    for embedding, keyword search and grading."""
    section = re.sub(r"\s*\|\s*", " - ", meta["section"])
    parts = (meta["title"], section, meta["heading"], meta.get("subheading", ""))
    return " > ".join(part for part in parts if part)


def optional(chunk):
    """True for "Notes and modifications": what a competition may choose (temporary dismissals,
    youth football), not the rule for every match."""
    return chunk["section"] == "Notes and modifications"


def distinct(order, chunks, k):
    """The first k indices whose context the model has not already been given: two small
    chunks from the same sub-section would hand it the same text twice."""
    picked, seen = [], set()
    for i in order:
        context = chunks[i].get("context") or chunks[i]["text"]
        if context not in seen:
            seen.add(context)
            picked.append(i)
            if len(picked) == k:
                break
    return picked


@lru_cache(maxsize=1)
def get_model():
    """Load the embedding model once and reuse it."""
    return SentenceTransformer(MODEL_NAME)


@lru_cache(maxsize=1)
def get_collection():
    """Open the Chroma index once and reuse it."""
    return chromadb.PersistentClient(path=INDEX_DIR).get_collection(COLLECTION)


@lru_cache(maxsize=1)
def get_corpus():
    """Every chunk with its vector, the BM25 index and the corpus vocabulary, loaded once."""
    stored = get_collection().get(include=["documents", "metadatas", "embeddings"])
    chunks = [{"chunk_id": i, "text": t, **m}
              for i, t, m in zip(stored["ids"], stored["documents"], stored["metadatas"])]
    full_texts = [f"{breadcrumb(c)}\n{c['text']}" for c in chunks]
    vectors = np.asarray(stored["embeddings"], dtype=np.float32)
    vocabulary = {w for text in full_texts for w in words(text)}
    return chunks, vectors, BM25(full_texts), vocabulary


# The passages that leave a decision to the referee: when a challenge is a foul, when a ball on the arm
# is an offence, holding, and Law 5 on the referee's opinion. People describe these incidents in too many
# ways for the search ("he leaned on him and he went down"), so the grader always sees them.
JUDGEMENT = ("considered by the referee to be careless",
             "made their body unnaturally bigger",
             "deal firmly with holding offences",
             "based on the opinion of the referee")


# Rules the answer cannot do without, which the grader often leaves out: the list of cautions when the
# question asks about a card, the direct free kick offences when the passage on holding is used, the rule
# that makes such an offence a penalty, and what counts as an obvious goal-scoring opportunity.
ASKS_CARD = re.compile(r"\b(?:cards?|yellow|red|book(?:ed|ing|able)?|caution(?:ed)?|sent off|sending off)\b", re.I)
CAUTION_LIST = "different circumstances when a player must be cautioned for unsporting behaviour"

TOWARDS_GOAL = re.compile(r"\b(?:goal|last (?:man|defender)|clear|through)\b", re.I)
PENALTY_RULE = "if a player commits a direct free kick offence inside their penalty area"
CHANCE_RULE = "distance between the offence and the goal"


def always_read(question, pool, kept, chunks):
    wanted = [CAUTION_LIST] if ASKS_CARD.search(question or "") else []
    if any(JUDGEMENT[2] in chunks[i]["text"] for i in kept):
        wanted.append(JUDGEMENT[0])
    found = [next((i for i in pool if phrase in chunks[i]["text"]), None) for phrase in wanted]
    anywhere = lambda phrase: next((i for i, c in enumerate(chunks) if phrase in c["text"]), None)   # noqa: E731
    contact, arm, holding = (any(p in chunks[i]["text"] for i in kept) for p in JUDGEMENT[:3])
    if re.search(r"\bpenalt", question or "", re.I) and (contact or arm or holding):
        found.append(anywhere(PENALTY_RULE))
    if contact and ASKS_CARD.search(question or "") and TOWARDS_GOAL.search(question):
        found.append(anywhere(CHANCE_RULE))
    return [i for i in found if i is not None and i not in kept]


def grade_pool(candidates, chunks):
    """The passages the grader is shown: the search's best, then the judgement passages it missed."""
    pool = candidates[:GRADE_POOL]
    found = (next((i for i, c in enumerate(chunks) if phrase in c["text"]), None) for phrase in JUDGEMENT)
    missing = [i for i in found if i is not None and i not in pool]
    return pool + missing


def with_search_top(graded, candidates, chunks, needed=()):
    """The graded passages, with the search's SEARCH_KEEP best added at the end when the grader left
    them out: it sometimes gives 0 to the passage that states the rule. The needed passages
    (always_read) come before those. At most MAX_SOURCES."""
    contexts = {chunks[i].get("context") or chunks[i]["text"] for i in graded}
    needed = [i for i in needed if (chunks[i].get("context") or chunks[i]["text"]) not in contexts]
    contexts |= {chunks[i].get("context") or chunks[i]["text"] for i in needed}
    missing = [i for i in distinct(candidates, chunks, SEARCH_KEEP)
               if (chunks[i].get("context") or chunks[i]["text"]) not in contexts]
    # the needed rules take the place of the search's additions before that of a graded passage
    room = MAX_SOURCES - len(needed)
    if needed:
        missing = missing[:max(1, room - len(graded))]
    kept = graded[:room - len(missing)]
    return kept + needed + missing


def retrieve(question, k=TOP_K, mode=RETRIEVAL_MODE):
    """Return the best passages for the question, best first.

    Dense and hybrid mode return k. Grade mode returns every passage graded GRADE_MIN or more,
    up to MAX_SOURCES; when none is, or grading fails, it returns the top k of the hybrid search.

    Each result is a dict: chunk_id, text (the small chunk that was matched), context (the
    surrounding text the model answers from), distance (cosine, smaller is closer), in grade
    mode grade (0-3, from the language model), plus the stored metadata (title, doc_type,
    status, section, heading, subheading, page_start, page_end, filename, date). No two
    results share a context."""
    if mode not in MODES:
        raise ValueError(f"mode must be one of {MODES}, not {mode!r}")
    chunks, vectors, bm25, vocabulary = get_corpus()

    query = question if mode == "dense" else correct_spelling(question, vocabulary)[0]
    vector = get_model().encode(QUERY_PREFIX + query, normalize_embeddings=True)
    # All vectors have unit length, so the dot product is the cosine similarity and
    # 1 - cosine is the same cosine distance Chroma would report
    distances = 1 - vectors @ vector
    dense_order = list(np.argsort(distances))

    grades = {}
    if mode == "dense":
        order = distinct(dense_order, chunks, k)
    else:
        keyword_scores = bm25.scores(terms(expand(query)))
        keyword_order = [i for i in np.argsort(-keyword_scores) if keyword_scores[i] > 0]
        candidates = rrf(dense_order[:CANDIDATES], keyword_order[:CANDIDATES])
        order = distinct(candidates, chunks, k)          # hybrid, and grade mode's fallback

        if mode == "grade":
            pool = grade_pool(candidates, chunks)
            passages = [(breadcrumb(chunks[i]), chunks[i]["text"]) for i in pool]
            graded = grade(question, passages)
            # All zeros although the search found something close: asked once more, with more thinking.
            if graded and not any(graded.values()) and min(distances[i] for i in pool) <= MAX_TOP1_DISTANCE:
                graded = grade(question, passages, "medium") or graded
            if graded is not None:
                grades = {pool[n]: score for n, score in graded.items()}
                # Best grade first; within a grade the Laws come before the optional modifications,
                # then the search order (sorted() is stable).
                kept = [i for i in sorted(pool, key=lambda i: (-grades[i], optional(chunks[i]))) if grades[i] >= GRADE_MIN]
                # Every passage good enough, up to MAX_SOURCES. With none, the grader is not
                # trusted to refuse: it has graded a passage that answers the question 0, and
                # it judges false premises ("six seconds") rather than topics. The hybrid
                # order stands, and the answer model refuses if those passages do not answer.
                if kept:
                    best = distinct(kept, chunks, MAX_SOURCES)
                    order = with_search_top(best, candidates, chunks, always_read(question, pool, best, chunks))

    hits = []
    for i in order:
        hit = {**chunks[i], "distance": float(distances[i])}
        if i in grades:
            hit["grade"] = grades[i]
        hits.append(hit)
    return hits


def pages(hit):
    """Format a hit's page range, e.g. 'p.131-132' or 'p.131'."""
    if hit["page_start"] == hit["page_end"]:
        return f"p.{hit['page_start']}"
    return f"p.{hit['page_start']}-{hit['page_end']}"


def main():
    """Command line: python src/retrieve.py "your question" """
    sys.stdout.reconfigure(encoding="utf-8")   # the Laws text contains curly quotes and bullets
    question = " ".join(sys.argv[1:]).strip()
    if not question:
        print('Usage: python src/retrieve.py "your question"')
        sys.exit(1)

    print(f"Question: {question} (mode: {RETRIEVAL_MODE})")
    _, fixes = correct_spelling(question, get_corpus()[3])
    if fixes and RETRIEVAL_MODE != "dense":
        print(f"Spelling corrected: {fixes}")
    print()
    for rank, hit in enumerate(retrieve(question), start=1):
        preview = " ".join(hit["text"].split())[:200]
        score = f" | grade {hit['grade']}/3" if "grade" in hit else ""
        print(f"{rank}. distance {hit['distance']:.4f}{score} | {hit['filename']} | {pages(hit)}")
        print(f"   section: {hit['section'] or '-'} | heading: "
              f"{hit.get('subheading') or hit['heading'] or '-'}")
        print(f"   {preview}\n")


if __name__ == "__main__":
    main()
