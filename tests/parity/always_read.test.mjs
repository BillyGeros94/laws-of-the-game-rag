// Rules the grader may not leave out (functions/_lib/search.js alwaysRead).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { alwaysRead, CAUTION_LIST, Corpus, JUDGEMENT, PENALTY_RULE, CHANCE_RULE, SAID_RULES, SERIOUS, VIOLENT, saidRules } from "../../functions/_lib/search.js";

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

test("the words of the question bring the rule that goes with them", () => {
  const reads = (q) => alwaysRead(q, [other], [other], corpus.chunks);
  for (const [, rule] of SAID_RULES) assert.ok(at(rule) >= 0, rule);
  assert.deepEqual(reads("There's a fight in the tunnel. Red?"), [at(SAID_RULES[0][1])]);
  assert.deepEqual(reads("The board said five minutes. Why is he still playing?"), [at(SAID_RULES[1][1])]);
  assert.deepEqual(reads("They take the free kick quickly and score."), [at(SAID_RULES[2][1])]);
  assert.deepEqual(reads("He blows for half time as the shot goes in."), [at(SAID_RULES[3][1]), at(SAID_RULES[4][1])]);
  assert.deepEqual(reads("How big is the goal?"), []);
});

test("a penalty at the end of time, a hand and a card, and an indirect free kick bring their rules", () => {
  const brings = (q, phrase) => saidRules(q, chunks).some((i) => chunks[i].text.includes(phrase));
  const over = "Additional time is allowed for a penalty kick to be taken and completed";
  for (const q of ["We got a penalty in the 95th minute but the ref says it's the last thing that happens. Can we score from the rebound?",
    "A penalty is taken after the first half's time is up. The keeper parries it and the taker knocks in the rebound. Does it count?",
    "His pen hits the post and comes straight back to him. Can he put it in?",
    "Time is up and they let the pen be taken. It comes back off the post and the taker scores the rebound. Goal?",
    "In added time the keeper is off his line at a penalty and saves it. Do they take it again?"]) assert.ok(brings(q, over), q);
  for (const q of ["Was that a penalty?", "Can he score the rebound in a penalty shoot-out?", "How long is half-time?",
    "The goalkeeper is off his line too early at a penalty, but the kick hits the post and goes wide. Is it retaken?",
    "At a penalty a defender runs into the area too early and clears the rebound. What is the decision?"]) assert.ok(!brings(q, over), q);
  const caution = "handles the ball to interfere with or stop a promising attack";
  for (const q of ["In midfield a defender reaches out his hand on purpose and stops a pass that would have sent the attackers through. What card?",
    "He stops the counter with a deliberate handball. Yellow or red?"]) assert.ok(brings(q, caution), q);
  for (const q of ["He handles the ball in the box. Penalty?", "He slaps an opponent with his hand. Is that a red card?",
    "They go up for the ball and our lad gets a hand across the nose. Red card?"]) assert.ok(!brings(q, caution), q);
  const touched = "the ball touches another player, goes out of play";
  assert.ok(brings("An indirect free kick clips the goalkeeper's fingertips on its way into the net. Does the goal count?", touched));
  assert.ok(!brings("When is an indirect free kick given?", touched));
});

test("violent conduct comes with the test for a challenge", () => {
  const violent = at(VIOLENT);
  assert.deepEqual(alwaysRead("An elbow in the face?", [violent], [violent], corpus.chunks), [offences, at(SERIOUS)]);
});

test("the rule comes along when the grader keeps nothing or does not answer", () => {
  const result = { question: "The board said five minutes. Why seven?", pool: [other], candidates: [other], order: [other] };
  assert.deepEqual(corpus.afterGrading(result, [0]), [other, at(SAID_RULES[1][1])]);
  assert.deepEqual(corpus.afterGrading(result, null), [other, at(SAID_RULES[1][1])]);
  assert.deepEqual(corpus.afterGrading({ ...result, question: "How big is the goal?" }, null), [other]);
});

test("the gate lets a question through when its own words call for a rule", () => {
  const far = new Float64Array(chunks.length).fill(0.9), rule = at(SAID_RULES[1][1]);
  assert.equal(corpus.gateRefuses([other, rule], far, -1, [rule]), false);
  assert.equal(corpus.gateRefuses([other, rule], far, -1, []), true);
});

test("an arm in the face brings the test for a challenge, and a two-legged tie its rule", () => {
  const texts = (q) => saidRules(q, chunks).map((i) => chunks[i].text);
  for (const q of ["Our winger takes a forearm in the mouth as they both jump for a long ball. What colour is the card?",
    "He caught him in the face with an elbow going up for a header. Yellow or red?"]) {
    assert.ok(texts(q).some((s) => s.includes("considered by the referee to be careless")), q);
    assert.ok(texts(q).some((s) => s.includes("must be sanctioned as serious foul play")), q);
  }
  assert.ok(texts("Do away goals still count double?").some((s) => s.includes("away goals rule")));
  assert.equal(texts("The ball hits his hand in the box. Penalty?").length, 0);
});

test("a rule that comes along twice is read once, and the added rules leave room for the graded ones", () => {
  const text = (i) => chunks[i].context || chunks[i].text;
  const read = (question, pool, grades) => corpus.afterGrading({ question, pool, candidates: pool, order: [other] }, grades);
  // the search found the second half of the list of cautions, the hand on the ball calls for the first: one full text
  const card = "He stops a goal with his hand. What card does he get?", half = chunks.findLastIndex((c) => c.text.includes(CAUTION_LIST));
  assert.ok(half !== list && text(half) === text(list));
  assert.deepEqual(alwaysRead(card, [other, half], [other], chunks), [half, list]);
  for (const got of [read(card, [other, half], [3, 0]), read(card, [other, half], [0, 0])]) {
    assert.equal(new Set(got.map(text)).size, got.length);
    assert.equal(got.filter((i) => text(i).includes("handles the ball to interfere with or stop a promising attack")).length, 1);
  }
  const crowded = "In added time a penalty hits the post, the striker elbows the keeper in the face, handles the ball in the tunnel, "
    + "the free kick is taken quickly, the indirect one goes in and it is level on aggregate. Red card?";
  const all = read(crowded, [other, list, offences, holding], [3, 0, 0, 0]);
  assert.ok(alwaysRead(crowded, [other, list], [other], chunks).length > 5);
  assert.equal(all[0], other);
  assert.ok(all.length <= 6);
  assert.equal(new Set(all.map(text)).size, all.length);
});
