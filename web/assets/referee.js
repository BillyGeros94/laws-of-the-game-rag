// The referee game: five situations, the reader makes the call, then the ruling, its drawing and the Law's words.
// No model: every ruling was written and checked beforehand (data/game/situations.csv).
// What has been played is kept on this device only, so no situation comes back until all of them have been seen.
import "./chrome.js";
import { escapeHtml, cardOf, FAMILY_LABEL } from "./render.js";
import { LINES, sceneFor, playScene } from "./pitch.js";
import { factScene } from "./facts.js";
import { deal, optionsFor, wording } from "./deal.js";
import { scorePicture } from "./picture.js";

const $ = (s) => document.querySelector(s);
const ROUND = 5, KEY = "referee-seen";
const el = { game: $("#game"), play: $("#g-play"), end: $("#g-end"), count: $("#g-count"), dots: $("#g-dots"), q: $("#g-q"),
  calls: $("#g-calls"), result: $("#g-result"), fig: $("#g-scene"), kicker: $("#g-kicker") };
const ASKS = { offside: "Offside or not?", cards: "Which card?", fouls: "What do you give?", penalty: "What do you give?", handball: "Handball?",
  dogso: "Which card?", goal: "Does it count?", restart: "How does play restart?", in_play: "In or out of play?" };

let all = [], seen = [], round = [], at = 0, given = [], scene = null, shared = false;
try { seen = JSON.parse(localStorage.getItem(KEY)) || []; } catch { /* private mode: remembered for this visit only */ }
if (!Array.isArray(seen)) seen = [];
function remember(n) {
  seen = [...seen.filter((x) => x !== n), n];
  try { localStorage.setItem(KEY, JSON.stringify(seen)); } catch { /* as above */ }
}

const cardMark = (family, call) => { const c = cardOf(family, call); return c ? `<i class="card tiny ${c}" aria-hidden="true"></i>` : ""; };
function dots() {
  el.dots.innerHTML = round.map((_, i) => `<i class="${i < given.length ? (given[i].right ? "yes" : "no") : i === at ? "now" : ""}"></i>`).join("");
}

function ask() {
  const s = round[at];
  scene = null;
  el.end.hidden = true; el.play.hidden = false;
  el.count.textContent = `Situation ${at + 1} of ${round.length}`;
  el.q.textContent = s.q;
  el.q.insertAdjacentHTML("beforeend", /\?\s*$/.test(s.q) ? "" : ` <span class="gask">${ASKS[s.family]}</span>`);
  el.calls.innerHTML = optionsFor(s).map((call, i) =>
    `<button type="button" class="gcall" data-call="${escapeHtml(call)}"><kbd>${i + 1}</kbd>${cardMark(s.family, call)}<span>${escapeHtml(wording(s, call))}</span></button>`).join("");
  el.result.innerHTML = "";
  el.fig.classList.add("waiting"); el.fig.classList.remove("plain");
  playScene(el.fig, null);
  el.fig.querySelector(".tag.illus").textContent = "You make the call";
  dots();
}

function answer(call) {
  const s = round[at];
  if (given.length > at) return;
  const right = call === s.call;
  given.push({ call, right });
  remember(s.n);
  for (const b of el.calls.children) {
    b.disabled = true;
    if (b.dataset.call === s.call) { b.classList.add("right"); b.insertAdjacentHTML("beforeend", '<em>✓<span class="sr"> The right call</span></em>'); }
    else if (b.dataset.call === call) { b.classList.add("wrong"); b.insertAdjacentHTML("beforeend", '<em>✗<span class="sr"> Your call</span></em>'); }
  }
  const last = at === round.length - 1;
  el.result.innerHTML = `<p class="gsay"><b>${right ? "Right call." : `Not this time: ${escapeHtml(wording(s, s.call))}.`}</b>${s.why ? ` ${escapeHtml(s.why)}` : ""}</p>
    <blockquote>${escapeHtml(s.quote).replace(/\n/g, "<br>")}</blockquote>
    <p class="gsrc"><a class="mono" href="/laws/${s.law}/">Law ${s.law} · p. ${s.page}</a>
    <button type="button" class="btn solid" id="g-next">${last ? "See your score" : "Next situation"} →</button></p>`;
  scene = s.fact ? factScene(s.fact) : sceneFor({ family: s.family, call: s.call });
  el.fig.classList.remove("waiting");
  playScene(el.fig, scene);
  el.fig.querySelector(".tag.illus").textContent = "Illustration";
  el.fig.querySelector(".tag.call").textContent = s.fact || s.call;
  dots();
  $("#g-next").addEventListener("click", next);
  $("#g-next").focus({ preventScroll: true });
}
function top() { el.game.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); }
function next() {
  at += 1;
  if (at < round.length) { ask(); el.q.focus({ preventScroll: true }); if (el.game.getBoundingClientRect().top < 0) top(); }
  else finish();
}

const WORDS = ["Straight to the video room.", "A tough day with the whistle.", "Some big calls missed.", "A solid game.", "Nearly perfect.", "Faultless. Top referee."];
function finish() {
  const right = given.filter((g) => g.right).length;
  window.track?.(`referee score ${right}`);
  const link = `${location.origin}/referee/?play=${round.map((s) => s.n).join("-")}`;
  el.play.hidden = true; el.end.hidden = false;
  el.end.innerHTML = `<p class="mono">Full time</p>
    <h2 class="gscore" tabindex="-1"><b>${right}</b> out of ${round.length}</h2><p class="lede">${WORDS[Math.round(right / round.length * 5)]}</p>
    <ol class="glist">${round.map((s, i) => `<li><span class="${given[i].right ? "yes" : "no"}">${given[i].right ? "✓" : "✗"}</span>
      <div><p>${escapeHtml(s.q)}</p><p class="mono">${escapeHtml(wording(s, s.call))}${given[i].right ? "" : ` · you said ${escapeHtml(wording(s, given[i].call))}`} · <a href="/laws/${s.law}/">Law ${s.law}</a></p></div></li>`).join("")}</ol>
    <p class="acts"><button type="button" class="btn solid" id="g-again">Play five more →</button>
      <button type="button" class="btn" id="g-challenge">Challenge a friend</button>
      <button type="button" class="btn" id="g-picture">Share your score</button></p>`;
  $("#g-again").addEventListener("click", () => { start(); top(); });
  const flash = (b, text, back) => { b.textContent = text; setTimeout(() => { b.textContent = back; }, 2400); };
  const phone = matchMedia("(pointer: coarse)").matches;
  $("#g-challenge").addEventListener("click", async (e) => {
    const b = e.currentTarget, text = `I got ${right} out of ${round.length} as the referee. Same situations, your turn:`;
    try {
      if (phone && navigator.share) await navigator.share({ text, url: link });
      else { await navigator.clipboard.writeText(`${text} ${link}`); flash(b, "Link copied", "Challenge a friend"); }
      window.track?.("referee challenge");
    } catch (err) { if (err?.name !== "AbortError") flash(b, "Could not copy", "Challenge a friend"); }
  });
  $("#g-picture").addEventListener("click", async (e) => {
    const b = e.currentTarget;
    try {
      const file = new File([await scorePicture(given.map((g) => g.right))], "my-score.png", { type: "image/png" });
      if (phone && navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] });
      else {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(file); a.download = file.name; a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 10000);
        flash(b, "Picture saved", "Share your score");
      }
      window.track?.("referee score shared");
    } catch (err) { if (err?.name !== "AbortError") flash(b, "Could not make it", "Share your score"); }
  });
  el.end.querySelector(".gscore").focus({ preventScroll: true });
  top();
}

function start(numbers) {
  const asked = numbers ? [...new Set(numbers)].map((n) => all.find((s) => s.n === n)).filter(Boolean).slice(0, ROUND) : [];
  shared = asked.length > 0;
  if (shared) round = asked;
  else {
    const dealt = deal(all, seen, ROUND);
    round = dealt.round;
    if (dealt.fresh) { seen = dealt.seen; try { localStorage.setItem(KEY, JSON.stringify(seen)); } catch { /* as above */ } }
  }
  at = 0; given = [];
  el.kicker.textContent = shared ? "A friend's challenge · the same situations" : "Five situations a round";
  if (location.search) history.replaceState(null, "", "/referee/");
  ask();
}

el.calls.addEventListener("click", (e) => { const b = e.target.closest(".gcall"); if (b && !b.disabled) answer(b.dataset.call); });
document.addEventListener("keydown", (e) => {   // 1 to 4 make the call
  if (e.ctrlKey || e.metaKey || e.altKey || el.play.hidden) return;
  const b = el.calls.children[Number(e.key) - 1];
  if (b && !b.disabled) answer(b.dataset.call);
});
el.fig.addEventListener("click", () => scene && playScene(el.fig, scene));

el.fig.querySelector("g.lines").innerHTML = LINES;
try {
  const res = await fetch("/assets/situations.json");
  if (!res.ok) throw new Error(String(res.status));
  all = await res.json();
  el.game.hidden = false;
  start(new URLSearchParams(location.search).get("play")?.split("-").map(Number));
} catch {
  el.kicker.textContent = "The game could not load. Check your connection and reload the page.";
}
