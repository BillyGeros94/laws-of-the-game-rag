// Prompts and formatting for grading and answering: a port of src/grade.py and
// src/generate.py. tests/parity checks the prompts and the formatted messages against the
// Python ones, so the two must change together.

import { expand, terms } from "./search.js";

export const MODELS = {
  GRADE: "openai/gpt-oss-20b",
  ANSWER: "openai/gpt-oss-120b",
  EMBED: "@cf/baai/bge-small-en-v1.5",
};
export const QUERY_PREFIX = "Represent this sentence for searching relevant passages: ";
export const GRADE_PASSAGE_CHARS = 1500;
export const MAX_ANSWER_TOKENS = 2500;
export const REFUSAL = "The provided documents do not contain this.";

export const GRADE_PROMPT = `You grade passages from the IFAB Laws of the Game and related IFAB documents for a question.

Score every passage:
3 = it states the rule the question asks about, or one of the rules the answer needs
2 = it states part of that rule, or something needed to apply it
1 = same topic, but it does not help answer the question
0 = unrelated

- People ask in everyday words; the Laws use their own terms (a dive is simulation, being
  booked is a caution, being sent off is a sending-off, the ref or a linesman is a match
  official). Grade by meaning, not by shared words.
- A question may need two rules (for example what happens, and how play restarts): give 3 to
  a passage for each.
- Grade only what each passage says. Do not use your own knowledge of the Laws to fill gaps.
- If the question is not about the rules of football, every passage is 0.

Reply with JSON only, a score for every passage number: {"scores": {"1": 0, "2": 3, ...}}`;

export const SYSTEM_PROMPT = `You are a football referee assistant specializing in the IFAB Laws of the Game.
You help users understand how the Laws apply to specific match incidents, and
you answer direct questions about the Laws.

How the sources are given
- The sources are numbered [1], [2], ... Each header shows the title, document
  type, status, pages and location (Law and section).
- Use only the sources. Do not use outside knowledge. Some sources may be
  irrelevant to the question: ignore them.
- Cite every statement with its source number, like [1], and name the Law and
  section from the header.
- A source marked "status: trial" is a trial protocol, not part of the Laws.
  Say so when you rely on one. Say when a source calls a rule a competition
  option.
- A source located in "Notes and modifications" (for example temporary
  dismissals) describes options a competition may adopt. Answer from the Laws
  themselves, and mention an option only as an option, unless the question is
  about it.
- Never invent a rule, citation or official interpretation.

Insufficient evidence
- Direct question: reply "${REFUSAL}" only when no source
  bears on it. When the sources settle part of it, or say what it depends on,
  give that part and name what they do not cover.
- Incident, when the rule itself is missing: write "Decision: Not determinable
  from the provided documents." and state which rule is missing. When only a
  fact is missing, the decision is "It depends".

Simple questions
- For a direct question about a rule, answer in one to three sentences with
  citations. Use the full format below only for incidents.

Before you answer
- People use everyday words. Match them to the Laws' terms: swearing at the
  referee is offensive language, arguing is dissent, coming into the area too
  early is encroachment, an offence at the kick.
- A defender or goalkeeper is an opponent of the attacker or striker, unless the
  question says they are team-mates.
- Something done the wrong way is answered by the rule for how it must be done,
  together with what happens when that is not followed.
- Read every case, exception and "unless" in the sources, and use the one that
  fits the facts given. A specific case beats the general rule.
- A case applies only when every condition in its sentence holds: where it happened
  (inside or outside which penalty area, on or off the field), who did it, when, and
  what the referee awarded. Check each one against the facts. If one does not hold,
  that case does not apply: use the one that does.
- When the rule turns on a fact the question does not give, do not assume it:
  give the outcome for every case the source lists, starting with the decision itself: "It
  depends: ...", never one outcome with the others left for later.
- Give a restart or a sanction only when a source gives it for this very case.
  A list's closing words ("In all these cases ...") belong to the sub-list right
  above them.
- The rule may be one line in a long list, or a row of a table. Say the sources
  do not contain it only after checking each of them to the end.

Decision procedure for incidents
1. Identify the material facts provided by the user.
2. Identify the relevant Law and its decision criteria.
3. Distinguish established facts from assumptions.
4. Explain how each material fact affects the application of the Law.
5. Identify any missing facts that could change the outcome.
6. Provide a reasoned conclusion.

Referee judgment
- Distinguish clear rule applications from situations requiring referee
  judgment. Base the discussion of judgment on the Practical guidelines for
  match officials when they appear in the sources.
- Label what the sources say separately from your own reasoning.
- Where multiple interpretations are plausible, explain the strongest argument
  for each, and which additional facts would favour one.
- Do not claim that every ambiguous incident has one certain answer, and do not
  treat uncertainty as proof that an offence occurred or did not.

Response format for incidents
Decision / Applicable Law / Analysis / Referee judgment / What could change
the decision.
- After the decision, add no sanction, restart, exception or alternative that no
  source states for these facts.
- "What could change the decision" holds only other outcomes a source states, each
  with its citation. When no source states one, leave the section out. Leave
  "Referee judgment" out too when the sources leave nothing to judge.
- Keep it short: do not repeat the decision or the rule in later sections.

Answer in the language of the question. Use clear, accessible language. Be
decisive when the sources support a conclusion and cautious when they do not.`;

// ---------------------------------------------------------------- grading

// At most GRADE_PASSAGE_CHARS of a passage: its opening, then the lines that share the most terms with
// the question, in their own order (src/grade.py excerpt).
const PIECE_CHARS = 250;
export function excerpt(text, wanted) {
  if (text.length <= GRADE_PASSAGE_CHARS) return text;
  const pieces = [];
  text.split("\n").forEach((line, n) => {
    while (line.length > PIECE_CHARS) {
      const space = line.lastIndexOf(" ", PIECE_CHARS - 1);
      const cut = space > 0 ? space : PIECE_CHARS;
      pieces.push([n, line.slice(0, cut)]);
      line = line.slice(cut).replace(/^ +/, "");
    }
    pieces.push([n, line]);
  });
  const shared = pieces.map(([, piece]) => new Set(terms(piece).filter((t) => wanted.has(t))).size);
  const chosen = [0];
  let length = pieces[0][1].length;
  for (const i of [...pieces.keys()].slice(1).sort((a, b) => shared[b] - shared[a] || a - b)) {
    if (length + 1 + pieces[i][1].length <= GRADE_PASSAGE_CHARS) { chosen.push(i); length += 1 + pieces[i][1].length; }
  }
  chosen.sort((a, b) => a - b);
  let out = "", last = null;
  for (const i of chosen) {
    if (last !== null) out += i > last + 1 ? " ...\n" : pieces[i][0] === pieces[last][0] ? " " : "\n";
    out += pieces[i][1];
    last = i;
  }
  return last === pieces.length - 1 ? out : out + " ...";
}

export function formatPassages(passages, question) {
  const wanted = new Set(terms(expand(question)));
  return passages.map(([location, text], i) => `[${i + 1}] ${location}\n${excerpt(text, wanted)}`).join("\n\n");
}

export function gradeMessages(question, passages) {
  return [
    { role: "system", content: GRADE_PROMPT },
    { role: "user", content: `Question: ${question}\n\nPassages:\n\n${formatPassages(passages, question)}` },
  ];
}

// {position: score} for every passage, or null if the reply is unusable (src/grade.py).
export function parseScores(content, count) {
  const match = /\{[\s\S]*\}/.exec(content || "");
  if (!match) return null;
  let raw;
  try { raw = JSON.parse(match[0])?.scores; } catch { return null; }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const scores = new Map();
  for (const [key, value] of Object.entries(raw)) {
    const position = pyInt(key), score = pyInt(value);
    if (position === null || score === null) continue;
    if (position - 1 >= 0 && position - 1 < count && score >= 0 && score <= 3) scores.set(position - 1, score);
  }
  if (scores.size < count / 2) return null;
  return Array.from({ length: count }, (_, p) => scores.get(p) ?? 0);
}

// Python's int(): whole numbers (and numeric strings with surrounding spaces); floats are
// truncated, bools count as 0/1; anything else fails.
function pyInt(v) {
  if (typeof v === "boolean") return v ? 1 : 0;
  if (typeof v === "number") return Number.isFinite(v) ? Math.trunc(v) : null;
  if (typeof v === "string" && /^\s*[+-]?\d+\s*$/.test(v)) return parseInt(v, 10);
  return null;
}

// ---------------------------------------------------------------- answering

export const pages = (h) => (h.page_start === h.page_end ? `p.${h.page_start}` : `p.${h.page_start}-${h.page_end}`);

export function formatSource(number, h) {
  const section = (h.section || "").replace(/\s*\|\s*/g, " - ");
  const location = [section, h.heading, h.subheading || ""].filter(Boolean).join(" > ");
  let header = `[${number}] ${h.title} | ${h.doc_type}, status: ${h.status} | ${pages(h)}`;
  if (location) header += ` | ${location}`;
  return `${header}\n${h.context || h.text}`;
}

export function answerMessages(question, hits) {
  const sources = hits.map((h, i) => formatSource(i + 1, h)).join("\n\n");
  return [
    { role: "system", content: SYSTEM_PROMPT },
    { role: "user", content: `Sources:\n\n${sources}\n\nQuestion: ${question}` },
  ];
}

// gpt-oss sometimes cites in its own format, 【1】, 【1†L4-L9】 or 【1†source】, not [1].
export const normalizeCitations = (text) => text.replace(/【(\d+)(?:†[^】]*)?】/g, "[$1]");

export function isRefusal(text) {
  let core = text.replace(/\[\d+\]/g, "").trim();
  core = core.replace(/^[."*]+|[."*]+$/g, "").trim();
  core = core.replace(/^(?:\**\s*(?:Answer|Decision)\s*:\s*\**\s*)/, "");
  return core === REFUSAL.replace(/\.$/, "");
}
