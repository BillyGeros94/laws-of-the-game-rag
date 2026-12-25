// The referee game: sound situations, fair choices, and rounds that do not repeat.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { FAMILIES } from "../../functions/_lib/calls.js";
import { sceneFor } from "../../web/assets/pitch.js";
import { factScene } from "../../web/assets/facts.js";
import { deal, optionsFor, wording } from "../../web/assets/deal.js";

const all = JSON.parse(readFileSync(new URL("../../web/assets/situations.json", import.meta.url), "utf8"));
const chunks = JSON.parse(readFileSync(new URL("../../functions/_data/chunks.json", import.meta.url), "utf8"));
const bare = (t) => t.replace(/[•◦]/g, " ").replace(/\s+/g, "").toLowerCase();
const book = chunks.map((c) => bare(c.text));

test("every situation has a real call, a drawing and the Law's own words", () => {
  assert.equal(new Set(all.map((s) => s.n)).size, all.length);
  assert.equal(new Set(all.map((s) => s.q)).size, all.length);
  for (const s of all) {
    assert.ok(FAMILIES[s.family].calls.includes(s.call), s.q);
    assert.ok(s.fact ? factScene(s.fact) : sceneFor({ family: s.family, call: s.call }), s.q);
    assert.ok(s.law >= 1 && s.law <= 17 && s.page > 0, s.q);
    for (const part of s.quote.split("\n… ")) assert.ok(book.some((t) => t.includes(bare(part))), `${s.n}: ${part}`);
  }
});
test("two to four choices, the right one among them, and never two that could both be true", () => {
  for (const s of all) for (let i = 0; i < 30; i++) {
    const o = optionsFor(s), has = (c) => o.includes(c);
    assert.ok(o.length >= 2 && o.length <= 4 && has(s.call) && new Set(o.map((c) => wording(s, c))).size === o.length, s.q);
    assert.ok(!(has("Onside") && has("Offside position, no offence")), s.q);
    assert.ok(!has("Second yellow, then red") || s.booked, s.q);
    assert.ok(!(has("Yellow") && s.booked), s.q);
    assert.ok(!has("Advantage") || s.call === "Advantage", s.q);
    assert.ok(!(has("Goal stands") && has("No retake") && s.scored), s.q);
    assert.ok(!(has("Penalty") && has("Retake")), s.q);
  }
});
test("a second yellow is only possible where the situation says so", () => {
  for (const s of all) {
    assert.equal(Boolean(s.booked), /already on a yellow/.test(s.q), s.q);
    if (s.call === "Second yellow, then red") assert.ok(s.booked, s.q);
  }
});
test("nothing repeats until everything has been seen, and not soon after either", () => {
  for (let game = 0; game < 30; game++) {
    let seen = []; const played = [];
    for (let r = 0; r < 60; r++) {
      const d = deal(all, seen, 5);
      if (d.fresh) seen = d.seen;
      assert.equal(d.round.length, 5);
      assert.equal(new Set(d.round.map((s) => s.n)).size, 5, "twice in one round");
      for (const s of d.round) { seen = [...seen.filter((n) => n !== s.n), s.n]; played.push(s.n); }
    }
    assert.equal(new Set(played.slice(0, all.length)).size, all.length, "a repeat before the deck ran out");
    played.forEach((n, i) => { const before = played.lastIndexOf(n, i - 1); if (i && before !== -1) assert.ok(i - before > 25, `came back after ${i - before}`); });
  }
});
test("a round mixes its subjects", () => {
  let mixed = 0, rounds = 0;
  for (let game = 0; game < 50; game++) {
    let seen = [];
    for (let r = 0; r < 15; r++) { const d = deal(all, seen, 5); seen = [...(d.fresh ? d.seen : seen), ...d.round.map((s) => s.n)]; rounds++; mixed += new Set(d.round.map((s) => s.family)).size >= 4; }
  }
  assert.ok(mixed / rounds > .95, `${mixed} of ${rounds}`);
});
