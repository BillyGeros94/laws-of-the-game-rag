// Drawings of what the Laws say, as opposed to a call: the sizes and the exceptions. Pitches and dots only, no figures.
// No model picks them. A drawing is shown only when the answer cites the passage it belongs to, the question is
// about that case, and it agrees with the call. Every number below is in the Laws of the Game 2026/27.
import { player, contact, ball, arrow, box, placed, label, sized } from "./pitch.js";

const fade = (d) => `style="--d:${d}s"`;
// a measured distance: a line with a small bar at each end
function dim(from, to, delay, bar = 1) {
  const [x1, y1] = from, [x2, y2] = to;
  const len = Math.hypot(x2 - x1, y2 - y1), nx = -(y2 - y1) / len * bar / 2, ny = (x2 - x1) / len * bar / 2;
  return `<path class="dim" d="M${x1} ${y1}L${x2} ${y2}M${x1 - nx} ${y1 - ny}L${x1 + nx} ${y1 + ny}M${x2 - nx} ${y2 - ny}L${x2 + nx} ${y2 + ny}" ${fade(delay)}/>`;
}
const RIGHT = [37.5, 11.35, 70, 45.3];   // the attacking end, as in the penalty scenes
const ARC = '<path class="ch" d="M87.5 26.69A9.15 9.15 0 0 0 87.5 41.31"/>';   // 9.15 m from the mark, outside the area

/* ---------- Law 1 ---------- */
const rect = (w, h, cls, delay) => `<rect class="${cls}" x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" ${fade(delay)}/>`;
// the markings of the smallest pitch, to scale
const MARKINGS = '<path class="ch" d="M0 -22.5V22.5M-45 -20.15H-28.5V20.15H-45M45 -20.15H28.5V20.15H45M-45 -9.15H-39.5V9.15H-45M45 -9.15H39.5V9.15H45"/>'
  + '<path class="ch" d="M-28.5 -7.31A9.15 9.15 0 0 1 -28.5 7.31M28.5 -7.31A9.15 9.15 0 0 0 28.5 7.31M-45 -3.66H-47V3.66H-45M45 -3.66H47V3.66H45"/>'
  + '<circle class="ch" cx="0" cy="0" r="9.15"/><circle class="spot" cx="-34" cy="0" r=".6"/><circle class="spot" cx="34" cy="0" r=".6"/>';
const pitchSize = () => ({
  law: 1, plain: true, view: [-86.5, -56, 173, 112.04],
  svg: rect(90, 45, "size min", .1) + rect(120, 90, "size grow", .5) + rect(110, 75, "size band", 1.4) + rect(100, 64, "size hole", 1.4) + rect(90, 45, "size min", 1.4)
    + MARKINGS
    + `<path class="dim" d="M48.4 0H58.6M55 -2.6L58.6 0L55 2.6M-48.4 0H-58.6M-55 -2.6L-58.6 0L-55 2.6M0 -24.5V-43.4M-2.6 -39.8L0 -43.4L2.6 -39.8" ${fade(.6)}/>`,
  labels: [label(38, -46.5, "Largest 120 × 90 m", 1.2, "mid"), label(0, 24.8, "International 100–110 × 64–75 m", 1.7, "key mid below"),
    label(0, 20.6, "Smallest 90 × 45 m", .3, "mid")],
  says: "Pitch sizes to scale: from 90 by 45 metres to 120 by 90 metres; international matches 100 to 110 by 64 to 75 metres.",
});
const goalSize = () => ({
  law: 1, plain: true, view: [-6, -5.2, 12, 7.77],
  svg: `<path class="ground" d="M-6 0H6"/><path class="post in" d="M-3.72 0V-2.5H3.72V0" ${fade(.1)}/>`
    + dim([-3.66, -3], [3.66, -3], .7, .3) + dim([4.3, 0], [4.3, -2.44], 1.1, .3),
  labels: [label(0, -3.2, "7.32 m between the posts", .9, "key mid"), label(4.45, .3, "2.44 m high", 1.3, "key mid below")],
  says: "The goal: 7.32 metres between the insides of the posts, and 2.44 metres from the ground to the lower edge of the crossbar.",
});
const penaltyArea = () => ({
  law: 1, view: RIGHT,
  svg: box(.1) + ARC + dim([87.5, 20.4], [104, 20.4], .5, 1.6) + dim([98.5, 27.6], [104, 27.6], .9, 1.6)
    + dim([93, 34], [104, 34], 1.3, 1.6) + dim([93, 34], [85.08, 38.58], 1.7, 1.6),
  labels: [label(95.7, 19.4, "16.5 m", .7, "key mid"), label(101.2, 26.8, "5.5 m", 1.1, "mid"),
    label(98.6, 35, "11 m", 1.5, "key mid below"), label(82, 41.4, "9.15 m arc", 1.9, "mid below")],
  says: "The penalty area reaches 16.5 metres into the pitch, the goal area 5.5 metres. The penalty mark is 11 metres out, and the arc is 9.15 metres from the mark.",
});

/* ---------- Law 10 ---------- */
const straightIn = () => {
  const spots = [[[52.5, 34], 34, 1], [[103.4, 1.8], 31, 1], [[76, 20], 32.4, 1], [[70, 1.4], 31.6, 0], [[56, 49], 35.4, 0], [[79, 46], 36.6, 0]];
  return {
    law: 10,
    svg: spots.map(([from, y, yes], i) => placed(...from, .1 + i * .1) + arrow(from, [101.4, y], .5 + i * .3, yes ? "yes" : "no")).join(""),
    labels: [label(30, 54, "Pink counts, grey doesn't", 2.6, "mid"), label(43, 31.4, "Kick-off", .6, "key mid"), label(92, 9.4, "Corner", .9, "key mid"), label(66, 18.4, "Direct kick", 1.2, "key mid"),
      label(58, 2.6, "Throw-in", 1.5, "mid below"), label(47, 47, "Dropped ball", 1.8, "mid"), label(79, 48.4, "Indirect", 2.1, "mid below")],
    says: "Which restarts can go straight into the opponents' goal. A kick-off, a corner and a direct free kick count, as do a goal kick and a penalty. A throw-in, a dropped ball and an indirect free kick do not.",
  };
};

/* ---------- Law 11 ---------- */
const neverOffside = () => ({
  law: 11,
  svg: player(102, 36, "def", .05, 4) + player(80, 47, "def", .1, 4) + player(93, 31, "key", .2)
    + placed(5, 30, .3) + arrow([6.4, 30], [88.4, 31], .5) + placed(62, 1.2, .3) + arrow([63, 2.2], [89.2, 27.4], .9) + placed(103.4, 1.8, .3) + arrow([102.8, 3.4], [94.8, 26], 1.3),
  labels: [label(24, 28, "Goal kick", .8, "mid"), label(56, 10, "Throw-in", 1.2, "mid below"), label(90, 9.6, "Corner", 1.6, "mid"),
    label(47, 40, "Straight from these: no offside", 2.1, "key mid below")],
  says: "There is no offside offence when a player receives the ball straight from a goal kick, a throw-in or a corner kick, however far forward they are.",
});

/* ---------- Law 13: attackers and the wall (the 9.15 m is already in the free kick's own drawing) ---------- */
const theWall = () => ({
  law: 13, view: [58, 23.6, 31.5, 20.4], size: "auto",
  svg: player(62.6, 33.4, "att", .1) + placed(65, 32, .3)
    + [30, 31.8, 33.6].map((y, i) => player(75, y, "def", .4 + i * .05, 4)).join("") + player(75, 36.4, "att", .6)
    + dim([76.2, 34.25], [76.2, 35.75], 1, .8),
  labels: [label(75, 28.6, "A wall: three or more", .8, "mid"), label(75, 37.4, "Attackers keep 1 m away", 1.3, "key mid below")],
  says: "When three or more defenders form a wall at a free kick, every attacker stays at least 1 metre from it until the ball is in play.",
});

// where offside is judged from: a line across the pitch
const line = (x, d) => `<path class="oline" d="M${x} 1.5V66.5" ${fade(d)}/>`;
const keeperUp = () => ({ law: 11, view: RIGHT,
  svg: player(74, 24, "def", .1, 4) + player(98, 46, "def", .15, 4) + player(62, 38, "att", .1) + player(70, 46, "def", .2, 4) + line(74, .5) + player(87, 30, "key", .3) + ball([63.6, 37.4], [85.4, 30.6], 1.1),
  labels: [label(74, 20.8, "The keeper", .7, "mid"), label(94, 42.8, "One defender back", .9, "mid"), label(87, 32.8, "Only one behind: offside", 1.7, "key mid below")],
  says: "The goalkeeper is up the pitch and one defender is behind the attacker. The second-last opponent is the goalkeeper, so the attacker is offside." });
const cutBack = () => ({ law: 11, view: RIGHT,
  svg: player(102, 33, "def", .1, 4) + player(85, 28, "def", .15, 4) + player(80, 45, "def", .2, 4) + player(97, 23.4, "att", .1) + line(98.6, .6) + player(91, 37, "key", .3) + ball([98.6, 24], [91.6, 35.2], 1.2),
  labels: [label(84, 21.6, "Level with the ball", .8, "mid"), label(86, 39.8, "Behind the ball: onside", 1.8, "key mid below")],
  says: "The ball is cut back from near the goal line. The attacker is past the defenders but behind the ball, so it is not offside." });
const ownHalf = () => ({ law: 11,
  svg: player(101.5, 34, "def", .1, 4) + player(38, 14, "def", .15, 4) + player(42, 46, "def", .2, 4) + player(24, 22, "att", .1) + line(52.5, .5) + player(48.5, 29, "key", .3) + ball([25.8, 22.6], [46.8, 28.4], 1) + arrow([50.6, 29.4], [84, 33], 1.9),
  labels: [label(48.5, 32.4, "Own half: never offside", 1.6, "key mid below"), label(94, 28.6, "Keeper", .6, "mid")],
  says: "The attacker is ahead of every defender but still in their own half when the ball is played: not offside." });
const rebound = () => ({ law: 11, view: RIGHT,
  svg: player(102.4, 34, "def", .1, 4) + player(89, 46, "def", .15, 4) + player(74, 42, "att", .1) + line(89, .5) + player(95, 26.4, "key", .3) + arrow([75.8, 41.4], [98.6, 35], 1) + arrow([101, 31.8], [97.2, 28.6], 1.8, "yes"),
  labels: [label(74, 45, "Shot", 1.2, "mid below"), label(93.4, 36.8, "Saved", 1.7, "mid below"), label(86, 22, "Offside since the shot", 2.4, "key mid")],
  says: "The attacker is in an offside position when the shot is taken. The keeper saves it and the ball rebounds to them: offside." });
const view = () => ({ law: 11, view: RIGHT,
  svg: player(102.4, 34, "def", .1, 4) + player(86, 46, "def", .15, 4) + player(72, 35, "att", .1) + player(94, 34, "key", .3) + `<path class="dim" stroke-dasharray="1 .8" d="M100.4 34H96M92 34.2L74 34.9" ${fade(.8)}/>` + arrow([73.6, 34.4], [101.8, 30.8], 1.4),
  labels: [label(83, 28.6, "In the keeper's line of sight", 1.1, "key mid"), label(83, 37.4, "Offside without a touch", 2, "mid below")],
  says: "An attacker in an offside position stands in the goalkeeper's line of sight at the shot: offside, even without touching the ball." });

/* ---------- Law 12: the goalkeeper ---------- */
const backPass = () => ({
  law: 12, view: [35, -1.3, 70, 45.33],
  svg: box(.1, false) + player(100, 30, "key", .1, 4) + player(74, 21, "def", .2) + arrow([76, 21.7], [95, 28.2], .5)
    + player(86, -.2, "def", .3, 0, -3) + arrow([86.8, 2.2], [98, 25], 1.1) + player(80, 36, "def", .4) + arrow([82, 35.4], [95, 31.6], 1.7),
  labels: [label(57, 22.8, "Kicked back: no hands", .8, "key mid"), label(68.5, 11, "Throw-in back: no hands", 1.4, "key mid"), label(59, 34, "Headed back: hands allowed", 2, "mid")],
  says: "A goalkeeper may not handle the ball after a team-mate deliberately kicks it to them, or straight from a team-mate's throw-in. A header back may be handled, unless it is a trick to get round the Law.",
});
const eightSeconds = () => {
  const [cx, cy, r] = [92, 26, 6.4];
  const tick = (i) => {   // one of eight parts of the ring; the referee counts the last five with a raised hand
    const a = (i * 45 - 88) * Math.PI / 180, b = (i * 45 - 49) * Math.PI / 180;
    return `<path class="tick${i > 2 ? " last" : ""}" d="M${cx + r * Math.cos(a)} ${cy + r * Math.sin(a)}A${r} ${r} 0 0 1 ${cx + r * Math.cos(b)} ${cy + r * Math.sin(b)}" ${fade(.5 + i * .3)}/>`;
  };
  return {
    law: 12, view: [39, -1, 67, 43.39],
    svg: box(.1, false) + player(cx, cy, "def", .1, 4) + placed(cx - 2.4, cy, .3)
      + [0, 1, 2, 3, 4, 5, 6, 7].map(tick).join("") + arrow([cx + 3.2, cy - 7], [101.8, 4.6], 3.1),
    labels: [label(66, 21.6, "Eight seconds to release it", .7, "key mid"), label(64.6, 23, "The last five are counted down", 1.6, "mid below"),
      label(87, 11, "Longer: corner", 3.4, "key mid")],
    says: "A goalkeeper may control the ball with the hands for eight seconds. The referee counts down the last five with a raised hand; any longer and the other team gets a corner kick.",
  };
};

/* ---------- Laws 12, 13 and 14: where the kick is taken ---------- */
const holding = () => ({ law: 12, view: RIGHT,
  svg: box(.1) + player(103, 34, "def", .1, 4) + player(79, 28, "att", .15) + player(74.4, 30, "key", .2) + contact(76.8, 29, .7, 1.2) + arrow([81.4, 28.7], [90, 30.8], 1.1, "yes") + player(97, 31.6, "att", 1.6) + player(92.6, 33.4, "key", 1.7) + contact(94.9, 32.5, 2, 1.2),
  labels: [label(76, 25, "Holding starts outside", .9, "mid"), label(90, 37, "Goes on inside: penalty", 2.1, "key mid below")],
  says: "A defender starts holding an attacker outside the penalty area and keeps holding inside it: a penalty kick." });
const goalArea = () => ({ law: 13, view: [72, 20.4, 35, 22.65], size: "auto",
  svg: `<rect class="box lit" x="98.5" y="24.85" width="5.5" height="18.3" ${fade(.1)}/>` + player(103.4, 34, "def", .1, 2) + contact(101.6, 30.4, .5, 2.4) + arrow([100.6, 30.4], [99.8, 30.4], 1.2, "yes") + placed(98.5, 30.4, 1.7) + player(95.6, 31.2, "att", 1.6),
  labels: [label(100, 28.4, "Offence", .8, "mid"), label(92.4, 33, "Free kick on the area's line", 2, "key mid below")],
  says: "An indirect free kick to the attackers for an offence inside the goal area is taken from the nearest point on the goal area line." });
const offPost = () => ({ law: 14, view: RIGHT,
  svg: box(.1, false) + player(103.4, 36.4, "def", .1, 4) + player(90.6, 35, "key", .2) + placed(93, 34, .3) + arrow([94.2, 33.8], [102.4, 30.9], .8) + arrow([102.6, 29.6], [95.6, 27.4], 1.5, "yes"),
  labels: [label(91, 24, "Back off the post", 1.8, "mid"), label(86, 38.4, "Kicker can't play it again", 2.2, "key mid below")],
  says: "A penalty comes back off the post. The kicker may not play it again until another player has touched it; if they do, it is an indirect free kick." });

/* ---------- which one belongs to an answer ---------- */
// passage: the Law text the drawing shows, found in a passage the answer cites.
// asked:   what the question is about, in a fan's words as well as the Laws'. Every pattern in the list must match.
// not:     words that make it another case.
// agrees:  the call it may stand next to. A drawing that shows a ruling never contradicts the one above it.
const KEEPER = /\b(goal[\s-]?)?(keeper|keepers|goalie|goaly|keepr|gk)\b/i;
const SIZE = /\b(how (big|large|wide|long|high|tall|far|deep)|size|sizes|dimensions?|measure\w*|width|height|length|distance)\b/i;
const offside = (...calls) => (call) => call?.family === "offside" && calls.includes(call.call);
const NOT_OFF = ["Onside", "Offside position, no offence"];
const POSITION = /nearer to the opponents. goal line than both the ball/i;
export const FACTS = {
  "Keeper up the pitch": { make: keeperUp, passage: POSITION, agrees: offside("Offside"),
    asked: [/\b(goal[\s-]?)?(keeper|goalie|goaly|gk)\b.*\b(up\s?field|up the (pitch|field|other end)|up for|(goes|went|gone|going|comes?|came|coming|run|ran) (up|forward)|off (his|her|their|the) line|out of (his|her|their|the) (goal|box|area)|stranded|rush\w*)|\b(only )?(one|1|a single|just the) (defender|opponent)\b.*\b(behind|between|back|on the line)\b/i],
    not: /(keeper|goalie|goaly|gk)( then| quickly)? (kick|throw|launch|punt|boot|clear|roll|hit|pass|drop)\w*|sav(e|es|ed)\b|rebound/i },
  "The cut-back": { make: cutBack, passage: POSITION, agrees: offside("Onside"),
    asked: [/cut[\s-]?back|cuts? (it|the ball) back|pull\w* (it |the ball )?back|squar(e|es|ed)\b|behind the ball|\b(pass\w*|play\w*|roll\w*|laid|lay\w*|knock\w*) (it |the ball )?(back|backwards|sideways|square)\b/i], not: /(defender|opponent)\w* (\w+ )?(pass|play|head|kick|roll|knock)\w*|keeper|goalie|rebound|deflect/i },
  "In your own half": { make: ownHalf, passage: POSITION, agrees: offside(...NOT_OFF),
    asked: [/\b(own|his|her|our) half\b|halfway line/i], not: /opponents?.? half/i },
  "Blocking the view": { make: view, passage: /line of vision/i, agrees: offside("Offside"),
    asked: [/\b(view|sight|vision|unsight\w*|screen\w*)\b|(can.?t|cannot|couldn.?t|could not) see|(in front of|block\w*) (the |their |his |her )?(goal[\s-]?)?(keeper|goalie|goaly|gk)/i] },
  "The rebound": { make: rebound, passage: /rebounded or been deflected/i, agrees: offside("Offside"),
    asked: [/rebound\w*|\bsav(e|es|ed)\b|parr(y|ies|ied)|spill\w*|palm\w*|(comes?|came|bounces?|bounced) (back )?(out|off)\b|(hits?|off) the (post|bar|crossbar|woodwork|upright)|deflect\w*|push\w* (it |the (ball|shot) )?(out|away)/i] },
  "No offside from these": { make: neverOffside, passage: /no offside offence if a player receives/i, agrees: (call, question) => (call ? offside(...NOT_OFF)(call) : /offside/i.test(question)),
    asked: [/goal[\s-]?kick|throw[\s-]?(in|n)|\bthrow\b|corner/i], not: /up for (a|the|his|her|their)|clear(s|ed|ance)/i },
  "The keeper's eight seconds": { make: eightSeconds, passage: /more than eight seconds/i, agrees: (call) => call?.call !== "Indirect free kick",
    asked: [KEEPER, /\b(seconds?|secs?|too long|how long|hold\w* (on|onto)?|hang\w* on|time[\s-]?wast\w*|wast\w* time)\b/i], not: /penalty|goal[\s-]?kick/i },
  "Too close to goal": { make: goalArea, passage: /nearest point on the goal area line/i, agrees: (call) => !call || call.family === "none" || call.call === "Indirect free kick",
    asked: [/goal area|(six|6|five|5)[\s-]?(yard|yd|metre|m\b)|(yards?|yds?|metres?|meters?|feet) (from|out)|close to (the )?goal/i, /\b(free[\s-]?kick|indirect|back[\s-]?pass|taken|idfk|ifk)\b/i], not: /goal[\s-]?kick|\bwall\b|\bown (goal area|six|6)/i },
  "Hands or no hands": { make: backPass, passage: /deliberately kicked to the goalkeeper/i,
    asked: [KEEPER, /back[\s-]?pass|\b(pass\w*|head\w*|chest\w*|knee\w*|kick\w*|roll\w*|play\w*|nod\w*|knock\w*)\b.*\b(back|to)\b|throw[\s-]?in|team[\s-]?mate/i, /\b(hands?|handl\w*|pick\w*|catch\w*|caught|grab\w*|gather\w*|scoop\w*|back[\s-]?pass|hold\w*)\b/i], not: /outside (the|his|her|their) (box|penalty|area)|offside|flick|trick/i,
    agrees: (call, question) => !(/\bhead\w*/i.test(question) && call?.call === "Indirect free kick") },
  "Holding into the box": { make: holding, passage: /starts holding an attacker outside/i, agrees: (call) => call?.family === "penalty" && call.call === "Penalty",
    asked: [/hold\w*|held|pull\w*|tug\w*|grab\w*|drag\w*|shirt/i, /\b(box|area)\b/i, /outside|into|before|start\w*|beg[au]n/i] },
  "Penalty off the post": { make: offPost, passage: /must not play the ball again until it has touched another|kicker deliberately touches the ball again/i,
    agrees: (call) => !["Goal", "Goal stands", "No penalty", "Penalty", "Retake"].includes(call?.call),
    asked: [/\b(pen|pens|penalt(y|ies)|spot[\s-]?kick|shoot[\s-]?out)\b/i, /\b(post|bar|crossbar|woodwork|upright|frame)\b/i], not: /\bsav(e|es|ed)\b|parr|(keeper|goalie|goaly).*(touch|finger|tip|hand)|\bwide\b|\bearly\b|over the (bar|crossbar)|off (his|her|the) line/i },
  "Straight into the goal": { make: straightIn, agrees: (call) => call?.family !== "offside" && call?.call !== "Retake", passage: /scored directly|directly into the opponents|without touching at least two/i,
    asked: [/\b(straight|direct|directly)\b|without (another|a|any|anyone|touching|being)|nobody (else )?touch\w*/i, /\b(score[sd]?|scoring|goal|net|in)\b/i, /kick[\s-]?off|goal[\s-]?kick|throw[\s-]?in|corner|free[\s-]?kick|indirect|dropped ball|drop ball/i], not: /\bown (net|goal)|offside|pick\w*/i },
  "Attackers and the wall": { make: theWall, passage: /form a .wall|from a .wall/i, asked: [/\bwall\b/i], not: /scrap\w*|\bdraw\w*|spray|a line\b/i },
  "The penalty area": { make: penaltyArea, passage: /16\.5 m/i, asked: [SIZE, /penalty|\b(box|18|eighteen)\b|\b(mark|spot|arc)\b/i], not: /wall|opponents?|players?|keeper|goalie|stand|offence/i },
  "The goal": { make: goalSize, passage: /7\.32 m/i, asked: [SIZE, /\bgoals?\b|goal[\s-]?(posts?|mouth)|\b(posts|crossbar|bar)\b/i], not: /goal[\s-]?(line|area|kick)|penalty|stand|offence|from goal|length of the (pitch|field)|keeper|goalie|throw|shot|scor/i },
  "Pitch size": { make: pitchSize, passage: /minimum 90 m|min\. 90 m/i, asked: [SIZE, /\b(pitch|pitches|field|touch[\s-]?lines?|goal[\s-]?lines?)\b/i], not: /penalty|goal area|\bball\b|leave|off the/i },
};
export function factScene(name) {
  const f = Object.hasOwn(FACTS, name) ? FACTS[name] : null;
  return f ? sized(f.make) : null;
}
// sources: the passages, numbered from 1; citedNumbers: the ones the answer cites. First match wins.
export function factFor(sources, citedNumbers, question = "", call = null) {
  const cited = [...citedNumbers].map((n) => sources[n - 1]).filter(Boolean).map((s) => s.context || s.text || "");
  for (const [name, f] of Object.entries(FACTS)) {
    if (!f.asked.every((re) => re.test(question)) || f.not?.test(question)) continue;
    if (f.agrees && !f.agrees(call, question)) continue;
    if (cited.some((text) => f.passage.test(text))) return { name, scene: factScene(name) };
  }
  return null;
}
export const factsForLaw = (n) => Object.keys(FACTS).filter((name) => factScene(name).law === n);
