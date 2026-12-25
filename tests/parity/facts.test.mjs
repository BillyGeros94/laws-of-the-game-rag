// The drawings of what the Laws say: complete, and shown only for the case they draw.
// fact_cases.json: [question, call family, call, the drawing it should get or null], five wordings for every drawing
// and near-misses that must fall back to the call's own drawing. The worst case is tested: every passage is cited.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { FACTS, factScene, factFor, factsForLaw } from "../../web/assets/facts.js";

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const sources = read("../../functions/_data/chunks.json");
const every = sources.map((_, i) => i + 1);
const cases = read("./fact_cases.json");
const pick = (question, call, cited = every) => factFor(sources, cited, question, call)?.name ?? null;
const callOf = (family, call) => (family === "none" ? null : { family, call });

for (const [name, f] of Object.entries(FACTS)) {
  test(`${name}: a complete drawing whose passage is in the Laws`, () => {
    const s = factScene(name);
    assert.ok(s.svg.length > 100 && !/undefined|NaN/.test(s.svg));
    assert.ok(s.labels.length && s.labels.every((l) => l.text && Number.isFinite(l.x) && Number.isFinite(l.y)));
    assert.ok(s.says.length > 40);
    const [, , w, h] = s.view || [0, 0, 105, 68];
    assert.ok(Math.abs(w / h - 105 / 68) < 0.02, "wrong shape");
    assert.ok(sources.some((c) => f.passage.test(c.context || c.text)), "no passage matches");
    assert.ok(cases.filter((c) => c[3] === name).length >= 5, "needs five test questions");
  });
}
test("every drawing is listed under its Law once", () => {
  const all = Array.from({ length: 17 }, (_, i) => factsForLaw(i + 1)).flat();
  assert.deepEqual(all.sort(), Object.keys(FACTS).sort());
});
test("each question gets its own drawing, and near-misses get none", () => {
  for (const [question, family, call, want] of cases) assert.equal(pick(question, callOf(family, call)), want, question);
});
test("no drawing without its passage being cited", () => {
  for (const [question, family, call] of cases) assert.equal(pick(question, callOf(family, call), []), null, question);
});
test("a drawing that shows a ruling never stands next to the opposite call", () => {
  const off = new Set(["Keeper up the pitch", "Blocking the view", "The rebound"]), on = new Set(["The cut-back", "In your own half", "No offside from these"]);
  for (const [question, family] of cases) {
    if (family !== "offside") continue;
    assert.ok(!on.has(pick(question, { family, call: "Offside" })), question);
    for (const call of ["Onside", "Offside position, no offence"]) assert.ok(!off.has(pick(question, { family, call })), question);
    const open = pick(question, { family, depends: [] });
    assert.ok(!off.has(open) && !on.has(open), question);
  }
});
