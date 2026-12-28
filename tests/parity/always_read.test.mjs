// Rules the grader may not leave out (functions/_lib/search.js alwaysRead).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { alwaysRead, CAUTION_LIST, Corpus, JUDGEMENT, PENALTY_RULE, CHANCE_RULE } from "../../functions/_lib/search.js";

const chunks = JSON.parse(readFileSync(new URL("../../functions/_data/chunks.json", import.meta.url), "utf8"));
const corpus = new Corpus(chunks, new Float32Array(chunks.length * 2), 2);

const at = (phrase) => corpus.chunks.findIndex((c) => c.text.includes(phrase));
const list = at(CAUTION_LIST), offences = at(JUDGEMENT[0]), holding = at(JUDGEMENT[2]);
const other = [0, 1, 2, 3].find((i) => ![list, offences, holding].includes(i));

test("the phrases are in the Laws", () => assert.ok(Math.min(list, offences, holding) >= 0));

test("a card question always reads the list of cautions that the search found", () => {
  assert.deepEqual(alwaysRead("Does he get a card?", [other, list], [other], corpus.chunks), [list]);
  assert.deepEqual(alwaysRead("Does he get a card?", [other], [other], corpus.chunks), []);
  assert.deepEqual(alwaysRead("Is it a goal?", [other, list], [other], corpus.chunks), []);
});

test("the holding advice always comes with the offences", () => {
  assert.deepEqual(alwaysRead("A foul?", [other, offences, holding], [holding], corpus.chunks), [offences]);
  assert.deepEqual(alwaysRead("A foul?", [other, offences, holding], [holding, offences], corpus.chunks), []);
});

test("a foul comes with the rule that makes it a penalty, and with the test for a clear chance", () => {
  assert.deepEqual(alwaysRead("Is it a penalty?", [offences], [offences], corpus.chunks), [at(PENALTY_RULE)]);
  assert.deepEqual(alwaysRead("He trips the striker running at goal. Red?", [offences], [offences], corpus.chunks), [at(CHANCE_RULE)]);
  assert.deepEqual(alwaysRead("Where is the penalty mark?", [other], [other], corpus.chunks), []);
});

test("an added rule keeps its place among the sources, after the graded ones", () => {
  const result = { question: "Does he get a card?", pool: [other, list], candidates: [other, list], order: [other] };
  assert.deepEqual(corpus.afterGrading(result, [3, 0]), [other, list]);
  assert.deepEqual(corpus.afterGrading(result, null), [other]);
});
