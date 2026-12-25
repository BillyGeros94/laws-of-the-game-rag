// The pitch: draws the referee's call as a small illustration (typical positions, not the ones in the question).
// Coordinates are metres on a 105 x 68 pitch; the attack goes left to right, towards the goal at x = 105.
// Colour: greyscale, with the one accent for the signal (the offside line, the player being judged);
// yellow and red only for cards. Labels are HTML on top, so they stay readable on a phone.
import { escapeHtml } from "./render.js";

export const LINES = `
  <rect class="ch" x="1" y="1" width="103" height="66" rx="1"/>
  <path class="ch" d="M52.5 1v66"/><circle class="ch" cx="52.5" cy="34" r="9.15"/>
  <rect class="ch" x="1" y="13.85" width="16.5" height="40.3"/><rect class="ch" x="87.5" y="13.85" width="16.5" height="40.3"/>
  <rect class="ch" x="1" y="24.85" width="5.5" height="18.3"/><rect class="ch" x="98.5" y="24.85" width="5.5" height="18.3"/>
  <circle class="spot" cx="12" cy="34" r=".35"/><circle class="spot" cx="93" cy="34" r=".35"/>
  <rect class="goal" x="0" y="30.34" width="1" height="7.32"/><rect class="goal" x="104" y="30.34" width="1" height="7.32"/>`;

/* ---------- the pieces ---------- */
// kinds: "att" attacker (filled), "def" defender (ring), "key" the player the call is about (accent),
// "keyoff" a player in an offside position who stays out of it (accent ring, dashed)
const R = 1.7;
let K = 1;   // size of players, ball and markers: a close-up family sets it smaller (sceneFor)
export function player(x, y, kind, delay = 0, from = -5, fromY = 0) {
  const cls = { att: "pl att", def: "pl def", key: "pl key", keyoff: "pl keyoff" }[kind];
  return `<circle class="${cls} in" cx="${x}" cy="${y}" r="${R * K}" style="--d:${delay}s;--sx:${from}px;--sy:${fromY}px"/>`;
}
// the referee: a small grey diamond
export function referee(x, y, delay, fromX = 0, fromY = 3) {
  const h = 1.2 * K;
  return `<g class="in" style="--d:${delay}s;--sx:${fromX}px;--sy:${fromY}px"><rect class="ref" x="${x - h}" y="${y - h}" width="${2 * h}" height="${2 * h}" transform="rotate(45 ${x} ${y})"/></g>`;
}
// where the foul happened: a dot and a ring that pops
export function contact(x, y, delay, r = 2.8) {
  return `<circle class="hit" cx="${x}" cy="${y}" r="${r * K}" style="--d:${delay}s"/><circle class="hitdot" cx="${x}" cy="${y}" r="${.7 * K}" style="--d:${delay}s"/>`;
}
// a card held up: "y", "r" or "none" (dashed, empty); it rises from below and tilts
export function card(x, y, kind, delay) {
  const cls = { y: "pcard y", r: "pcard r", none: "pcard none" }[kind];
  return `<rect class="${cls}" x="${x - 2.1}" y="${y - 2.9}" width="4.2" height="5.8" rx=".55" style="--d:${delay}s"/>`;
}
export function ball(from, to, delay) {
  const [fx, fy] = [from[0] - to[0], from[1] - to[1]];
  return `<path class="pass" d="M${from[0]} ${from[1]}L${to[0]} ${to[1]}" pathLength="1" style="--d:${delay}s"/>
    <circle class="ball" cx="${to[0]}" cy="${to[1]}" r="${.95 * K}" style="--d:${delay}s;--fx:${fx}px;--fy:${fy}px"/>`;
}
// an arrow for where play goes next: the shaft draws, then the head appears
export function arrow(from, to, delay, cls = "") {
  const a = Math.atan2(to[1] - from[1], to[0] - from[0]) * 180 / Math.PI;
  return `<path class="arrow ${cls}" d="M${from[0]} ${from[1]}L${to[0]} ${to[1]}" pathLength="1" style="--d:${delay}s"/>
    <path class="ahead ${cls}" d="M0 ${-1.3 * K}L${2.6 * K} 0L0 ${1.3 * K}z" transform="translate(${to[0]} ${to[1]}) rotate(${a})" style="--d:${delay + .55}s"/>`;
}
// the distance opponents keep at a free kick: 9.15 m
function ring(x, y, delay) {
  return `<circle class="dist" cx="${x}" cy="${y}" r="9.15" style="--d:${delay}s"/>`;
}
function vline(x, delay, cls = "oline") {
  return `<path class="${cls}" d="M${x} 1.5V66.5" style="--d:${delay}s"/>`;
}
export const label = (x, y, text, delay, cls = "") => ({ x, y, text, delay, cls });

/* ---------- offside (Law 11) ---------- */
// Second-last defender on x = 80; the goalkeeper is the last. The passer plays the ball at the moment shown.
const LINE_X = 80;
function offsideBase(delay = 0) {
  return [
    player(101.5, 34, "def", delay + .05, 5),                  // goalkeeper
    player(LINE_X, 17, "def", delay + .1, 5),                  // second-last defender: sets the line
    player(70, 52, "def", delay + .15, 5),
    player(69, 13, "def", delay + .2, 5),
    player(58, 30, "att", delay + .1),                         // the passer
    player(64, 54, "att", delay + .2),
  ].join("");
}

const OFFSIDE = {
  Offside: () => ({
    svg: offsideBase() + vline(LINE_X, .5) + player(86, 40, "key", .25) + ball([59.6, 30.6], [84.4, 39.4], 1.1),
    labels: [label(LINE_X, 10.2, "Second-last defender", .7, "below"), label(86, 43, "Ahead when the ball is played", 1.6, "key below")],
    says: "The attacker is nearer the goal line than the second-last defender when a team-mate plays the ball, and receives it: offside.",
  }),
  Onside: () => ({
    svg: offsideBase() + vline(LINE_X, .5) + player(LINE_X, 42, "key", .25) + ball([59.6, 30.6], [78.4, 41.4], 1.1),
    labels: [label(LINE_X, 10.2, "Second-last defender", .7, "below"), label(LINE_X, 45, "Level: onside", 1.6, "key below")],
    says: "The attacker is level with the second-last defender when the ball is played: not in an offside position.",
  }),
  "Offside position, no offence": () => ({
    svg: offsideBase() + vline(LINE_X, .5) + player(88, 48, "keyoff", .25) + player(76, 28, "att", .3)
      + ball([59.6, 30.4], [74.4, 28.4], 1.1),
    labels: [label(LINE_X, 10.2, "Second-last defender", .7, "below"), label(88, 44.5, "Offside position, not involved", 1.6, "key"),
      label(76, 24.8, "Onside team-mate plays on", 1.8)],
    says: "A player stands in an offside position but does not touch the ball or interfere with an opponent: no offence.",
  }),
};
// "It depends": the shared part, the attacker beyond the line, and no ball played yet.
const OFFSIDE_SHARED = () => ({
  svg: offsideBase() + vline(LINE_X, .5) + player(86, 40, "key", .25),
  labels: [label(LINE_X, 10.2, "Second-last defender", .7, "below"), label(86, 43, "In an offside position", 1.4, "key below")],
  says: "An attacker in an offside position: whether it is an offence depends on what happens next.",
});

/* ---------- cards (Law 12) ---------- */
// The referee goes to the player and holds up the card. No offence is drawn: a card can follow a foul,
// a celebration, dissent or spitting alike, so the scene shows only what every card shares.
const PLAYER = [55, 38], REF = [63, 33.5], CARD_AT = [63, 26];
function booking() {
  return [
    player(46, 22, "def", .05, 5), player(72, 47, "def", .1, 5), player(40, 46, "att", .1), player(82, 13, "att", .15),
    player(PLAYER[0], PLAYER[1], "key", .2),
    referee(REF[0], REF[1], .55, 8, -4),            // the referee runs in
  ].join("");
}
const who = label(PLAYER[0], PLAYER[1] + 3.2, "The player", .9, "key below");
const cardLabel = (text, delay) => label(CARD_AT[0], CARD_AT[1] - 4.2, text, delay);
const CARDS = {
  Yellow: () => ({
    svg: booking() + card(...CARD_AT, "y", 1.2),
    labels: [who, cardLabel("Yellow: a caution", 1.6)],
    says: "The referee shows the player the yellow card: a caution.",
  }),
  Red: () => ({
    svg: booking() + card(...CARD_AT, "r", 1.2),
    labels: [who, cardLabel("Red: sent off", 1.6)],
    says: "The referee shows the player the red card: sent off.",
  }),
  "Second yellow, then red": () => ({
    svg: booking() + card(CARD_AT[0] - 2.6, CARD_AT[1], "y", 1.2) + card(CARD_AT[0] + 2.6, CARD_AT[1], "r", 2),
    labels: [who, cardLabel("Second yellow, then red", 2.3)],
    says: "A second caution: the referee shows the second yellow card, then the red. The player is sent off.",
  }),
  "No card": () => ({
    svg: booking() + card(...CARD_AT, "none", 1.2),
    labels: [who, cardLabel("No card", 1.6)],
    says: "No card: the player is neither cautioned nor sent off.",
  }),
};
const CARDS_SHARED = () => ({
  svg: booking() + card(...CARD_AT, "none", 1.2),
  labels: [who, cardLabel("Which card depends", 1.6)],
  says: "Whether the player gets a card, and which, depends on the details.",
});

/* ---------- fouls and free kicks (Law 12, 13) ---------- */
// The spot of the offence is marked; no collision is drawn, since many offences (a keeper's handling, dangerous
// play, impeding) involve none. Then what follows: the free kick from the spot, or play carrying on.
const SPOT = [64, 30];
function offence(delay = 0) {
  return [
    player(52, 18, "att", delay + .05), player(48, 44, "att", delay + .1), player(91, 50, "def", delay + .1, 5),
    player(84, 22, "def", delay + .15, 5), player(101.5, 34, "def", delay + .2, 5),
    referee(54, 48, delay + .3, -6, 0),
    contact(SPOT[0], SPOT[1], delay + .6),
  ].join("");
}
const spotLabel = label(SPOT[0], SPOT[1] - 3.4, "The offence", .9, "key");
const FOULS = {
  "Direct free kick": () => ({
    svg: offence() + ring(...SPOT, 1.1) + player(71, 36, "def", 1.2, 4) + player(72, 26, "def", 1.25, 4)
      + ball([58, 34], [SPOT[0] - 1.6, SPOT[1] + .6], 1.3) + arrow([SPOT[0] + 1, SPOT[1]], [101, 32.6], 2.1),
    law: 13, labels: [spotLabel, label(SPOT[0], SPOT[1] + 15, "Opponents 9.15 m away", 1.5, "below"),
      label(100, 38.2, "Can score directly", 2.6, "key below")],
    says: "A direct free kick from the spot of the offence: opponents stay 9.15 m away, and a goal can be scored directly.",
  }),
  "Indirect free kick": () => ({
    svg: offence() + ring(...SPOT, 1.1) + player(71, 36, "def", 1.2, 4) + player(72, 26, "def", 1.25, 4)
      + ball([58, 34], [SPOT[0] - 1.6, SPOT[1] + .6], 1.3) + player(66, 47, "att", .3)
      + arrow([SPOT[0], SPOT[1] + 1.2], [65.6, 44.8], 2.1),
    law: 13, labels: [spotLabel, label(SPOT[0], SPOT[1] + 10.4, "Opponents 9.15 m away", 1.5, "below"),
      label(66, 49.4, "Another player must touch it", 2.6, "key below")],
    says: "An indirect free kick from the spot of the offence: a goal counts only if another player touches the ball first.",
  }),
  "No foul, play on": () => ({
    svg: offence().replace(/<circle class="hit[\s\S]*$/, "") + player(SPOT[0], SPOT[1], "att", .2)
      + player(SPOT[0] + 3.4, SPOT[1] - 1.6, "def", .25, 4) + arrow([SPOT[0] + 1.6, SPOT[1] + 1], [80, 36], 1.1),
    labels: [label(SPOT[0], SPOT[1] + 3.4, "Fair: no offence", .9, "below"), label(80, 39.6, "Play on", 1.7, "key below")],
    says: "No offence: the referee lets play continue.",
  }),
  Advantage: () => ({
    law: 5,   // advantage is the referee's power, Law 5.3
    svg: offence() + player(76, 38, "key", .3) + arrow([SPOT[0] + 1.6, SPOT[1] + 1], [74.4, 37.2], 1.2)
      + arrow([77.6, 38], [92, 40], 1.9),
    labels: [spotLabel, label(84, 43, "Advantage: play on", 2.4, "key below")],
    says: "An offence, but the fouled team keeps a clear chance: the referee plays advantage and play continues.",
  }),
};
const FOULS_SHARED = () => ({
  svg: offence(),
  labels: [spotLabel, label(SPOT[0], SPOT[1] + 3.6, "What follows depends", 1.2, "below")],
  says: "An offence: what follows depends on the details.",
});

/* ---------- the penalty kick (Law 12, 13, 14) ---------- */
// The penalty area lights; the offence is inside or outside its line. At the kick: the taker, the
// goalkeeper on the line, and for a retake the player who came into the area too early.
const MARK = [93, 34];
export function box(delay, lit = true) {
  return `<rect class="box${lit ? " lit" : ""}" x="87.5" y="13.85" width="16.5" height="40.3" style="--d:${delay}s"/>`;
}
function around(delay = 0) {
  return [player(74, 18, "att", delay + .05), player(70, 50, "att", delay + .1), player(80, 42, "def", delay + .1, 5),
          player(77, 28, "def", delay + .15, 5), player(103, 34, "def", delay + .2, 5)].join("");
}
function kick(delay = 0) {   // the moment of a penalty kick: everyone else outside the area, keeper on the line
  return [player(103.6, 34, "def", delay + .1, 4), player(88.6, 37.4, "att", delay + .15),
          player(84, 22, "att", delay + .2), player(84, 46, "def", delay + .2, 5), player(75, 37, "def", delay + .25, 5)].join("");
}
const PENALTY = {
  Penalty: () => ({
    law: 12,
    svg: box(.2) + around() + contact(97, 24, .7) + ball([97.6, 25.6], [MARK[0] - .2, MARK[1]], 1.3),
    labels: [label(97, 20.6, "Offence inside the area", 1, "key"), label(MARK[0], MARK[1] + 3, "Penalty kick", 1.9, "below")],
    says: "A direct free kick offence by a defender inside their own penalty area: a penalty kick.",
  }),
  "Free kick outside the box": () => ({
    law: 13,
    svg: box(.2, false) + around() + contact(84.2, 28, .7) + ring(84.2, 28, 1.1)
      + ball([86, 31], [82.8, 28.6], 1.3),
    labels: [label(84.2, 24.6, "Outside the line", 1, "key"), label(84.2, 37.6, "Free kick, not a penalty", 1.7, "below")],
    says: "The offence is outside the penalty area: a free kick, not a penalty.",
  }),
  "No penalty": () => ({
    law: 12,   // no foul, so no penalty: a Law 12 question
    svg: box(.2, false) + around()
      + player(97, 24, "att", .3) + player(99.6, 22.6, "def", .35, 4) + arrow([97, 26], [94, 32], 1.1),
    labels: [label(97, 20, "No offence", 1, ""), label(94, 35, "No penalty: play on", 1.6, "key below")],
    says: "A fair challenge in the penalty area: no penalty, play continues.",
  }),
  Retake: () => ({
    svg: box(.2, false) + kick() + `<circle class="ball" cx="${MARK[0]}" cy="${MARK[1]}" r=".95"/>`
      + arrow([MARK[0] + 1, MARK[1] - .4], [103, 31.8], 1.1) + `<circle class="retake" cx="${MARK[0]}" cy="${MARK[1]}" r="2.6" style="--d:1.9s"/>`,
    labels: [label(MARK[0] - 1, MARK[1] + 6.4, "Offence at the kick", 1.2, "below"), label(MARK[0], MARK[1] - 3.4, "Retake from the mark", 2.2, "key")],
    says: "An offence at the penalty kick that the Laws punish with a retake: the kick is taken again from the penalty mark.",
  }),
  "No retake": () => ({
    svg: box(.2, false) + kick() + `<circle class="ball" cx="${MARK[0]}" cy="${MARK[1]}" r=".95"/>`
      + arrow([MARK[0] + 1, MARK[1] - .4], [104.6, 26.4], 1.1),
    labels: [label(MARK[0] - 1, MARK[1] + 6.4, "Penalty taken", .8, "below"), label(99.6, 18.4, "Not scored: no retake", 1.8, "key")],
    says: "The penalty is not scored and the Laws do not give another: the kick is not taken again.",
  }),
  "Goal stands": () => ({
    svg: box(.2, false) + kick() + `<circle class="ball" cx="${MARK[0]}" cy="${MARK[1]}" r=".95"/>`
      + arrow([MARK[0] + 1, MARK[1] - .4], [104.4, 31.6], 1.1),
    labels: [label(MARK[0] - 1, MARK[1] + 6.4, "Penalty taken", .8, "below"), label(101, 27.6, "In: the goal stands", 1.8, "key")],
    says: "The penalty is scored and nothing changes it: the goal stands.",
  }),
};
const PENALTY_SHARED = () => ({
  svg: box(.2) + kick() + `<circle class="ball" cx="${MARK[0]}" cy="${MARK[1]}" r=".95"/>`,
  labels: [label(MARK[0] - 1, MARK[1] + 6.4, "What follows depends", 1, "below")],
  says: "A penalty-area situation: the outcome depends on the details.",
});

/* ---------- handball (Law 12) ---------- */
// A close-up from above: shoulders, head, arms. The Laws turn on whether the arm made the body unnaturally
// bigger, so the scene shows the arm away from the body or close to it, and the ball's path into it.
const BODY = [60, 34], BODY_SCALE = 1.35;
function body(arm, delay = .2) {
  const [x, y] = BODY;
  const arms = arm === "out"
    ? `<path class="limb" d="M${x - .1} ${y - 1}L${x - 1} ${y - 2.7}"/><circle class="hand" cx="${x - 1}" cy="${y - 2.7}" r=".22"/>
       <path class="limb" d="M${x + .1} ${y + 1}L${x + .65} ${y + 1.35}"/>`
    : `<path class="limb" d="M${x + .05} ${y - 1.05}L${x + .7} ${y - 1.3}"/><path class="limb" d="M${x + .05} ${y + 1.05}L${x + .7} ${y + 1.3}"/>`;
  // the outer group slides in (CSS transform); the inner one scales the drawing (SVG transform)
  return `<g class="in" style="--d:${delay}s;--sx:1px;--sy:0px"><g transform="translate(${x} ${y}) scale(${BODY_SCALE}) translate(${-x} ${-y})">${arms}
    <ellipse class="torso" cx="${x}" cy="${y}" rx=".55" ry="1.2"/><circle class="head" cx="${x}" cy="${y}" r=".42"/></g></g>`;
}
const shooter = () => player(49, 30, "att", .1, -2) + player(68, 39.5, "def", .15, 2) + player(67, 26.5, "att", .15, 2);
const HANDBALL = {
  Handball: () => ({
    svg: shooter() + body("out") + ball([50, 30.4], [BODY[0] - 1.35, BODY[1] - 4.15], .9) + contact(BODY[0] - 1.35, BODY[1] - 3.65, 1.6),
    labels: [label(BODY[0] - 1.35, BODY[1] - 5.55, "Arm away from the body", 1.2, "key"),
             label(BODY[0], BODY[1] + 2.5, "Body made unnaturally bigger", 2, "below")],
    says: "The ball hits an arm held away from the body, making the body unnaturally bigger: handball.",
  }),
  "Not handball": () => ({
    svg: shooter() + body("in") + ball([50, 31.4], [BODY[0] - 1.24, BODY[1] - .4], .9),
    labels: [label(BODY[0] + .5, BODY[1] - 2.6, "Arm close to the body", 1.2, ""),
             label(BODY[0], BODY[1] + 2.5, "Not handball", 2, "key below")],
    says: "The ball hits the player with the arm close to the body, in a natural position: not handball.",
  }),
};
const HANDBALL_SHARED = () => ({
  svg: shooter() + body("in") + arrow([50.6, 30.8], [57.6, 33.2], .9),
  labels: [label(BODY[0], BODY[1] + 2.5, "Depends on the arm's position", 1.6, "below")],
  says: "The ball is heading at the player: whether it is handball depends on where the arm is.",
});

/* ---------- denying a goal (DOGSO, Law 12) ---------- */
// The run at goal (direction and distance), the defenders, the offence that stops it, then the card.
// Outside the area it is a red; inside, with a genuine attempt to play the ball, a penalty and a yellow.
function run(at, delay = 0) {   // the attacker with the ball, heading for goal; the keeper; other defenders far behind
  const [x, y] = at;
  return [player(103.4, 34, "def", delay + .05, 4), player(60, 22, "def", delay + .1, 4), player(56, 45, "def", delay + .1, 4),
          player(x, y, "att", delay + .15), ball([x - 9, y + 3], [x + 2.8, y + .4], delay + .2),
          arrow([x + 4.4, y + .8], [100.5, 33.4], delay + .9)].join("");
}
function denied(at, from, delay = 1.6) {   // the defender (the player the call is about) comes in; the offence is marked
  return player(from[0], from[1], "key", delay - .4, -4, 2) + contact(at[0] - 2, at[1] + 1.8, delay, 1.3);   // at the heel
}
const RUN_OUT = [78, 30], RUN_IN = [89, 24];
const DOGSO = {
  Red: () => ({
    svg: run(RUN_OUT) + denied(RUN_OUT, [74, 33.6]) + card(72, 25.4, "r", 2.2),
    labels: [label(92, 34.4, "Clear run at goal", 1.3, "below"), label(72, 21.8, "Denied a clear chance", 2.5, "key")],
    says: "An attacker has a clear run at goal with only the keeper to beat; a defender's offence stops it: sent off.",
  }),
  Yellow: () => ({
    law: 12,
    svg: box(.1, false) + run(RUN_IN) + denied(RUN_IN, [85, 27.6]) + card(80, 42, "y", 2.2)
      + `<circle class="ball" cx="93" cy="34" r=".95" style="--d:2.4s;animation:fadein .3s var(--d) both"/>`,
    labels: [label(87, 30.6, "In the area, a try for the ball", 1.7, "key below"),
             label(77.4, 46.2, "Penalty and a yellow", 2.5, "end")],
    says: "Inside the penalty area, the defender denies the chance while genuinely trying to play the ball: a penalty kick and a caution.",
  }),
  "No card": () => ({
    svg: run(RUN_OUT) + denied(RUN_OUT, [74, 33.6]) + card(72, 25.4, "none", 2.2),
    labels: [label(92, 34.4, "The chance", 1.3, "below"), label(72, 21.8, "No card", 2.5)],
    says: "A goal-scoring chance is stopped, but no card is shown.",
  }),
};
const DOGSO_SHARED = () => ({
  svg: run(RUN_OUT) + denied(RUN_OUT, [74, 33.6]) + card(72, 25.4, "none", 2.2),
  labels: [label(92, 34.4, "Clear run at goal", 1.3, "below"), label(72, 21.8, "Which card depends", 2.5)],
  says: "A goal-scoring chance is denied: which card depends on where and how.",
});

/* ---------- goal or no goal (Law 10) ---------- */
// A goal needs the whole ball over the goal line between the posts, so "Goal" shows exactly that.
// "No goal" has many reasons (an offence, the ball off the referee, not over the line), so it stays neutral.
function goalLine(delay, cls) {
  return `<path class="gline ${cls}" d="M104 30.34V37.66" style="--d:${delay}s"/>`;
}
const shot = (delay = 0) => player(86, 31, "att", delay + .1, -2) + player(102.4, 32.2, "def", delay + .15, 2) + player(92, 39, "def", delay + .15, 2);
const GOAL = {
  Goal: () => ({
    svg: shot() + ball([87.4, 31.4], [104.7, 35.2], .6) + goalLine(1.3, "in"),
    labels: [label(104.7, 37.4, "Wholly over the line", 1.5, "key below")],
    says: "The whole ball crosses the goal line between the posts: a goal.",
  }),
  "No goal": () => ({
    svg: shot() + arrow([87.4, 31.4], [103.2, 34.9], .6) + goalLine(1.3, "out"),
    labels: [label(103.2, 37.6, "Does not count", 1.5, "below")],
    says: "The goal does not count.",
  }),
};
const GOAL_SHARED = () => ({
  svg: shot() + arrow([87.4, 31.4], [103.2, 34.9], .6),
  labels: [label(103.2, 37.6, "Goal or not depends", 1.4, "below")],
  says: "Whether this is a goal depends on the details.",
});

/* ---------- restarts (Law 8, 15, 16, 17) ---------- */
// Where play restarts, and the distance opponents must keep. A retake can follow any restart, so it stays neutral.
export function keep(x, y, r, delay) {   // the distance kept, drawn as a dashed accent circle
  return `<circle class="keep" cx="${x}" cy="${y}" r="${r}" style="--d:${delay}s"/>`;
}
export const placed = (x, y, delay) => `<circle class="ball" cx="${x}" cy="${y}" r="${.95 * K}" style="--d:${delay}s;--fx:0px;--fy:-4px"/>`;
const RESTART = {
  "Kick-off": () => ({
    law: 8, view: [26.25, 17, 52.5, 34],
    svg: player(51, 36.5, "att", .1) + player(40, 22, "att", .15) + player(35, 47, "att", .15) + player(45, 31, "att", .2)
      + player(67, 21, "def", .15, 5) + player(70, 45, "def", .15, 5) + player(63.4, 31, "def", .2, 5)
      + keep(52.5, 34, 9.15, .7) + placed(52.5, 34, .4),
    labels: [label(52.5, 40.4, "Opponents 9.15 m away, own half", 1.2, "key below")],
    says: "A kick-off from the centre mark: opponents stay in their own half, at least 9.15 m from the ball.",
  }),
  "Dropped ball": () => ({
    law: 8, view: [26.5, 23.6, 32, 20.7],
    svg: referee(40.4, 31.4, .2, -4, 0) + player(43.6, 35.8, "att", .3) + player(48.5, 30, "def", .35, 4) + player(36.5, 39, "att", .35)
      + player(48, 39.5, "def", .4, 4) + keep(42.5, 34, 4, .9) + placed(42.5, 34, .6),
    labels: [label(42.5, 29.6, "Everyone else 4 m away", 1.3, "key")],
    says: "A dropped ball: the referee drops it, and all other players stay at least 4 m away until it is in play.",
  }),
  "Throw-in": () => ({
    law: 15, view: [45, -1.5, 30, 19.4],
    svg: player(60, -.3, "att", .1, 0, -3) + placed(60, 1, .3) + keep(60, 1, 2, .8) + player(64.6, 4.2, "def", .3, 4)
      + player(52, 13, "att", .35) + player(60, 15, "def", .4, 4) + arrow([59.4, 2.4], [53, 11.4], 1.4),
    labels: [label(66, 7.6, "Opponents 2 m away", 1.1, "key below")],
    says: "A throw-in from the point where the ball crossed the touchline: opponents stand at least 2 m away.",
  }),
  "Goal kick": () => ({
    law: 16, view: [37.5, 11.35, 70, 45.3],
    svg: box(.3) + player(100.4, 32, "def", .1, 4) + placed(102.2, 29.6, .4) + player(84, 24, "att", .2) + player(83, 44, "att", .25)
      + player(80, 34, "att", .25) + player(95, 51, "def", .3, 4) + arrow([101, 29.6], [89.4, 27.4], 1.3),
    labels: [label(101, 23.4, "From the goal area", .8), label(64, 43, "Opponents outside the area", 1.4, "key below")],
    says: "A goal kick from anywhere in the goal area: opponents stay outside the penalty area until the ball is in play.",
  }),
  Corner: () => ({
    law: 17, view: [74, -1.8, 33, 21.4],
    svg: player(104.8, -.3, "att", .1, 0, -3) + placed(103.4, 1.8, .3) + keep(104, 1, 9.15, .8)
      + player(92, 10, "def", .3, 4) + player(96.6, 14, "def", .35, 4) + player(93, 16.5, "att", .35) + player(99, 17.5, "att", .4)
      + arrow([102.6, 3], [99.6, 15.4], 1.5),
    labels: [label(91, 4.6, "Opponents 9.15 m away", 1.1, "key")],
    says: "A corner kick from the corner area: opponents stay at least 9.15 m from the corner arc until it is in play.",
  }),
  Retake: () => ({
    law: null, view: [36, 22.7, 35, 22.67],
    svg: player(55, 30, "att", .1) + placed(58, 34, .3) + player(65, 27, "def", .2, 4) + player(64, 41, "def", .25, 4)
      + `<circle class="retake" cx="58" cy="34" r="2" style="--d:.9s"/>`,
    labels: [label(58, 37, "Taken again", 1.2, "key below")],
    says: "The restart is not valid, so it is taken again.",
  }),
};
const RESTART_SHARED = () => ({
  law: null, view: [36, 22.7, 35, 22.67],
  svg: player(55, 30, "att", .1) + placed(58, 34, .3),
  labels: [label(58, 36.6, "Which restart depends", 1, "below")],
  says: "How play restarts depends on the details.",
});

/* ---------- in or out of play (Law 9) ---------- */
// A close-up of the touchline, drawn with its width: the line is part of the pitch, so a ball touching it is in.
// The ball is also out when the referee stops play, so the line is shown as an example ("e.g."), not the reason.
const TL = { y0: .86, y1: 1.14 };   // the touchline band (its width exaggerated a little to be seen)
function touchline(delay) {
  return `<rect class="tline" x="40" y="${TL.y0}" width="45" height="${TL.y1 - TL.y0}" style="--d:${delay}s"/>`;
}
const toLine = (to, delay) => player(57, 8.2, "att", .1) + player(65, 6, "def", .15, 4) + ball([57.8, 7.2], to, delay);
const INPLAY = {
  "In play": () => {
    const r = .95 * K, at = [62, TL.y0 + r * .45];
    return {
      svg: touchline(.1) + toLine(at, .5),
      labels: [label(68.5, 3.2, "In play: e.g. on the line", 1.4, "key below")],
      says: "The ball is still in play, for example while any part of it is on the touchline.",
    };
  },
  "Out of play": () => {
    const r = .95 * K, at = [62, TL.y0 - r - .08];
    return {
      svg: touchline(.1) + toLine(at, .5),
      labels: [label(69, 3.2, "Out: e.g. wholly over the line", 1.4, "key below")],
      says: "The ball is out of play, for example once the whole of it has crossed the touchline.",
    };
  },
};
const INPLAY_SHARED = () => ({
  svg: touchline(.1) + toLine([61.4, 2.6], .5),
  labels: [label(66.5, 4.4, "In or out depends", 1.2, "below")],
  says: "Whether the ball is in or out of play depends on the details.",
});

/* ---------- the registry: one entry per family, filled in a family at a time ---------- */
export const SCENES = {
  offside: { law: 11, calls: OFFSIDE, shared: OFFSIDE_SHARED },
  cards: { law: 12, calls: CARDS, shared: CARDS_SHARED },
  fouls: { law: 12, calls: FOULS, shared: FOULS_SHARED },
  penalty: { law: 14, calls: PENALTY, shared: PENALTY_SHARED, view: [37.5, 11.35, 70, 45.3] },
  dogso: { law: 12, calls: DOGSO, shared: DOGSO_SHARED, view: [37.5, 11.35, 70, 45.3] },
  goal: { law: 10, calls: GOAL, shared: GOAL_SHARED, view: [80, 25.5, 26.25, 17], size: .5 },
  restart: { law: 8, calls: RESTART, shared: RESTART_SHARED, size: "auto" },
  in_play: { law: 9, calls: INPLAY, shared: INPLAY_SHARED, view: [51.5, -2.2, 21, 13.6], size: "auto" },
  handball: { law: 12, calls: HANDBALL, shared: HANDBALL_SHARED, view: [42.5, 22.67, 35, 22.67], size: .5 },
};

// {law, svg, labels, says} for a call, or null when there is nothing to draw (yet).
export function sceneFor(call) {
  if (!call || call.family === "none") return null;
  const fam = SCENES[call.family];
  if (!fam) return null;
  const make = call.depends ? fam.shared : fam.calls[call.call];
  if (!make) return null;
  // size "auto": shapes shrink with the scene's zoom, so players look the same size whatever the view
  if (fam.size === "auto") {
    const view = make().view || fam.view;
    K = view ? Math.min(1, 1.25 / (105 / view[2])) : 1;
  } else K = fam.size || 1;
  try { return { law: fam.law, view: fam.view, ...make() }; } finally { K = 1; }
}

// A scene made outside the registry (facts.js), with its shapes sized for its own zoom.
export function sized(make) {
  const { view, size } = make();
  K = size === "auto" && view ? Math.min(1, 1.25 / (105 / view[2])) : 1;
  try { return make(); } finally { K = 1; }
}

// Every drawn call whose scene belongs to Law n, in the registry's order (for the Laws pages).
export function scenesForLaw(n) {
  const out = [];
  for (const [family, fam] of Object.entries(SCENES)) {
    for (const call of Object.keys(fam.calls)) {
      const scene = sceneFor({ family, call });
      if (scene && scene.law === n) out.push({ family, call, scene });
    }
  }
  return out;
}

// Puts a scene into a figure.pitch (with an <svg> holding g.play, and a .labels layer). Returns true if drawn.
export function playScene(figure, scene) {
  const play = figure.querySelector("g.play"), layer = figure.querySelector(".labels");
  const svg = figure.querySelector("svg");
  if (!scene) { play.innerHTML = ""; layer.innerHTML = ""; svg.setAttribute("viewBox", "0 0 105 68"); figure.classList.remove("plain"); figure.style.setProperty("--z", "1"); return false; }
  // a scene may zoom in on part of the pitch (same 105:68 shape); labels are placed in that view
  const [vx, vy, vw, vh] = scene.view || [0, 0, 105, 68];
  svg.setAttribute("viewBox", `${vx} ${vy} ${vw} ${vh}`);
  figure.style.setProperty("--z", String(105 / vw));   // pitch lines stay the same thickness when zoomed
  figure.classList.toggle("plain", Boolean(scene.plain));   // a scene that is not on the pitch hides its lines
  play.innerHTML = scene.svg;
  // near the right edge a label hangs left of its point, near the left edge right of it, so it stays on the pitch
  const side = (f) => (f > .67 ? " end" : f < .33 ? " start" : "");
  layer.innerHTML = scene.labels.map((l) => {
    const fx = (l.x - vx) / vw, fy = (l.y - vy) / vh;
    return `<span class="pl-label${side(fx)} ${l.cls}" style="left:${fx * 100}%;top:${fy * 100}%;--d:${l.delay}s">${escapeHtml(l.text)}</span>`;
  }).join("");
  svg.setAttribute("aria-label", `Illustration. ${scene.says}`);
  return true;
}
