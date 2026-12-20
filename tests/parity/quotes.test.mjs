// Marked quotes: only words that really appear in a retrieved passage get the marker.
import assert from "node:assert/strict";
import test from "node:test";
import { findQuotes } from "../../functions/_lib/quotes.js";

const S1 = { n: 1, text: "A player is in an offside position if:\n\u2022 any part of the head, body or feet is in the opponents\u2019 half (excluding the halfway line) and\n\u2022 any part of the head, body or feet is nearer to the opponents\u2019 goal line than both the ball and the second-last opponent" };
const S2 = { n: 2, text: "The hands and arms of all players, including the goalkeepers, are not considered. A player is not in an offside position if level with the: second-last opponent or last two opponents" };
const sources = [S1, S2];
const marked = (answer, r) => r.spans.map((s) => [answer.slice(s.start, s.end), s.source]);

test("a verbatim quote is marked, with its source", () => {
  const a = "The Law says a player is offside if \u201Cany part of the head, body or feet is nearer to the opponents\u2019 goal line\u201D [1].";
  const r = findQuotes(a, sources);
  assert.deepEqual(marked(a, r), [["any part of the head, body or feet is nearer to the opponents\u2019 goal line", 1]]);
  assert.equal(r.pieces, 1);
  assert.equal(r.found, 1);
});

test("straight quotes, a wrong citation number and list bullets", () => {
  const a = 'Level is fine: "not in an offside position if level with the second-last opponent" [1].';
  assert.deepEqual(marked(a, findQuotes(a, sources)), [["not in an offside position if level with the second-last opponent", 2]]);
});

test("a quote that is not in any passage is not marked", () => {
  const a = "The Law says \u201Ca player level with the defender is always onside\u201D [2].";
  const r = findQuotes(a, sources);
  assert.deepEqual(r.spans, []);
  assert.equal(r.pieces, 1);
  assert.equal(r.found, 0);
});

test("a cut quote is marked piece by piece", () => {
  const a = "\u201CA player is not in an offside position \u2026 level with the second-last opponent\u201D [2]";
  const r = findQuotes(a, sources);
  assert.deepEqual(marked(a, r).map(([t]) => t), ["A player is not in an offside position", "level with the second-last opponent"]);
  assert.equal(r.pieces, 2);
});

test("short quotes and scare quotes are ignored", () => {
  const a = "This is called \u201Coffside\u201D and the \u201Csecond-last opponent\u201D matters [1].";
  assert.deepEqual(findQuotes(a, sources), { spans: [], pieces: 0, found: 0 });
});

test("the cited source is preferred when two passages hold the words", () => {
  const twin = { n: 3, text: S2.text };
  const a = "\u201Cthe hands and arms of all players\u201D [3]";
  assert.equal(findQuotes(a, [S1, S2, twin]).spans[0].source, 3);
  const b = "\u201Cthe hands and arms of all players\u201D [2]";
  assert.equal(findQuotes(b, [S1, S2, twin]).spans[0].source, 2);
});

test("spans point at the exact characters, across paragraphs and markdown", () => {
  const a = "**Rule**\n\n- As Law 11 puts it, \u201Cthe hands and arms of all players, including the goalkeepers, are not considered\u201D [2].\n\nNext \"any part of the head, body or feet is in the opponents\u2019 half\" [1]";
  const r = findQuotes(a, sources);
  assert.deepEqual(marked(a, r), [
    ["the hands and arms of all players, including the goalkeepers, are not considered", 2],
    ["any part of the head, body or feet is in the opponents\u2019 half", 1],
  ]);
});
