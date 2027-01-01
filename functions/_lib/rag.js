// Prompts and formatting for grading and answering: a port of src/grade.py and
// src/generate.py. tests/parity checks the prompts and the formatted messages against the
// Python ones, so the two must change together.

import { afterTime, attackerFouls, indirectGoal } from "./moments.js";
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
- When the question is whether something is a foul, a handball or a penalty, the passage that says what makes it
  an offence is a 3: careless, reckless or excessive force for a push, trip, charge or any other contact between
  players; the handball definition for a ball on the hand or arm; the holding advice for shirt pulling.
- When it asks about a card, also give 3 to a list of cautions or sending-off offences that names the act.
- When it asks how a referee should judge or whether referees may differ, the passage on the referee's opinion is a 3.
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
  citations. Use the full format below only for incidents. Whether something is
  a foul, a handball, a penalty or a card is always an incident.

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
- Many rules turn on what the referee sees: whether contact was careless,
  reckless or used excessive force, whether a hand or arm was moved to the ball
  or made the body unnaturally bigger, whether a player interfered with an
  opponent. Whether something is a foul, a handball or a penalty is an incident,
  not a simple question.
- The user's words describe what happened, not the offence. "Handles the ball",
  "pushes", "hands on his back", "contact" and "goes down" say that something
  touched; they do not say that the test in the rule is met.
- When the facts given do not settle that test, the decision is "It depends on
  what the referee sees", followed at once by what makes it an offence and what
  makes it none, from the source that states the test. Never open with yes or no.
- When the facts given do settle it (on purpose, a punch, both feet off the
  ground at speed, a goal scored with the hand), decide. Never answer "it
  depends" when the sources settle the question.
- Under "Referee judgment" say, in two or three sentences, what the referee has
  to weigh here, what the sources leave open for these facts (say so when they do
  not mention them, such as a fall or how strong a push must be).
- Players holding or pushing each other while a corner or free kick comes in are
  where the ball is going, usually inside the penalty area, not where the kick is
  taken. If the question does not say, give both places.
- Label what the sources say separately from your own reasoning, and do not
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

const PENALTY_LINE = "- An offence punished by a direct free kick is a penalty when the offender commits it inside his own penalty area; nothing more is needed, so do not write that the sources lack it. While a corner or free kick \"comes in\", it has been taken and the ball is in play, and the players are in front of the goal, inside the penalty area, unless the question says otherwise: where the kick is taken from does not matter. An attacker's offence against a defender or the goalkeeper is never a penalty: it is a free kick to the defending team, and no goal-scoring opportunity was denied.";
// Said again after the question, where the model heeds it most: a judgement call is not a yes or a no.
export const JUDGE_NOTE = `Before you write, check:
- Does the question ask whether something is a foul, a handball, a penalty or a card? Find the test in the sources (careless, reckless or using excessive force; deliberate or unnaturally bigger; and so on) and see whether the facts given settle it. The question's own words ("handles the ball", "hands on his back", "goes down", "arms up") only say what touched what. A hand on an opponent's back is a possible push, not holding.
- What the question leaves out is not a no: if it does not say how the arm was held or how hard the contact was, that is not settled. Name the offence that fits the act: holding is done with the hands or arms only. When it is a foul in every case and only the card is open, say that it is a foul and that the card depends. When the fouled player was going towards goal, the card also depends on whether an obvious goal-scoring opportunity was denied: go through what the sources say must be considered. A tackle that trips may or may not have been an attempt to play the ball; if the question does not say, give both.
- Not settled: begin with exactly "**Decision:** It depends on what the referee sees." Then say when it is an offence and when it is not, what the referee has to weigh, and what the question or the sources leave open about these facts. Explain it plainly; do not write that referees may decide it differently. Never begin with yes or no.
- Offside: being in an offside position is not enough. When the question does not say whether the player blocked an opponent's view or affected an opponent, that is not settled, so it depends on that.
- Settled by the facts given, or a question about a rule: give that answer to the question as it was asked (to "does it count?", a goal that stands is a yes), without "it depends" and without a "Referee judgment" part. A card is settled when a list of cautionable or sending-off offences in the sources names this very act. Careless, reckless and excessive force grade a challenge on an opponent, not a hand on the ball.
${PENALTY_LINE}
- Work out who "we", "they" and "he" are, and which team each rule speaks about. If our team has fewer players, "they" are the team with more.
- Open with the answer for an ordinary match. An exception that only some competitions allow comes after it ("No, unless ..."). When something is allowed up to a certain moment, open with yes and say until when. When the rule differs before and after play restarts, give both.
- Asked whether something is "always" or "automatically" an offence when a test decides it: say that it is not automatic, and that a fair challenge is no offence.`;

// Moments that code recognises (moments.js): what the Laws make of each is the last part of the instructions, where the model
// heeds it most. Next to the question it was passed over, and the general line about penalties followed instead.
const OWN_PARTS = [
  [attackerFouls, `- The player who fouls here attacks this goal. So he is not inside his own penalty area: it is the other team's. The penalty rule is only for an
  offence inside the offender's own penalty area, so a penalty is not possible here, for either team. Do not mention one.
- When it is a foul: a direct free kick to the team that defends this goal, and a goal that follows does not count. The advantage rule is for
  the team that was fouled, so it cannot make this goal count. When it is a fair challenge: play goes on, and a goal counts.
- The source with the direct free kick offences is enough to decide this.`],
  [afterTime, `- Time is up, and the half goes on only for this penalty kick. The source on additional time for a penalty kick says when such a kick is over: as
  soon as the ball stops, goes out of play or is played by any player other than the defending goalkeeper, the kicker included.
- So a goal that a player scores from a rebound does not count: asked about one, open with "No". A kick that goes in directly, or off the
  goalkeeper, a post or the crossbar, counts.`],
  [indirectGoal, `- "Directly" in the rule for an indirect free kick means that no other player touches the ball on its way into the goal. Then it is no goal, and the
  source gives the restart.
- Once any other player has touched it on the way, the goalkeeper or a defender included, it does not go in directly: the goal counts.`],
];
export const ownPart = (question) => OWN_PARTS.filter(([fits]) => fits(question)).map(([, part]) => `\n\nThis question\n${part}`).join("");
// In the first two the general line about penalties would say something else: it is left out.
export const judgeNote = (question) => (attackerFouls(question) || afterTime(question) ? JUDGE_NOTE.replace(`${PENALTY_LINE}\n`, "") : JUDGE_NOTE);

// Everyday words that the model takes the wrong way, explained next to the question.
const SAYINGS = [[/\b(?:catch(?:es|ing)?|caught|clip(?:s|ped)?)\b[^.?!]*\b(?:ankle|foot|feet|leg|shin|heel|calf|knee)s?\b/i,
  "In football, catching or clipping a player's ankle, foot or leg means hitting it with the boot in a challenge: a kick or a trip. No hands are involved, so it is not holding."],
  [/\b(?:shield(?:s|ed|ing)?\b[^.?!]*\bball|(?:body|himself|herself) between\b[^.?!]*\bball)\b/i,
  "Shielding is standing between an opponent and the ball while the ball is in play. Letting it run out for a goal kick or a throw-in means that it is still rolling and close to the player: it is within playing distance unless the question says that it is far away."],
  [/\b(?:(?:go|goes|going|went|jump|jumps|jumping|jumped|rise|rises|rising|rose|leap|leaps|leaping|leapt) (?:up )?(?:for|to) (?:a|an|the|win) ?(?:\w+ )?(?:header|cross|ball|corner)|aerial (?:duel|challenge))\b/i,
  "Players who go up for a header or a high ball are challenging for the ball, so a rule for contact 'when not challenging for the ball' does not fit."],
  [/\bboard\b[^.?!]*\bminutes?\b/i,
  "The board is the one the fourth official holds up to show the additional time."],
  [/\b(?:ten|nine|eight|10|9|8)(?: men| players)?\b[^?]*\b(?:pens|penalties|shoot-?out)\b|\b(?:pens|penalties|shoot-?out)\b[^?]*\b(?:ten|nine|eight|10|9|8)(?: men| players)?\b/i,
  "The two teams have different numbers of players, and the rule asks something of one of them. Open by saying which team must act and what it must do, then what the other team does."],
  [/\b(?:subbed|taken|came|brought|hauled) off\b[^.]*[.?!]?[^.]*\bback\b/i,
  "Open with the answer for an ordinary match, where return substitutions are not used; the competitions that use them come after it as the exception."],
  [/\b(?:free[- ]kicks?\b[^.?!]*\bquick(?:ly)?|quick(?:ly)?\b[^.?!]*\bfree[- ]kicks?)\b/i,
  "Say also what changes if the referee has told the kicker to wait for the whistle, when a source covers it."],
  [/\btunnel\b/i,
  "The tunnel is off the field of play."],
  [/\b(?:blows?|blew|whistle)\b[^.?!]*\b(?:full|half)[- ]time|\b(?:full|half)[- ]time whistle\b|\bfinal whistle (?:goes|went|blows|blew)\b/i,
  "The whistle for the end of a half stops play at that moment. The sources give one case in which the half goes on after it: a penalty kick."],
  [/\bclimb(?:s|ed|ing)?\b[^.?!]*\b(?:him|opponent|player|(?:keeper|goalkeeper|goalie|defender|centre[- ](?:half|back)|full[- ]back)|(?:striker|forward|attacker|winger|centre[- ]forward|number (?:nine|ten|9|10)))s?\b/i,
  "Climbing on an opponent means jumping or leaning on him to reach the ball: it may be jumping at him, pushing him or charging him, judged by whether it was careless, reckless or used excessive force. It is not holding."],
  [/\b(?:at|from|on) (?:a|the|our|their) corner\b/i,
  "The corner has been taken and the ball is in play, unless the question says that it happened before the kick."],
  [/\b(?:away goals?|on aggregate|two legs|two-leg(?:ged)?)\b/i,
  "The Laws do not make away goals count double: they allow a competition to choose that rule, extra time or penalties. Open by saying that it depends on the competition's rules, then name the ways the Laws allow."]];
export const explained = (question) => SAYINGS.filter(([said]) => said.test(question)).map(([, meaning]) => `\n(${meaning})`).join("");

export function answerMessages(question, hits) {
  const sources = hits.map((h, i) => formatSource(i + 1, h)).join("\n\n");
  return [
    { role: "system", content: SYSTEM_PROMPT + ownPart(question) },
    { role: "user", content: `Sources:\n\n${sources}\n\nQuestion: ${question}${explained(question)}\n\n${judgeNote(question)}` },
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
