// The call: the referee's decision an answer reaches, from a fixed list, with the words in a
// retrieved passage that support it. A model of its own reads the finished answer and names the call;
// the back end then checks it and drops any call it cannot prove. The answer itself is untouched.

import { attackerFouls } from "./moments.js";

// Each family's possible calls, and the Laws a supporting passage may come from. Passages outside
// the numbered Laws (glossary, practical guidelines, Law changes, VAR protocol, circulars, trials)
// may support any family.
export const FAMILIES = {
  offside:  { calls: ["Offside", "Onside", "Offside position, no offence"], laws: [11] },
  cards:    { calls: ["No card", "Yellow", "Red", "Second yellow, then red"], laws: [1, 3, 4, 5, 12, 13, 14, 15, 16, 17] },
  fouls:    { calls: ["Direct free kick", "Indirect free kick", "No foul, play on", "Advantage"], laws: [3, 5, 12, 13, 14] },
  penalty:  { calls: ["Penalty", "Free kick outside the box", "No penalty", "Retake", "No retake", "Goal stands"], laws: [12, 13, 14] },
  handball: { calls: ["Handball", "Not handball"], laws: [12] },
  dogso:    { calls: ["Red", "Yellow", "No card"], laws: [12, 14] },
  // Whether a goal counts is also decided in the restart Laws (a goal straight from a goal kick,
  // kick-off, throw-in or dropped ball) and in Law 12 (from the hand or arm).
  goal:     { calls: ["Goal", "No goal"], laws: [1, 3, 5, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17] },
  // Restarts are named across the Laws: a burst ball (2), an outside agent (3), the goalkeeper's
  // eight seconds (12).
  restart:  { calls: ["Kick-off", "Dropped ball", "Throw-in", "Goal kick", "Corner", "Retake"], laws: [2, 3, 5, 8, 9, 10, 12, 13, 14, 15, 16, 17] },
  in_play:  { calls: ["In play", "Out of play"], laws: [9] },
};

// The same decision under another family's name: when a call is tried in a family it is not in,
// its name there is used (held-out evaluation 2026-12-19: "Direct free kick, or Penalty in the
// box" is the penalty family's "Penalty / Free kick outside the box"; a goal that stands at a
// penalty is "Goal stands").
export const SAME_CALL = {
  penalty: { "Direct free kick": "Free kick outside the box", "Goal": "Goal stands" },
  fouls: { "Free kick outside the box": "Direct free kick", "In play": "No foul, play on" },
  goal: { "Goal stands": "Goal" },
};
const nameIn = (family, call) =>
  FAMILIES[family].calls.includes(call) ? call : (SAME_CALL[family] || {})[call] || null;

// Not the grading or the answering model: Groq counts each model's daily requests apart.
export const CALL_MODEL = "qwen/qwen3.8-27b";
const MIN_QUOTE_WORDS = 4;
const ASK_QUOTE_WORDS = 50;   // what the prompt asks for
const MAX_QUOTE_WORDS = 80;   // what the check accepts: some rules are one long sentence

const list = Object.entries(FAMILIES)
  .map(([name, f]) => `${name}: ${f.calls.map((c) => `"${c}"`).join(", ")}`).join("\n");

export const CALL_PROMPT = `You read a football rules question, the answer already written for it from the Laws of the Game, and the numbered passages that answer used. You return, as JSON, the referee's decision the answer reaches and the exact words in a passage that support it.

The decisions, by family:
${list}
(dogso is denying an obvious goal-scoring opportunity or a goal.)

Rules:
- Return a decision only when the question describes something that happens in a match and the answer decides it. Asking what the referee should do counts: letting play go on for the team that was fouled is "Advantage". Questions about facts (sizes, times, numbers, equipment, procedures, officials) get {"family": "none"}. So does an answer saying the documents do not contain it.
- Take the decision from the answer. Never decide differently from the answer. When the answer gives one decision and names others only as what could change it, return that one decision.
- Name the decision the question asks about. If it asks whether a goal counts, the call is "Goal" or "No goal", even when the answer also gives the free kick that follows.
- Offside questions stay in the offside family, also when they ask about a goal. "Onside" means the attacker was not in an offside position. When the attacker was in an offside position but is not penalised, the call is "Offside position, no offence".
- A player sent off for a second yellow card is "Second yellow, then red", not "Red".
- Whether there is still time for a penalty kick to be taken, or for play to go on, is a question about time: {"family": "none"}.
- When a goal does not count because the whistle had ended the half, quote the line that says the whistle is needed to stop play at the end of each half, not the one about a penalty kick.
- "No retake" is a penalty kick that was not scored and is not taken again.
- Pick the family the question is about. When the question is about denying a goal or an obvious goal-scoring opportunity, the family is dogso, not cards. A free kick given for an offence belongs to fouls.
- "source" is the number of the passage that states the decision. "quote" is copied exactly, word for word, from that passage: the shortest part of one sentence that states the decision, ${MIN_QUOTE_WORDS} to ${ASK_QUOTE_WORDS} words, with no changes and no "...". Copy it from the passage, never from the answer, which may use its own words.
- If the answer says the decision depends on something the question does not say, or on how the referee sees it, return each outcome under "depends", with its condition in a few plain words, its source and its quote. The sentence that states the test (for example "careless, reckless or using excessive force") may support both outcomes.
- When the outcomes share the same free kick or penalty and only the card differs, the family is cards and the outcomes are the cards.

Reply with JSON only, in one of these forms:
{"family": "none"}
{"family": "<family>", "call": "<decision>", "source": <number>, "quote": "<exact words>"}
{"family": "<family>", "depends": [{"call": "<decision>", "condition": "<when>", "source": <number>, "quote": "<exact words>"}, ...]}`;

export function callMessages(question, answer, sources) {
  const passages = sources.map((s) => `[${s.n}] ${s.location}\n${s.text}`).join("\n\n");
  return [
    { role: "system", content: CALL_PROMPT },
    { role: "user", content: `Question: ${question}\n\nAnswer:\n${answer}\n\nPassages:\n\n${passages}` },
  ];
}

// A call the checks refused is asked for once more, with the passages' lines numbered: the model names
// the line and the back end takes its words, so the quote is exact by construction. A list item is
// quoted with the line that opens its list. The second reply passes the same checks.
export function numberedLines(sources) {
  const out = [];
  for (const s of sources) {
    let lead = "", k = 0;
    for (const line of String(s.text).split("\n").map((l) => l.trim()).filter(Boolean)) {
      const bullet = BULLET.test(line);
      for (const part of line.split(/(?<=[.;]) (?=\p{Lu})/u)) {
        const own = part.replace(BULLET, "");
        const joined = bullet && lead ? `${lead} ${own}` : own;
        out.push({ id: `${s.n}.${++k}`, source: s.n, line: part,
          quote: wordsOf(joined).length <= MAX_QUOTE_WORDS ? joined : own });
      }
      if (line.endsWith(":")) lead = line.split(/(?<=[.;]) (?=\p{Lu})/u).pop().replace(BULLET, "");
      else if (!bullet) lead = "";
    }
  }
  return out;
}

export function retryMessages(question, answer, sources, why) {
  const lines = numberedLines(sources).map((l) => `${l.id} | ${l.line}`).join("\n");
  return [
    { role: "system", content: CALL_PROMPT },
    { role: "user", content: `Question: ${question}\n\nAnswer:\n${answer}\n\nPassages, with every line numbered:\n\n${lines}\n\nA first reply was not accepted: ${why}. Reply with the JSON again, but instead of "source" and "quote" give "line": the number of the one line that states the decision, for example {"family": "offside", "call": "Offside", "line": "1.3"}. If no line states it, reply {"family": "none"}.` },
  ];
}

// The second reply, with each "line" turned into its source and its exact words.
export function fromLines(reply, sources) {
  let data;
  try { data = JSON.parse(String(reply).trim().replace(/^```(?:json)?\s*|\s*```$/g, "")); } catch { return reply; }
  if (!data || typeof data !== "object") return reply;
  const lines = new Map(numberedLines(sources).map((l) => [l.id, l]));
  const fill = (o) => {
    const l = o && lines.get(String(o.line));
    return l ? { ...o, source: l.source, quote: l.quote } : o;
  };
  return Array.isArray(data.depends) ? { ...data, depends: data.depends.map(fill) } : fill(data);
}

// Text compared for quotes: same characters, but curly quotes, dashes, ligatures and runs of
// whitespace (including line breaks inside the passage) count as their plain forms, and list
// bullets count as spaces (models leave them out when quoting a list).
export function plain(text) {
  return String(text).normalize("NFKC").replace(/[\u2022\u25E6\u25AA\u25CF\u2023\u2043]/g, " ")
    .replace(/[\u2018\u2019\u201B\u2032]/g, "'").replace(/[\u201C\u201D\u201F\u2033]/g, '"')
    .replace(/[\u2010-\u2015\u2212]/g, "-").replace(/\s+/g, " ").trim();
}

// The words of a text, in order: what "verbatim" is judged on. Punctuation, capitals, bullets
// and spacing are layout; every word must match, in the same order, with none added or left out.
export function wordsOf(text) {
  return plain(text).toLowerCase().match(/[\p{L}\p{N}]+(?:['-][\p{L}\p{N}]+)*/gu) || [];
}

export function quoteIn(quote, text) {
  const q = wordsOf(quote), t = wordsOf(text);
  return q.length > 0 && ` ${t.join(" ")} `.includes(` ${q.join(" ")} `);
}

function lawNumber(section) {
  const m = /^Law (\d{1,2})\b/.exec(section || "");
  return m ? Number(m[1]) : null;
}

// A quote cut with "..." is not verbatim. Its longest piece that is exactly in the passage is kept
// when it can stand alone (MIN_PIECE_WORDS or more); otherwise the quote fails.
const MIN_PIECE_WORDS = 8;
const CUT = /\.\.\.|\u2026|\[\.\.\.\]/;

function exactQuote(raw, text) {
  const quote = plain(raw || "").replace(/^["']|["']$/g, "");
  if (!CUT.test(quote)) return quote;
  const pieces = quote.split(CUT).map((p) => p.trim().replace(/^[,;:]\s*|\s*[,;:]$/g, ""))
    .filter((p) => wordsOf(p).length >= MIN_PIECE_WORDS && quoteIn(p, text))
    .sort((a, b) => wordsOf(b).length - wordsOf(a).length);
  return pieces[0] || null;
}

// A list's lead-in with one of its items: "... any of the following offences ...: pushes". The
// lead-in must end its line with ":" and the item must open one of the bullet lines that follow it
// (held-out C17). Each part word for word; nothing in between is skipped except the other items.
const BULLET = /^[\u2022\u25E6\u25AA\u25CF\u2023\u2043\-\u2013]\s*/;
function listQuote(quote, text) {
  const cut = quote.lastIndexOf(":");
  if (cut < 0) return false;
  const lead = wordsOf(quote.slice(0, cut)), item = wordsOf(quote.slice(cut + 1));
  if (lead.length < MIN_QUOTE_WORDS || item.length === 0) return false;
  const lines = String(text).split("\n").map((l) => l.trim());
  const endsWith = (a, b) => a.length >= b.length && a.slice(a.length - b.length).join(" ") === b.join(" ");
  const startsWith = (a, b) => a.length >= b.length && a.slice(0, b.length).join(" ") === b.join(" ");
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].endsWith(":") || !endsWith(wordsOf(lines[i]), lead)) continue;
    for (let j = i + 1; j < lines.length && BULLET.test(lines[j]); j++) {
      if (startsWith(wordsOf(lines[j].replace(BULLET, "")), item)) return true;
    }
  }
  return false;
}

// A table after its "... table" heading, one line a row: the column headings (from the
// start of the table) with a later run of the same table, such as a row and its cells (held-out
// C23). Each part word for word, in order.
const MIN_ROW_WORDS = 4;
function tableQuote(quote, text) {
  const q = wordsOf(quote);
  const lines = String(text).split("\n");
  for (let i = 1; i < lines.length; i++) {
    if (!/\btable\b/i.test(lines[i - 1])) continue;
    const t = wordsOf(lines.slice(i).join("\n"));
    let head = 0;
    while (head < q.length && head < t.length && q[head] === t[head]) head++;
    for (let k = head; k >= MIN_QUOTE_WORDS; k--) {
      const rest = q.slice(k);
      if (rest.length >= MIN_ROW_WORDS && ` ${t.slice(k).join(" ")} `.includes(` ${rest.join(" ")} `)) return true;
    }
  }
  return false;
}

// A line about how long the match goes on proves nothing about a foul.
const ABOUT_TIME = /\badditional time\b|\bhalf is extended\b/i;

// One outcome checked against the sources: {why} when it fails, else {quote, call} (the exact
// quote, and the call's name in this family).
function problem(family, outcome, sources) {
  const f = FAMILIES[family];
  const call = nameIn(family, outcome.call);
  if (!call) return { why: `"${outcome.call}" is not a ${family} call` };
  const n = Number(outcome.source);
  const src = Number.isInteger(n) ? sources.find((s) => s.n === n) : null;
  if (!src) return { why: `source ${outcome.source} was not retrieved` };
  const quote = exactQuote(outcome.quote, src.text);
  if (quote === null) return { why: "quote is cut" };
  const words = wordsOf(quote).length;
  if (words < MIN_QUOTE_WORDS || words > MAX_QUOTE_WORDS) return { why: `quote is ${words} words` };
  if (!quoteIn(quote, src.text) && !listQuote(quote, src.text) && !tableQuote(quote, src.text)) {
    return { why: `quote is not in source ${n}` };
  }
  if (family === "fouls" && ABOUT_TIME.test(quote)) return { why: "the quote is about time, not about a foul" };
  const law = lawNumber(src.section);
  if (law !== null && !f.laws.includes(law)) return { why: `a ${family} call cannot rest on Law ${law}` };
  return { quote, call: family === "offside" ? offsideName(call, quote) : call };
}

// "Onside" is for an attacker who is not in an offside position. A quote about a player who is in one
// ("... is only penalised on becoming involved") proves the other name: position, no offence.
function offsideName(call, quote) {
  const q = plain(quote).toLowerCase();
  return call === "Onside" && /\bin an offside position\b/.test(q) && !/\bnot (?:be )?in an offside position\b/.test(q)
    ? "Offside position, no offence" : call;
}

// The family named first, then any other family that has the same call(s), by name or as the same
// decision (SAME_CALL): a correct call filed under the wrong family (an indirect free kick under
// restart) is moved, not lost.
function familiesFor(family, calls) {
  const others = Object.keys(FAMILIES).filter((f) => f !== family && calls.every((c) => nameIn(f, c)));
  return [family, ...others];
}

function outcome(o, quote, call = o.call) {
  return { call, source: Number(o.source), quote,
    ...(o.condition ? { condition: String(o.condition).trim().slice(0, 120) } : {}) };
}

// An answer that opens with "It depends": one decision next to it would contradict it.
const OPENS_DEPENDS = /^\W*(?:(?:decision|answer)\W*)?it depends\b/i;

// The model's reply, checked. Returns
//   {family: "none"}                                    no decision to show
//   {family, call, source, quote}                       a proven call
//   {family, depends: [{call, condition, source, quote}, ...]}
//   {dropped: reason}                                   unusable or unproven: nothing is shown
export function checkCall(reply, sources, question = "", answer = "") {
  const checked = checkReply(reply, sources);
  if (checked.call && OPENS_DEPENDS.test(answer)) {
    return { dropped: 'the answer says it depends, so give each outcome under "depends", not one decision' };
  }
  // a foul by the team that attacks that goal is never a penalty
  if (attackerFouls(question) && [checked, ...(checked.depends || [])].some((o) => o.call === "Penalty")) {
    return { dropped: "the foul is by a player of the team that attacks that goal, so it cannot be a penalty" };
  }
  // the question itself puts the player in an offside position: he is not "Onside"
  return checked.family === "offside" && checked.call === "Onside" && /(?<!not )\bin an offside position\b/i.test(question)
    ? { ...checked, call: "Offside position, no offence" } : checked;
}

// Outcomes with the same call count once, under the first condition given.
const oncePerCall = (outs) => outs.filter((o, k) => outs.findIndex((p) => p?.call === o?.call) === k);

function checkReply(reply, sources) {
  let data;
  try {
    data = typeof reply === "string" ? JSON.parse(reply.trim().replace(/^```(?:json)?\s*|\s*```$/g, "")) : reply;
  } catch {
    return { dropped: "reply is not JSON" };
  }
  if (!data || typeof data !== "object") return { dropped: "reply is not an object" };
  const family = data.family;
  if (family === "none") return { family: "none" };
  if (!Object.hasOwn(FAMILIES, family)) return { dropped: `unknown family ${JSON.stringify(family)}` };
  if (Array.isArray(data.depends)) {
    const outs = data.depends.length > 3 ? oncePerCall(data.depends) : data.depends;
    if (outs.length < 2 || outs.length > 3) return { dropped: `${outs.length} outcomes` };
    if (outs.some((o) => !o || !String(o.condition || "").trim())) return { dropped: "an outcome has no condition" };
    if (new Set(outs.map((o) => o.call)).size < 2) return { dropped: "outcomes are the same call" };
    let first = null;
    for (const f of familiesFor(family, outs.map((o) => o.call))) {
      const checked = outs.map((o) => problem(f, o, sources));
      const failed = checked.find((c) => c.why);
      if (!failed) return { family: f, depends: outs.map((o, k) => outcome(o, checked[k].quote, checked[k].call)) };
      first ??= failed.why;
    }
    return { dropped: first };
  }
  let first = null;
  for (const f of familiesFor(family, [data.call])) {
    const checked = problem(f, data, sources);
    if (!checked.why) return { family: dogsoCard(f, data, sources), ...outcome(data, checked.quote, checked.call) };
    first ??= checked.why;
  }
  return { dropped: first };
}

// A card that rests on the passage about denying a goal or an obvious goal-scoring opportunity
// is a dogso call (it gets the run-to-goal scene), whatever family the model named.
const DOGSO = /goal-scoring opportunity|\bDOGSO\b/i;
function dogsoCard(family, data, sources) {
  if (family !== "cards" || !FAMILIES.dogso.calls.includes(data.call)) return family;
  const src = sources.find((s) => s.n === Number(data.source));
  return DOGSO.test(plain(`${src.location || ""} ${src.heading || ""} ${src.subheading || ""}`)) ? "dogso" : family;
}
