// Moments that code recognises: a foul by an attacker, a penalty kick after time is up, an indirect free kick that ends in the
// goal. Only where the words leave no doubt. Each ends the instructions with a part of its own, and its rule is always read.
// The wordings are in moments.json.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterTime, attackerFouls, indirectGoal } from "../../functions/_lib/moments.js";
import { JUDGE_NOTE, SYSTEM_PROMPT, answerMessages, judgeNote } from "../../functions/_lib/rag.js";
import { JUDGEMENT, PENALTY_RULE, saidRules } from "../../functions/_lib/search.js";
import { checkCall } from "../../functions/_lib/calls.js";

const moments = JSON.parse(readFileSync(new URL("moments.json", import.meta.url), "utf8"));
const GENERAL = /An offence punished by a direct free kick is a penalty when/;
const rule = "A penalty kick is awarded if a player commits a direct free kick offence inside their penalty area";
const sources = [{ n: 1, text: rule, section: "Law 14  |  The Penalty Kick", location: "Laws of the Game 2026/27 > Law 14 - The Penalty Kick" }];
const penalty = JSON.stringify({ family: "penalty", call: "Penalty", source: 1, quote: rule });

const MOMENTS = [["attacker_fouls", attackerFouls, /a penalty is not possible here, for either team/], ["after_time", afterTime, /asked about one, open with "No"/],
  ["indirect", indirectGoal, /it does not go in directly: the goal counts/]];
const system = (q) => answerMessages(q, [])[0].content;

for (const [name, fits, own] of MOMENTS) {
  test(`${name}: the instructions end with its own part`, () => {
    for (const q of moments[name].fits) {
      assert.ok(fits(q), q);
      assert.ok(system(q).startsWith(`${SYSTEM_PROMPT}\n\nThis question\n- `), q);
      assert.match(system(q), own, q);
      assert.equal(GENERAL.test(judgeNote(q)), name === "indirect", q);   // the general line about penalties would say something else
    }
  });
  test(`${name}: nothing changes when the words leave a doubt`, () => {
    for (const q of moments[name].does_not) { assert.ok(!fits(q), q); assert.doesNotMatch(system(q), own, q); }
  });
}
test("every other question gets the same instructions as ever", () => {
  const q = "How long is a match?";
  assert.equal(system(q), SYSTEM_PROMPT); assert.equal(judgeNote(q), JUDGE_NOTE);
});
test("the general line is there for every other question", () => assert.match(JUDGE_NOTE, GENERAL));
test("a foul by an attacker is never shown as a penalty, and any other foul still may be", () => {
  const { fits, does_not } = moments.attacker_fouls;
  for (const q of fits) assert.match(checkCall(penalty, sources, q).dropped || "", /cannot be a penalty/, q);
  for (const q of does_not) assert.equal(checkCall(penalty, sources, q).call, "Penalty", q);
  const depends = JSON.stringify({ family: "penalty", depends: [{ call: "Penalty", condition: "it is a foul", source: 1, quote: rule }, { call: "No penalty", condition: "it is not", source: 1, quote: rule }] });
  assert.match(checkCall(depends, sources, fits[0]).dropped || "", /cannot be a penalty/);
});
test("the rules behind a foul by an attacker are always read", () => {
  const chunks = JSON.parse(readFileSync(new URL("../../functions/_data/chunks.json", import.meta.url), "utf8"));
  const list = chunks.findIndex((c) => c.text.includes(JUDGEMENT[0]));
  assert.ok(chunks[list].text.includes("holds an opponent"));
  const penalties = chunks.findIndex((c) => c.text.includes(PENALTY_RULE));
  for (const q of moments.attacker_fouls.fits) assert.deepEqual([list, penalties].filter((i) => saidRules(q, chunks).includes(i)), [list, penalties], q);
});
