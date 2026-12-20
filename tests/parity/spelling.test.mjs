// The spelling fixer mends typos and never turns a real word into another one (tools/known_words.py).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { KNOWN_WORDS } from "../../functions/_lib/known_words.js";
import { Corpus, correctSpelling } from "../../functions/_lib/search.js";

const chunks = JSON.parse(readFileSync(new URL("../../functions/_data/chunks.json", import.meta.url), "utf8"));
const corpus = new Corpus(chunks, new Float32Array(chunks.length * 2), 2);
const fixed = (q) => correctSpelling(q, corpus.vocabulary, corpus.vocabularyList)[0];

test("Python and JavaScript protect the same words", () => {
  const py = readFileSync(new URL("../../src/known_words.txt", import.meta.url), "utf8").trim().split(/\s+/);
  assert.deepEqual([...KNOWN_WORDS], py);
});

test("no protected word is ever changed", () => {
  for (const w of KNOWN_WORDS) assert.equal(fixed(w), w);
});

test("real questions keep their words", () => {
  for (const q of ["A striker swears at the referee", "He shoots and his mother is hearing it", "Is it impossible to appeal?",
    "The winger pushed him and he thought it was fair", "Can he keep catching the ball while walking?"]) assert.equal(fixed(q), q);
});

test("typos are still mended", () => {
  for (const [w, r] of [["offsdie", "offside"], ["penlty", "penalty"], ["goalkeper", "goalkeeper"], ["refree", "referee"],
    ["subsitute", "substitute"], ["yelow", "yellow"], ["handbal", "handball"]]) assert.equal(fixed(w), r);
});
