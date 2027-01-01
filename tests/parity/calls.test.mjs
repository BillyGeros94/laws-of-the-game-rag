// The call checks: a call is kept only when its quote really is in a retrieved passage of a Law
// that can make that call. Real passages from the export; no model involved.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { FAMILIES, checkCall, fromLines, numberedLines, plain, quoteIn, retryMessages, wordsOf } from "../../functions/_lib/calls.js";

const chunks = JSON.parse(readFileSync(new URL("../../functions/_data/chunks.json", import.meta.url), "utf-8"));
const bySection = (re) => chunks.find((c) => re.test(c.section) && wordsOf(c.text).length > 100);
const law12 = bySection(/^Law 12 /);
const law15 = bySection(/^Law 15 /);
const law11 = bySection(/^Law 11 /);
const glossary = bySection(/^Glossary/);
const sources = [law12, law15, glossary, law11].map((c, k) => ({ n: k + 1, section: c.section, text: c.text }));
const words = (c, from, n) => plain(c.text).split(" ").slice(from, from + n).join(" ");

const q12 = words(law12, 10, 12), q15 = words(law15, 10, 12), qGl = words(glossary, 5, 10), q11 = words(law11, 20, 10);

test("a call whose quote is in its passage is kept", () => {
  const r = checkCall(JSON.stringify({ family: "cards", call: "Red", source: 1, quote: q12 }), sources);
  assert.deepEqual(r, { family: "cards", call: "Red", source: 1, quote: q12 });
});

test("quotes match through curly quotes, line breaks and spacing", () => {
  const messy = q12.replace(/'/g, "\u2019").replace(/ /g, "  ").replace(/ (\S+)$/, "\n$1");
  assert.equal(checkCall({ family: "cards", call: "Red", source: 1, quote: messy }, sources).call, "Red");
  assert.equal(checkCall({ family: "cards", call: "Red", source: 1, quote: `"${q12}"` }, sources).call, "Red");
});

test("quotes match across list bullets the model leaves out", () => {
  const list = chunks.find((c) => c.text.includes("offside position if level with the:\n\u2022 second-last opponent"));
  const srcs = [{ n: 1, section: list.section, text: list.text }];
  const quote = "A player is not in an offside position if level with the: second-last opponent or last two opponents";
  assert.equal(checkCall({ family: "offside", call: "Onside", source: 1, quote }, srcs).call, "Onside");
  assert.match(checkCall({ family: "offside", call: "Onside", source: 1, quote: quote.replace("level", "behind") }, srcs).dropped, /not in source/);
});

test("verbatim means every word, in order; punctuation and capitals are layout", () => {
  const text = "A player is not in an offside position if level with the:\n\u2022 second-last opponent or\n\u2022 last two opponents";
  assert.ok(quoteIn("A player is not in an offside position if level with the second-last opponent", text));
  assert.ok(quoteIn("a player is NOT in an offside position, if level with the second-last opponent.", text));
  assert.ok(quoteIn("level with the second\u2011last opponent or last two opponents", text));   // non-breaking hyphen
  assert.ok(!quoteIn("A player is not in an offside position if level with second-last opponent", text), "a word left out");
  assert.ok(!quoteIn("A player is not in an offside position if level with the second last opponent", text), "a hyphen is part of the word");
  assert.ok(!quoteIn("A player is in an offside position if level with the second-last opponent", text), "'not' left out");
  assert.ok(!quoteIn("player is not in an offside position if level with the second-last opponent or last two opponents players", text), "a word added");
  assert.ok(!quoteIn("last opponent or last two", "the second-last opponent or last two"), "word edges: 'last' is not 'second-last'");
  assert.ok(!quoteIn("", text));
});

test("a correct call under the wrong family is moved, not lost", () => {
  const r = checkCall({ family: "restart", call: "Indirect free kick", source: 1, quote: q12 }, sources);
  assert.equal(r.family, "fouls");
  assert.equal(r.call, "Indirect free kick");
  assert.equal(checkCall({ family: "handball", call: "Red", source: 1, quote: q12 }, sources).family, "cards");
  assert.equal(checkCall({ family: "cards", call: "Red", source: 1, quote: q12 }, sources).family, "cards", "the named family comes first");
  assert.match(checkCall({ family: "goal", call: "Throw-in", source: 4, quote: q11 }, sources).dropped, /not a goal call/);
});

test("a card resting on the DOGSO passage becomes a dogso call", () => {
  const d = chunks.find((c) => /goal-scoring opportunity/i.test(`${c.heading} ${c.subheading}`) && /^Law 12 /.test(c.section));
  const srcs = [{ n: 1, section: d.section, heading: d.heading, subheading: d.subheading, location: "", text: d.text },
                { n: 2, section: law12.section, location: "", text: law12.text }];
  const q = wordsOf(d.text).slice(0, 10).join(" ");
  assert.equal(checkCall({ family: "cards", call: "Yellow", source: 1, quote: q }, srcs).family, "dogso");
  assert.equal(checkCall({ family: "cards", call: "Red", source: 1, quote: q }, srcs).family, "dogso");
  assert.equal(checkCall({ family: "cards", call: "Second yellow, then red", source: 1, quote: q }, srcs).family, "cards");
  assert.equal(checkCall({ family: "cards", call: "Red", source: 2, quote: q12 }, srcs).family, "cards");
});

test("a cut quote keeps only its longest exact piece, or fails", () => {
  const w = wordsOf(law12.text);
  const a = w.slice(0, 6).join(" "), b = w.slice(20, 34).join(" "), c = w.slice(40, 50).join(" ");
  for (const mark of ["...", "\u2026", " [...] "]) {
    const r = checkCall({ family: "cards", call: "Red", source: 1, quote: `${a} ${mark} ${b} ${mark} ${c}` }, sources);
    assert.equal(r.quote, b, mark);
    assert.ok(quoteIn(r.quote, law12.text));
  }
  // pieces too short to stand alone, or not in the passage: the call is dropped
  assert.match(checkCall({ family: "cards", call: "Red", source: 1, quote: `${w.slice(0, 7).join(" ")} ... ${w.slice(30, 37).join(" ")}` }, sources).dropped, /cut/);
  assert.match(checkCall({ family: "cards", call: "Red", source: 1, quote: `the referee always sends the player off at once here ... ${a}` }, sources).dropped, /cut/);
});

test("a quote not in the passage drops the call", () => {
  const r = checkCall({ family: "cards", call: "Red", source: 1, quote: "the player must be sent off at once for this" }, sources);
  assert.match(r.dropped, /not in source 1/);
  assert.match(checkCall({ family: "cards", call: "Red", source: 2, quote: q12 }, sources).dropped, /not in source 2/);
});

test("short, long and cut quotes are dropped", () => {
  assert.match(checkCall({ family: "cards", call: "Red", source: 1, quote: words(law12, 10, 3) }, sources).dropped, /3 words/);
  const long = (n) => wordsOf(law12.text).slice(0, n).join(" ");
  assert.equal(checkCall({ family: "cards", call: "Red", source: 1, quote: long(80) }, sources).call, "Red");
  assert.match(checkCall({ family: "cards", call: "Red", source: 1, quote: long(81) }, sources).dropped, /81 words/);
  assert.match(checkCall({ family: "cards", call: "Red", source: 1, quote: `${words(law12, 10, 5)} ... ${words(law12, 20, 5)}` }, sources).dropped, /cut|not in/);
});

test("the call must be on its family's list", () => {
  assert.match(checkCall({ family: "cards", call: "Orange", source: 1, quote: q12 }, sources).dropped, /not a cards call/);
  assert.match(checkCall({ family: "handball", call: "Orange", source: 1, quote: q12 }, sources).dropped, /not a handball call/);
  assert.match(checkCall({ family: "var", call: "Red", source: 1, quote: q12 }, sources).dropped, /unknown family/);
  assert.match(checkCall({ family: "toString", call: "Red", source: 1, quote: q12 }, sources).dropped, /unknown family/);
});

test("a call cannot rest on another Law", () => {
  assert.match(checkCall({ family: "handball", call: "Handball", source: 2, quote: q15 }, sources).dropped, /cannot rest on Law 15/);
  assert.match(checkCall({ family: "handball", call: "Handball", source: 4, quote: q11 }, sources).dropped, /cannot rest on Law 11/);
  assert.equal(checkCall({ family: "offside", call: "Offside", source: 4, quote: q11 }, sources).call, "Offside");
  assert.equal(checkCall({ family: "restart", call: "Throw-in", source: 2, quote: q15 }, sources).call, "Throw-in");
});

test("passages outside the numbered Laws can support any family", () => {
  for (const family of Object.keys(FAMILIES)) {
    const call = FAMILIES[family].calls[0];
    assert.equal(checkCall({ family, call, source: 3, quote: qGl }, sources).call, call, family);
  }
});

test("the source must be one that was retrieved", () => {
  for (const source of [0, 5, "1a", null, 1.5]) {
    assert.match(checkCall({ family: "cards", call: "Red", source, quote: q12 }, sources).dropped, /not retrieved/, String(source));
  }
  assert.equal(checkCall({ family: "cards", call: "Red", source: "1", quote: q12 }, sources).source, 1);
});

test("it depends: every outcome is checked", () => {
  const two = [{ call: "Red", condition: "if it denies an obvious goal-scoring opportunity", source: 1, quote: q12 },
               { call: "Yellow", condition: "otherwise", source: 3, quote: qGl }];
  const r = checkCall({ family: "cards", depends: two }, sources);
  assert.deepEqual(r.depends.map((o) => o.call), ["Red", "Yellow"]);
  assert.equal(r.depends[1].condition, "otherwise");
  assert.match(checkCall({ family: "penalty", depends: [{ ...two[0], call: "Penalty" }, { ...two[1], call: "No penalty", source: 2, quote: q15 }] }, sources).dropped, /Law 15/);
  assert.match(checkCall({ family: "cards", depends: [two[0], { ...two[1], condition: " " }] }, sources).dropped, /no condition/);
  assert.match(checkCall({ family: "cards", depends: [two[0]] }, sources).dropped, /1 outcomes/);
  assert.match(checkCall({ family: "cards", depends: [two[0], { ...two[0], condition: "else" }] }, sources).dropped, /same call/);
});

test("a refused call is asked again by line number, and every line's words pass the checks", () => {
  const srcs = [law11, law12, law15].map((c, k) => ({ n: k + 1, section: c.section, text: c.text }));
  const ask = retryMessages("Q?", "A.", srcs, "quote is cut");
  assert.deepEqual(ask.map((m) => m.role), ["system", "user"]);
  assert.match(ask[1].content, /quote is cut/);
  const lines = numberedLines(srcs);
  assert.equal(new Set(lines.map((l) => l.id)).size, lines.length);
  let kept = 0;
  for (const l of lines.filter((x) => x.source === 1)) {
    const r = checkCall(fromLines(JSON.stringify({ family: "offside", call: "Offside", line: l.id }), srcs), srcs);
    if (wordsOf(l.quote).length < 4 || wordsOf(l.quote).length > 80) { assert.match(r.dropped, /words/); continue; }
    assert.equal(r.call, "Offside", `${l.id} ${l.quote}`);
    kept++;
  }
  assert.ok(kept >= 4, `${kept} lines`);
  // a line that does not exist proves nothing
  assert.match(checkCall(fromLines('{"family":"offside","call":"Offside","line":"9.9"}', srcs), srcs).dropped, /not retrieved/);
  assert.deepEqual(checkCall(fromLines('{"family":"none"}', srcs), srcs), { family: "none" });
});

test("Onside proven by words about a player in an offside position is named for what it is", () => {
  const c = chunks.find((x) => /^Law 11 /.test(x.section) && x.text.includes("is only penalised on becoming involved"));
  const srcs = [{ n: 1, section: c.section, text: c.text }];
  const at = wordsOf(c.text).join(" ").match(/a player in an offside position at the moment.*?becoming involved in active play/)[0];
  assert.equal(checkCall({ family: "offside", call: "Onside", source: 1, quote: at }, srcs).call, "Offside position, no offence");
  assert.equal(checkCall({ family: "offside", call: "Offside", source: 1, quote: at }, srcs).call, "Offside");
});

test("none, and replies that are not usable", () => {
  assert.deepEqual(checkCall('{"family": "none"}', sources), { family: "none" });
  assert.deepEqual(checkCall('```json\n{"family": "none"}\n```', sources), { family: "none" });
  assert.match(checkCall("Red card.", sources).dropped, /not JSON/);
  assert.match(checkCall("null", sources).dropped, /not an object/);
  assert.match(checkCall("{}", sources).dropped, /unknown family/);
});

// Held-out evaluation 2026-12-19: right calls dropped by the checks (C16, C17, C23).
const law12list = chunks.find((c) => c.text.includes("excessive force:\n\u2022 charges"));
const law14table = chunks.find((c) => /Summary table\n/.test(c.text));
const LEAD = "A direct free kick is awarded if a player commits any of the following offences against an opponent in a manner considered by the referee to be careless, reckless or using excessive force";

test("a list's lead-in with one of its items is a quote (C17)", () => {
  const srcs = [{ n: 1, section: law12list.section, text: law12list.text }];
  const kept = checkCall({ family: "fouls", call: "Direct free kick", source: 1, quote: `${LEAD}: \u2022 pushes` }, srcs);
  assert.equal(kept.call, "Direct free kick");
  assert.equal(checkCall({ family: "fouls", call: "Direct free kick", source: 1, quote: `${LEAD}: pushes` }, srcs).call, "Direct free kick");
  // an item that is not one of that list's items, or only the middle of one, is not
  for (const item of ["handles the ball", "attempts to kick", "If an offence involves contact"]) {
    assert.match(checkCall({ family: "fouls", call: "Direct free kick", source: 1, quote: `${LEAD}: ${item}` }, srcs).dropped, /not in source/, item);
  }
  // a lead-in that is not the end of its line is not
  assert.match(checkCall({ family: "fouls", call: "Direct free kick", source: 1, quote: "A direct free kick is awarded if a player commits: pushes" }, srcs).dropped, /not in source/);
});

test("a table's headings with a later run of the same table are a quote (C23)", () => {
  const srcs = [{ n: 1, section: law14table.section, text: law14table.text }];
  const quote = "Outcome of the penalty kick Goal scored from the kick No goal scored from the kick Encroachment only by defending player(s) Impact: goal No impact: goal";
  assert.equal(checkCall({ family: "goal", call: "Goal", source: 1, quote }, srcs).call, "Goal");
  // words that are not in the table after its headings are not
  assert.match(checkCall({ family: "goal", call: "Goal", source: 1, quote: "Outcome of the penalty kick Goal scored from the kick the goal is always awarded" }, srcs).dropped, /not in source/);
  // the headings with a fragment too short to be a row (under four words) are not
  assert.match(checkCall({ family: "goal", call: "Goal", source: 1, quote: "Outcome of the penalty kick Goal scored from the kick No goal scored from the kick Impact: goal" }, srcs).dropped, /not in source/);
});

test("the same decision under another family's name is moved, renamed (C16, C21, C22)", () => {
  const q = words(law12, 10, 12);
  const srcs = [{ n: 1, section: law12.section, text: law12.text }];
  const r = checkCall({ family: "fouls", depends: [
    { call: "Penalty", condition: "inside the area", source: 1, quote: q },
    { call: "Direct free kick", condition: "outside the area", source: 1, quote: q }] }, srcs);
  assert.equal(r.family, "penalty");
  assert.deepEqual(r.depends.map((o) => o.call), ["Penalty", "Free kick outside the box"]);
  // a call in the family named stays as named
  assert.deepEqual([checkCall({ family: "fouls", call: "Direct free kick", source: 1, quote: q }, srcs).family,
    checkCall({ family: "fouls", call: "Direct free kick", source: 1, quote: q }, srcs).call], ["fouls", "Direct free kick"]);
  // a name no family has is still dropped
  assert.match(checkCall({ family: "penalty", call: "Try again", source: 1, quote: q }, srcs).dropped, /not a penalty call/);
});

test("a card named twice among the outcomes counts once", () => {
  const out = (call, condition) => ({ call, condition, source: 1, quote: q12 });
  const r = checkCall({ family: "cards", depends: [out("No card", "careless"), out("Yellow", "reckless"), out("Red", "excessive force"), out("Red", "clear chance denied")] }, sources);
  assert.deepEqual(r.depends.map((o) => o.call), ["No card", "Yellow", "Red"]);
});

test("a player the question puts in an offside position is not called Onside", () => {
  const reply = { family: "offside", call: "Onside", source: 4, quote: q11 };
  assert.equal(checkCall(reply, sources, "A player in an offside position ducks. Goal?").call, "Offside position, no offence");
  assert.equal(checkCall(reply, sources, "He was not in an offside position. Goal?").call, checkCall(reply, sources).call);
});

test("a line about time proves no foul call", () => {
  const text = "Additional time is allowed for a penalty kick to be taken and completed at the end of each half of the match or extra time.";
  const law14 = [{ n: 1, section: "Law 14  |  The Penalty Kick", location: "Law 14", text }];
  assert.match(checkCall({ family: "fouls", call: "No foul, play on", source: 1, quote: text }, law14).dropped, /about time/);
});

test("an answer that opens with it depends gets no single decision", () => {
  const one = { family: "cards", call: "Red", source: 1, quote: q12 };
  assert.match(checkCall(one, sources, "", "**Decision:** It depends on what the referee sees.").dropped, /it depends/);
  assert.equal(checkCall(one, sources, "", "**Decision:** Red card. It depends on nothing else.").call, "Red");
  assert.equal(checkCall(one, sources).call, "Red");
});
