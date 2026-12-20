// The JavaScript search must do exactly what the Python search does.
// Fixtures: python tests/parity/make_fixtures.py   Run: node --test "tests/parity/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Corpus, breadcrumb, closestMatch, terms, words } from "../../functions/_lib/search.js";

const root = new URL("../../", import.meta.url);
const fixtures = JSON.parse(readFileSync(new URL("tests/parity/fixtures.json", root), "utf8"));
const chunks = JSON.parse(readFileSync(new URL("functions/_data/chunks.json", root), "utf8"));
const info = JSON.parse(readFileSync(new URL("functions/_data/index.json", root), "utf8"));
const buf = readFileSync(new URL("functions/_data/vectors.bin", root));
const vectors = new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
const corpus = new Corpus(chunks, vectors, info.dim);
const { corpus: py, cases } = fixtures;

const DIST_TOL = 1e-5;    // float32 (numpy) against float64 (JS) dot products
const SCORE_TOL = 1e-9;   // BM25 sums in a different term order

// Two orders agree when every difference is a swap of near-equal values.
function sameOrder(a, b, values, tol) {
  if (a.length !== b.length) return false;
  for (let p = 0; p < a.length; p++) {
    if (a[p] !== b[p] && Math.abs(values[a[p]] - values[b[p]]) > tol) return false;
  }
  return true;
}

test("the export holds the same chunks in the same order", () => {
  assert.equal(chunks.length, py.ids.length);
  assert.deepEqual(chunks.map((c) => c.id), py.ids);
  assert.deepEqual(chunks.map(breadcrumb), py.breadcrumbs);
});

test("every chunk gets the same BM25 terms", () => {
  corpus.bm25.docs.forEach((doc, i) => assert.deepEqual(Object.fromEntries(doc), py.doc_terms[i], `chunk ${i}`));
  assert.ok(Math.abs(corpus.bm25.avgLength - py.avg_length) < 1e-12);
  assert.equal(corpus.bm25.idf.size, Object.keys(py.idf).length);
  for (const [t, v] of Object.entries(py.idf)) assert.ok(Math.abs(corpus.bm25.idf.get(t) - v) < 1e-12, t);
});

test("the vocabulary is the same", () => {
  assert.deepEqual([...corpus.vocabulary].sort(), [...py.vocabulary].sort());
});

for (const c of cases) {
  const label = JSON.stringify(c.question.slice(0, 50));
  test(`question ${label}`, () => {
    const q = corpus.query(c.question);
    assert.equal(q.corrected, c.corrected, "spelling");
    assert.deepEqual(q.fixes, c.fixes, "fixes");
    assert.equal(q.expanded, c.expanded, "keyword query");
    assert.deepEqual(terms(q.expanded), c.terms, "terms");

    const r = corpus.search(c.question, Float32Array.from(c.vector_hybrid));
    r.distances.forEach((d, i) => assert.ok(Math.abs(d - c.distances[i]) < DIST_TOL, `distance ${i}`));
    assert.ok(sameOrder(r.denseOrder.slice(0, 20), c.dense_order, c.distances, DIST_TOL), "dense order");
    r.keywordScores.forEach((s, i) =>
      assert.ok(Math.abs(s - c.keyword_scores[i]) <= SCORE_TOL * Math.max(1, Math.abs(s)), `score ${i}`));
    assert.ok(sameOrder(r.keywordOrder.slice(0, 20), c.keyword_order, c.keyword_scores, SCORE_TOL), "keyword order");
    assert.deepEqual(r.candidates, c.candidates, "fused candidates");
    assert.deepEqual(r.order, c.hybrid, "hybrid result");
    assert.deepEqual(r.pool, c.pool, "grade pool");

    const d = corpus.search(c.question, Float32Array.from(c.vector_dense), { mode: "dense" });
    assert.deepEqual(d.order, c.dense, "dense result");
  });
}

test("spelling correction picks what difflib picks (600 typos and junk words)", () => {
  const wrong = fixtures.spelling.filter(([w, py]) => closestMatch(w, corpus.vocabularyList, 0.85) !== py);
  assert.deepEqual(wrong, [], `${wrong.length} differ`);
  assert.ok(fixtures.spelling.filter(([, py]) => py).length > 300, "most typos have a correction");
});

test("words() keeps hyphenated words and curly apostrophes", () => {
  assert.deepEqual(words("The referee’s goal-line DECISION"), ["the", "referee's", "goal-line", "decision"]);
});
