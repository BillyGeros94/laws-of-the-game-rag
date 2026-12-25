// Dealing the referee game's rounds: nothing repeats until everything has been seen, and a round mixes its subjects.
import { SCENES } from "./pitch.js";

const callsOf = (family) => Object.keys(SCENES[family].calls);

export function shuffle(list, random = Math.random) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}

// all: every situation; seen: numbers played, oldest first. Returns the round, and when the deck runs out
// (fresh: true) the shorter list of numbers still to be kept back, so the latest ones do not return at once.
export function deal(all, seen, size, random = Math.random) {
  const known = new Set(all.map((s) => s.n));
  let played = seen.filter((n) => known.has(n)), fresh = false;
  const left = () => all.filter((s) => !played.includes(s.n));
  let first = [];
  if (left().length < size) {
    first = left();   // the last few unseen ones open the round, then the deck starts again
    played = [...played.slice(-Math.floor(all.length / 3)), ...first.map((s) => s.n)];
    fresh = true;
  }
  const round = [...first], pool = shuffle(left(), random);
  while (round.length < size && pool.length) {
    // the fullest subjects go first in the draw, so the end of the deck is as mixed as its start
    const have = (f) => round.filter((s) => s.family === f).length, many = {};
    for (const s of pool) many[s.family] = (many[s.family] || 0) + 1;
    const least = Math.min(...pool.map((s) => have(s.family)));
    const open = pool.filter((s) => have(s.family) === least);
    const weight = open.map((s) => Math.sqrt(many[s.family]));
    let x = random() * weight.reduce((a, b) => a + b, 0), i = 0;
    while (i < open.length - 1 && (x -= weight[i]) > 0) i++;
    round.push(open[i]); pool.splice(pool.indexOf(open[i]), 1);
  }
  return { round: first.length ? round : shuffle(round, random), fresh, seen: played.filter((n) => !first.some((s) => s.n === n)) };
}

// Choices that could both be true, or make no sense here, are never offered side by side:
// - a second yellow only where the situation says the player is booked already;
// - "Onside" and "Offside position, no offence" both mean play on;
// - advantage starts with a foul, so it is only offered where it is the point of the situation;
// - before a penalty is given the question is whether to give one; after that, what the kick leads to, and once
//   the ball is in, "No retake" and "Goal stands" are the same thing.
const NOT_OFF = ["Onside", "Offside position, no offence"], GIVEN = ["Retake", "No retake", "Goal stands"];
function clash(s, call) {
  if (s.family === "cards" && call === "Second yellow, then red") return !s.booked;
  if (s.family === "cards" && call === "Yellow") return Boolean(s.booked);   // already booked: another yellow is the second
  if (s.family === "offside") return NOT_OFF.includes(s.call) && NOT_OFF.includes(call);
  if (s.family === "fouls") return call === "Advantage";
  if (s.family === "penalty") return GIVEN.includes(s.call) !== GIVEN.includes(call) || (s.scored && call === "No retake");
  return false;
}
// At most four calls to choose from, the right one always among them, always in the same order.
export function optionsFor(s, random = Math.random) {
  let others = callsOf(s.family).filter((c) => c !== s.call && !clash(s, c));
  if (s.family === "offside" && !NOT_OFF.includes(s.call)) others = [NOT_OFF[Math.floor(random() * 2)]];   // one way of saying "play on"
  others = shuffle(others, random).slice(0, 3);
  return callsOf(s.family).filter((c) => c === s.call || others.includes(c));
}
// How a choice is worded for a player who is booked already.
const BOOKED = { "No card": "Carry on", "Second yellow, then red": "Second yellow", Red: "Straight red" };
export const wording = (s, call) => (s.booked && BOOKED[call]) || call;
