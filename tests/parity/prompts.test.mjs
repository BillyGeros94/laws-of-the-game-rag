// The prompts and messages the back end sends must be the Python ones, character for character.
// Fixtures: python tests/parity/make_prompt_fixtures.py
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { breadcrumb } from "../../functions/_lib/search.js";
import { GRADE_PROMPT, SYSTEM_PROMPT, answerMessages, explained, gradeMessages, judgeNote, ownPart, isRefusal, normalizeCitations, parseScores }
  from "../../functions/_lib/rag.js";

const root = new URL("../../", import.meta.url);
const fx = JSON.parse(readFileSync(new URL("tests/parity/prompt_fixtures.json", root), "utf8"));
const chunks = JSON.parse(readFileSync(new URL("functions/_data/chunks.json", root), "utf8"));
// Python's chunks carry chunk_id; the export calls it id. Nothing in the prompts uses either.

test("the grading and answer instructions are the Python ones", () => {
  assert.equal(GRADE_PROMPT, fx.grade_prompt);
  assert.equal(SYSTEM_PROMPT, fx.system_prompt);
});

test("grading messages match for every parity question", () => {
  for (const ex of fx.examples) {
    const passages = ex.pool.map((i) => [breadcrumb(chunks[i]), chunks[i].text]);
    const [system, user] = gradeMessages(ex.question, passages);
    assert.equal(system.content, fx.grade_prompt);
    assert.equal(user.content, ex.grade_user, ex.question);
  }
});

test("answer messages match for every parity question", () => {
  for (const ex of fx.examples) {
    assert.deepEqual(answerMessages(ex.question, ex.hits.map((i) => chunks[i])), ex.answer_messages, ex.question);
  }
});

test("grader replies are parsed the same way", () => {
  for (const [reply, n, expected] of fx.parse) assert.deepEqual(parseScores(reply, n), expected, `${reply} (${n})`);
});

test("everyday words are explained, and the instructions fit the question, the same way", () => {
  for (const [q, words, note, part] of fx.sayings) { assert.equal(explained(q), words, q); assert.equal(judgeNote(q), note, q); assert.equal(ownPart(q), part, q); }
});

test("refusals and citation marks are handled the same way", () => {
  for (const [text, expected] of fx.refusals) assert.equal(isRefusal(text), expected, text);
  for (const [text, expected] of fx.citations) assert.equal(normalizeCitations(text), expected, text);
});
