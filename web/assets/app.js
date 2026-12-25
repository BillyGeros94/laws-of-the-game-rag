// The ask page: sends the question, reads the answer stream, and draws the call, the quotes and the sources.
import { escapeHtml, renderAnswer, FAMILY_LABEL, cardOf } from "./render.js";
import { claims, views } from "./highlight.js";
import { LINES, sceneFor, playScene } from "./pitch.js";
import { factFor } from "./facts.js";
import { sharePicture } from "./picture.js";
import "./chrome.js";

const $ = (s) => document.querySelector(s);
const MAX = 400;
const HOME_TITLE = "Laws of the Game · Ask the referee's rulebook";
const SILENCE_MS = 75000;   // longer than any step can take
const STEP_LABEL = { send: "Sending the question", search: "Searched the Laws", grade: "Ranked the passages", write: "Writing the answer", call: "Checking the call" };
const STEP_DONE = { write: "Wrote the answer", call: "Checked the call" };
const LAWS = ["The Field of Play", "The Ball", "The Players", "The Players' Equipment", "The Referee",
  "The Other Match Officials", "The Duration of the Match", "The Start and Restart of Play",
  "The Ball in and out of Play", "Determining the Outcome of a Match", "Offside", "Fouls and Misconduct",
  "Free Kicks", "The Penalty Kick", "The Throw-in", "The Goal Kick", "The Corner Kick"];

const form = $("#askform"), box = $("#question"), go = $("#go"), count = $("#count");
const out = { answer: $("#answer"), asked: $("#asked"), took: $("#took"), steps: $("#steps"), verdict: $("#verdict"),
  body: $("#body"), error: $("#error"), foot: $("#foot"), sure: $("#sure"), meters: $("#meters"), sources: $("#sources") };

/* ---------- the 17 Laws strip ---------- */
$("#grid17").innerHTML = LAWS.map((name, i) =>
  `<a class="law" href="/laws/${i + 1}/"><b>${i + 1}</b><span>${escapeHtml(name)}</span></a>`).join("")
  + `<a class="law how" href="/how/"><b>?</b><span>How it answers →</span></a>`;

/* ---------- the question box ---------- */
function grow() { box.style.height = "auto"; box.style.height = box.scrollHeight + "px"; }
function showCount() {
  const n = box.value.length;
  count.classList.toggle("over", n > MAX);
  count.innerHTML = n ? `${n} / ${MAX}` : "<kbd>/</kbd> to type";
}
box.addEventListener("input", () => { grow(); showCount(); });
box.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); }
  if (e.key === "Escape") box.blur();
});
document.addEventListener("keydown", (e) => {
  if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) return;
  const t = e.target;
  if (t.closest && t.closest("input, textarea, select, [contenteditable]")) return;
  e.preventDefault(); box.focus();
});
document.querySelectorAll(".chip").forEach((chip) => chip.addEventListener("click", () => {
  box.value = chip.textContent.trim(); grow(); showCount(); form.requestSubmit();
}));
$("#again").addEventListener("click", () => {
  box.value = ""; grow(); showCount();
  if (location.pathname !== "/") history.replaceState(null, "", "/");
  window.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  box.focus({ preventScroll: true });
});

/* ---------- bot check (Turnstile, invisible; cached answers do not need it, but we cannot know first) ---------- */
let tsWidget = null, tsWaiting = null;
// The Turnstile script loads async; a question asked straight away (a "question to try") waits for it.
async function turnstileLoaded(ms = 10000) {
  for (let waited = 0; !window.turnstile && waited < ms; waited += 100) await new Promise((r) => setTimeout(r, 100));
  return Boolean(window.turnstile);
}
async function botToken() {
  const sitekey = document.querySelector('meta[name="turnstile-sitekey"]')?.content;
  if (!sitekey || !(await turnstileLoaded())) return "";
  return new Promise((resolve) => {
    const timer = setTimeout(() => { tsWaiting = null; resolve(""); }, 20000);
    tsWaiting = (t) => { clearTimeout(timer); tsWaiting = null; resolve(t || ""); };
    try {
      if (tsWidget === null) {
        tsWidget = window.turnstile.render("#ts", {
          sitekey, execution: "execute", appearance: "interaction-only",
          callback: (t) => tsWaiting && tsWaiting(t),
          "error-callback": () => { tsWaiting && tsWaiting(""); return true; },
          "expired-callback": () => window.turnstile.reset(tsWidget),
        });
      } else {
        window.turnstile.reset(tsWidget);
      }
      window.turnstile.execute(tsWidget);
    } catch { tsWaiting && tsWaiting(""); }
  });
}

/* ---------- the stream ---------- */
async function* events(res) {
  const reader = res.body.getReader(), dec = new TextDecoder();
  let buf = "";
  for (;;) {
    let timer;
    const silence = new Promise((ok) => { timer = setTimeout(() => ok({ done: true }), SILENCE_MS); });
    const { value, done } = await Promise.race([reader.read(), silence]);
    clearTimeout(timer);
    if (done) { reader.cancel().catch(() => {}); break; }
    buf += dec.decode(value, { stream: true });
    let cut;
    while ((cut = buf.indexOf("\n\n")) !== -1) {
      const block = buf.slice(0, cut); buf = buf.slice(cut + 2);
      let event = "message", data = "";
      for (const line of block.split("\n")) {
        if (line.startsWith("event:")) event = line.slice(6).trim();
        else if (line.startsWith("data:")) data += line.slice(5).trim();
      }
      try { yield { event, data: data ? JSON.parse(data) : null }; } catch { /* a broken event is skipped */ }
    }
  }
}

/* ---------- drawing ---------- */
let state = null;

function lawOf(src) {
  const m = /^Law (\d+)/.exec(src?.section || "");
  return m ? Number(m[1]) : null;
}
function shortPlace(src) {
  const law = lawOf(src);
  let where = law ? `Law ${law}` : (src.section || src.title || "").split("|")[0].trim();
  if (where === srcTitle(src)) where = law ? where : "";   // don't repeat the title
  const pages = src.page_start ? (src.page_start === src.page_end ? `p. ${src.page_start}` : `pp. ${src.page_start}–${src.page_end}`) : "";
  return [where, pages].filter(Boolean).join(" · ");
}
function srcTitle(src) {
  const heading = (src.heading || "").replace(/^\d+(\.\d+)?\.?\s*/, "");   // "1. Offside position" -> "Offside position"
  return src.subheading || heading || (src.section || "").replace(/^Law \d+\s*\|\s*/, "") || src.title;
}
const match = (src) => Math.max(0, Math.min(100, Math.round((1 - (src?.distance ?? 1)) * 100)));

function setStep(name) {
  const list = out.steps;
  list.querySelectorAll("li.run").forEach((li) => {
    li.classList.remove("run");
    if (STEP_DONE[li.dataset.step]) li.textContent = STEP_DONE[li.dataset.step];
  });
  list.querySelector('[data-step="send"]')?.remove();   // only until the first real step
  if (!name) return;
  const li = document.createElement("li");
  li.dataset.step = name; li.className = "run"; li.textContent = STEP_LABEL[name] || name;
  list.append(li);
}

function drawSources(sources, quotedNums = new Set(), answer = "") {
  state.sources = sources;
  const claimList = answer ? claims(answer) : [];
  out.sources.innerHTML = sources.map((s) => {
    const quoted = quotedNums.has(s.n);
    return `<li class="sc${quoted ? " quoted" : ""}" id="src-${s.n}">
      <button type="button" aria-expanded="false" aria-controls="pass-${s.n}">
        <span class="n">${s.n}</span>
        <span><b>${escapeHtml(srcTitle(s))}</b><small>${escapeHtml(shortPlace(s))}</small><span class="bar"><i style="width:0"></i></span></span>
        <em>${match(s)}%</em>
      </button>
      <div class="passage" id="pass-${s.n}" hidden></div></li>`;
  }).join("");
  // bars grow after paint
  requestAnimationFrame(() => out.sources.querySelectorAll(".sc").forEach((li, i) => {
    li.querySelector(".bar i").style.width = `${match(sources[i])}%`;
  }));
  state.claims = claimList;
}

function passageHtml(src, full) {
  const v = views(src.context || src.text, state.claims?.get?.(src.n) || []);   // the claims citing this source
  const lines = full ? v.full : v.short;
  const p = lines.map(([line, hit]) => `<p>${hit ? `<mark>${escapeHtml(line)}</mark>` : escapeHtml(line)}</p>`);
  if (!full && v.cutTop) p.unshift("<p>…</p>");
  const more = (!full && (v.cutEnd || v.cutTop)) ? `<button type="button" class="more" data-full>Show the whole passage</button>`
    : full ? `<button type="button" class="more" data-short>Show less</button>` : "";
  return p.join("") + more;
}

function openSource(n, { scroll = false } = {}) {
  const li = document.getElementById(`src-${n}`);
  if (!li) return;
  const btn = li.querySelector("button[aria-expanded]"), pass = li.querySelector(".passage");
  if (btn.getAttribute("aria-expanded") !== "true") {
    pass.innerHTML = passageHtml(state.sources[n - 1], false);
    pass.hidden = false; btn.setAttribute("aria-expanded", "true");
  }
  if (scroll) {
    li.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    li.classList.add("hot"); setTimeout(() => li.classList.remove("hot"), 1400);
  }
}

out.sources.addEventListener("click", (e) => {
  const li = e.target.closest(".sc");
  if (!li) return;
  const n = Number(li.id.slice(4)), pass = li.querySelector(".passage");
  if (e.target.closest("[data-full]")) { pass.innerHTML = passageHtml(state.sources[n - 1], true); return; }
  if (e.target.closest("[data-short]")) { pass.innerHTML = passageHtml(state.sources[n - 1], false); return; }
  const btn = e.target.closest("button[aria-expanded]");
  if (!btn) return;
  if (btn.getAttribute("aria-expanded") === "true") { pass.hidden = true; btn.setAttribute("aria-expanded", "false"); }
  else openSource(n);
});

// citation chips and quote marks point at their source
function hot(n, on) {
  document.getElementById(`src-${n}`)?.classList.toggle("hot", on);
  out.body.querySelectorAll(`.cite[data-src="${n}"]`).forEach((a) => a.classList.toggle("hot", on));
}
for (const root of [out.body, out.verdict]) {
  root.addEventListener("click", (e) => {
    const a = e.target.closest(".cite, mark.q");
    if (!a) return;
    e.preventDefault();
    openSource(Number(a.dataset.src), { scroll: true });
  });
  root.addEventListener("mouseover", (e) => { const a = e.target.closest("[data-src]"); if (a) hot(a.dataset.src, true); });
  root.addEventListener("mouseout", (e) => { const a = e.target.closest("[data-src]"); if (a) hot(a.dataset.src, false); });
}

let frame = 0;
function drawBody(final) {
  cancelAnimationFrame(frame);
  const paint = () => {
    // while it streams, the model's own citation marks (【1†L3】) already show as [1], and half a mark not at all
    const text = final ? state.text : state.text.replace(/【(\d+)[^】]*】/g, "[$1]").replace(/【[^】]*$/, "");
    out.body.innerHTML = renderAnswer(text, final ? { spans: final.spans, sources: state.sources.length } : { sources: state.sources.length });
  };
  if (final) paint(); else frame = requestAnimationFrame(paint);
}

function cite(n) { return n ? ` <a class="cite" href="#src-${n}" data-src="${n}">${n}</a>` : ""; }
function because(c) { return c.quote ? `<p class="because">“${escapeHtml(c.quote)}”${cite(c.source)}</p>` : ""; }
function mark(family, decision) {
  const card = cardOf(family, decision);
  return card ? `<i class="card ${card}" aria-hidden="true"></i>` : `<i class="pin" aria-hidden="true"></i>`;
}

function drawVerdict(call, refused) {
  const v = out.verdict;
  if (refused) {
    v.innerHTML = `<p class="big"><i class="card r" aria-hidden="true"></i><span><span class="fam">No answer</span>Not in the Laws.</span></p>
      <p class="because">None of the passages found answers this, so it won't guess. Try describing the match situation, or browse the Laws.</p>
      <p class="because acts"><button type="button" class="btn" data-rephrase>Rephrase</button> <a class="btn" href="/laws/">Browse the 17 Laws</a></p>`;
    v.querySelector("[data-rephrase]").addEventListener("click", () => { box.focus(); box.select(); });
    v.hidden = false; return;
  }
  if (!call || call.family === "none" || !FAMILY_LABEL[call.family]) { v.hidden = true; v.innerHTML = ""; return; }
  const fam = escapeHtml(FAMILY_LABEL[call.family]);
  if (call.depends) {
    v.innerHTML = `<p class="mono">It depends · ${fam}</p><div class="split">${call.depends.map((d) =>
      `<div><p class="big">${mark(call.family, d.call)}<span>${escapeHtml(d.call)}</span></p>
        <p class="if">If ${escapeHtml(d.condition.replace(/^if\s+/i, ""))}</p>${because(d)}</div>`).join("")}</div>`;
  } else {
    v.innerHTML = `<p class="big">${mark(call.family, call.call)}<span><span class="fam">The call · ${fam}</span>${escapeHtml(call.call)}</span></p>${because(call)}`;
  }
  v.hidden = false;
}

// The call, drawn on the answer's own pitch. Shown only for a call that passed its checks and has a scene.
const sceneFig = $("#scene");
sceneFig.querySelector("g.lines").innerHTML = LINES;
let lastScene = null;
// The call and its drawing sit above the answer's text but come last: their places are kept while the
// answer is written, so the text does not jump down when they arrive.
function holdPlaces() {
  out.verdict.innerHTML = `<p class="big hold"><i class="pin" aria-hidden="true"></i><span><span class="fam">The call</span>On its way…</span></p>
    <p class="because">It appears here when the answer is written and its quote is found in the Laws.</p>`;
  out.verdict.hidden = false;
  sceneFig.classList.add("waiting");
  sceneFig.querySelector("g.play").innerHTML = ""; sceneFig.querySelector(".labels").innerHTML = "";
  sceneFig.querySelector(".tag.illus").textContent = "The call is drawn here";
  sceneFig.hidden = false;
}
// One drawing per answer: what the Laws say about this very question if there is one (facts.js), otherwise the call.
function drawPitch(call, fact = null) {
  sceneFig.classList.remove("waiting");
  // the handball drawing shows an arm: for a ball on the shoulder no drawing is better than the wrong one
  const shoulder = call?.family === "handball" && /shoulder/i.test(out.asked.textContent);
  const scene = fact ? fact.scene : shoulder ? null : sceneFor(call);
  lastScene = scene;
  sceneFig.hidden = !playScene(sceneFig, scene);
  if (!scene) return;
  const decision = fact ? fact.name : call.call || "It depends";
  const card = !fact && call.call ? cardOf(call.family, call.call) : null;
  sceneFig.querySelector(".tag.illus").textContent = scene.law ? `Illustration · Law ${scene.law}` : "Illustration";
  sceneFig.querySelector(".tag.call").innerHTML =
    `${card ? `<i class="card tiny ${card}" aria-hidden="true"></i>` : ""}${escapeHtml(decision)}`;
}
sceneFig.addEventListener("click", () => lastScene && playScene(sceneFig, lastScene));   // every scene replays on tap

function drawMeters(done) {
  const q = done.quotes || { pieces: 0, found: 0 };
  $("#m-quotes").textContent = q.pieces ? `${q.found}/${q.pieces}` : "–";
  $("#m-match").textContent = state.sources.length ? `${match(state.sources[0])}%` : "–";
  const src = done.call?.source ? state.sources[done.call.source - 1] : state.sources[0];
  $("#m-law").textContent = lawOf(src) ?? "–";
  out.meters.hidden = false;
  out.sure.textContent = q.pieces
    ? `${q.found} of ${q.pieces} quote${q.pieces === 1 ? "" : "s"} found word for word in the sources`
    : "No direct quotes in this answer";
}
const noteEl = document.createElement("p");
noteEl.className = "because heads-up"; noteEl.hidden = true;
out.body.after(noteEl);

function reset(question) {
  state = { text: "", sources: [], call: undefined, t0: performance.now(), claims: [] };
  out.answer.hidden = false; out.answer.setAttribute("aria-busy", "true");
  out.asked.textContent = question; out.took.textContent = "";
  out.steps.innerHTML = ""; out.verdict.hidden = true; out.verdict.innerHTML = "";
  out.body.innerHTML = ""; out.body.classList.add("streaming"); out.body.hidden = false;
  out.error.hidden = true; out.foot.hidden = true; out.meters.hidden = true; out.sources.innerHTML = "";
  noteEl.hidden = true;
  document.title = HOME_TITLE;
  drawPitch(null);
}

function fail(message) {
  setStep(null);
  drawVerdict(null); drawPitch(null);
  out.body.classList.remove("streaming");
  out.error.innerHTML = `<span>${escapeHtml(message)}</span>`;
  if (box.value.trim().length >= 3) {   // the question is still in the box: one tap sends it again
    const again = document.createElement("button");
    again.type = "button"; again.className = "btn"; again.textContent = "Try again";
    again.addEventListener("click", () => form.requestSubmit());
    out.error.append(again);
  }
  out.error.hidden = false;
  out.answer.setAttribute("aria-busy", "false");
}

function finish(done) {
  setStep(null);
  out.body.classList.remove("streaming");
  state.text = done.answer;
  if (done.sources) drawSources(done.sources, new Set((done.quotes?.spans || []).map((s) => s.source)), done.answer);
  else state.claims = claims(done.answer);
  $("#side-h").textContent = done.refused ? "Closest passages read" : "Where it comes from";
  if (done.refused) { out.body.hidden = true; out.meters.hidden = true; }
  else { drawBody({ spans: done.quotes?.spans || [] }); drawMeters(done); }
  drawVerdict(done.call, done.refused);
  drawPitch(done.refused ? null : done.call, done.refused ? null : factFor(state.sources, state.claims.keys(), out.asked.textContent, done.call));
  const drawn = !done.refused && done.call && FAMILY_LABEL[done.call.family];
  state.picture = drawn ? { question: out.asked.textContent, call: done.call, scene: lastScene, name: sceneFig.querySelector(".tag.call").textContent } : null;
  picBtn.hidden = !drawn; picBtn.textContent = "Share picture";
  noteEl.textContent = done.note || ""; noteEl.hidden = !done.note;
  out.took.textContent = done.cached ? "Saved answer" : `${((performance.now() - state.t0) / 1000).toFixed(1)} s`;
  state.id = done.saved && done.id ? done.id : null;
  shareBtn.hidden = !state.id; shareBtn.textContent = "Copy link";
  if (state.id) document.title = `${out.asked.textContent} · Laws of the Game`;
  if (state.id && location.pathname !== `/a/${state.id}`) history.replaceState(null, "", `/a/${state.id}`);
  if (!state.id && location.pathname !== "/") history.replaceState(null, "", "/");
  out.foot.hidden = false;
  out.answer.setAttribute("aria-busy", "false");
}

/* ---------- the answer as a picture ---------- */
const picBtn = $("#picture");
picBtn.addEventListener("click", async () => {
  const mine = state;
  if (!mine?.picture) return;
  const say = (text) => { picBtn.textContent = text; setTimeout(() => { picBtn.textContent = "Share picture"; }, 2400); };
  picBtn.disabled = true;
  try {
    const blob = await sharePicture(mine.picture), file = new File([blob], "the-call.png", { type: "image/png" });
    if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {   // a phone: straight to its share sheet
      await navigator.share({ files: [file] });
      say("Shared");
    } else {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      say("Picture saved");
    }
    window.track?.("picture shared");
  } catch (e) { if (e?.name !== "AbortError") say("Could not make it"); }
  finally { picBtn.disabled = false; }
});

/* ---------- share links ---------- */
const shareBtn = $("#share");
shareBtn.addEventListener("click", async () => {
  if (!state?.id) return;
  const url = `${location.origin}/a/${state.id}`;
  try { await navigator.clipboard.writeText(url); shareBtn.textContent = "Link copied"; window.track?.("share link copied"); }
  catch { shareBtn.textContent = "Copy the address bar"; }
  setTimeout(() => { shareBtn.textContent = "Copy link"; }, 2400);
});

// /a/<id> reopens a saved answer without asking the model again.
async function openSaved(id) {
  reset("");
  out.asked.textContent = "Opening a saved answer…";
  const mine = state;   // a question asked meanwhile takes over
  try {
    const res = await fetch(`/api/answer?id=${encodeURIComponent(id)}`);
    const body = await res.json().catch(() => null);
    if (state !== mine) return;
    if (!res.ok || !body?.answer) {
      out.asked.textContent = "Saved answer";
      fail(body?.error?.message || "Could not open this answer. Ask the question again.");
      out.foot.hidden = false; shareBtn.hidden = true;
      history.replaceState(null, "", "/");
      return;
    }
    out.asked.textContent = body.question;
    finish({ ...body, id, cached: true, saved: true });
  } catch {
    if (state !== mine) return;
    out.asked.textContent = "Saved answer";
    fail("Could not reach the server. Check your connection and reload the page.");
  }
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const question = box.value.trim();
  if (go.disabled) return;
  if (question.length < 3) { count.textContent = "Write a question first"; box.focus(); return; }
  if (question.length > MAX) return;
  go.disabled = true;
  if (matchMedia("(pointer: coarse)").matches) box.blur();   // the phone keyboard would cover the answer
  if (location.pathname !== "/") history.replaceState(null, "", "/");   // the last answer's address is not this one's
  reset(question);
  setStep("send");
  holdPlaces();
  out.answer.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  try {
    const token = await botToken();
    const wait = new AbortController(), timer = setTimeout(() => wait.abort(), 30000);   // the server answers at once or not at all
    const res = await fetch("/api/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question, token }), signal: wait.signal })
      .finally(() => clearTimeout(timer));
    if (!res.ok || !(res.headers.get("content-type") || "").includes("text/event-stream")) {
      const body = await res.json().catch(() => null);
      fail(body?.error?.message || "Something went wrong. Try again in a minute.");
      return;
    }
    let finished = false;
    for await (const { event, data } of events(res)) {
      if (event === "step") setStep(data.name);
      else if (event === "sources") drawSources(data);
      else if (event === "delta") { state.text += data.text; drawBody(null); }
      else if (event === "call") state.call = data;
      else if (event === "done") { finished = true; finish(data); }
      else if (event === "error") { finished = true; fail(data.message); }
    }
    if (!finished) fail("The answer was cut off. Try again.");
  } catch {
    fail("Could not reach the server. Check your connection and try again.");
  } finally {
    go.disabled = false;
  }
});

grow(); showCount();
{
  const saved = /^\/a\/([a-km-np-z2-9]{10})\/?$/.exec(location.pathname);
  const asked = new URLSearchParams(location.search).get("q");
  if (saved) openSaved(saved[1]);
  else if (asked) {   // a "question to try" from a Laws page
    history.replaceState(null, "", "/");
    box.value = asked.slice(0, MAX); grow(); showCount();
    form.requestSubmit();
  }
}
