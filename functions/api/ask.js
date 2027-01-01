// POST /api/ask {question, token}: the answer, streamed as server-sent events.
//
//   event: answer   {id, cached}              the share id; cached answers replay at once
//   event: step     {name}                    search, grade, write, call
//   event: sources  [...]                     the passages the answer is written from
//   event: delta    {text}                    a piece of the answer
//   event: call     {family, ...} or null     the referee's call, proven against a source
//   event: done     {id, answer, refused, ...} the finished record
//   event: error    {code, message}           bad-question, bot-check, slow-down, busy, search, answer
//
// Bindings: AI (Workers AI), ANSWERS (KV: finished answers by id, for the cache and share
// links). Secrets: GROQ_API_KEY, TURNSTILE_SECRET, ANALYTICS_TOKEN (optional: private analytics).
import { AskError, INDEX_VERSION, PROMPT_VERSION, run } from "../_lib/engine.js";
import { report } from "../_lib/report.js";

const MAX_CHARS = 400;
const KEEP_DAYS = 180;
const LIMIT = { questions: 6, minutes: 10 };   // new (uncached) questions per visitor
const PER_DAY = 10;                            // and per day, so one person cannot use up everyone's free limit

// Per-isolate memory: a light brake on one visitor, on top of the bot check.
const recent = new Map();
function allowed(ip, now = Date.now()) {
  const since = now - LIMIT.minutes * 60_000;
  const times = (recent.get(ip) || []).filter((t) => t > since);
  if (times.length >= LIMIT.questions) { recent.set(ip, times); return false; }
  times.push(now);
  recent.set(ip, times);
  if (recent.size > 5000) recent.delete(recent.keys().next().value);
  return true;
}

// New questions one address had answered today (UTC), counted in the store for a day under a code made from the
// address: the address itself is not kept. A home's IPv6 addresses count as one. If the store fails, the
// question goes through: a visitor is never blocked by our own fault.
async function dayCount(env, ip) {
  if (!env.ANSWERS || ip === "local") return null;
  const who = ip.includes(":") ? ip.split(":").slice(0, 4).join(":") : ip, day = new Date().toISOString().slice(0, 10);
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${env.TURNSTILE_SECRET}|${day}|${who}`)));
  const key = `day:${day}:${Array.from(hash.slice(0, 10), (b) => b.toString(16).padStart(2, "0")).join("")}`;
  try {
    const asked = Number(await env.ANSWERS.get(key)) || 0;
    return { full: asked >= PER_DAY,
      add: () => env.ANSWERS.put(key, String(asked + 1), { expirationTtl: 86400 }).catch((e) => console.error("day count not kept", e?.message || e)) };
  } catch (e) { console.error("day count not read", e?.message || e); }
  return null;
}

// The same question in different spacing, case or end punctuation is the same question.
export function normalise(question) {
  return question.normalize("NFKC").replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"')
    .toLowerCase().replace(/\s+/g, " ").trim().replace(/[\s?!.]+$/, "");
}

export async function answerId(question) {
  const bytes = new TextEncoder().encode(`${INDEX_VERSION}.${PROMPT_VERSION}\n${normalise(question)}`);
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  const alphabet = "abcdefghijkmnpqrstuvwxyz23456789";   // no 0/o, 1/l
  return Array.from(hash.slice(0, 10), (b) => alphabet[b % 32]).join("");
}

async function verifyTurnstile(env, token, ip) {
  if (!env.TURNSTILE_SECRET) return false;
  if (!token || typeof token !== "string" || token.length > 2048) return false;
  const form = new FormData();
  form.append("secret", env.TURNSTILE_SECRET);
  form.append("response", token);
  if (ip) form.append("remoteip", ip);
  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: form });
    return Boolean((await res.json()).success);
  } catch {
    return false;
  }
}

function sse() {
  const { readable, writable } = new TransformStream();
  const writer = writable.getWriter();
  const encoder = new TextEncoder();
  let open = true;
  const emit = (event, data) => {
    if (!open) return;
    writer.write(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)).catch(() => { open = false; });
  };
  const close = () => { if (open) { open = false; writer.close().catch(() => {}); } };
  const response = new Response(readable, {
    headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
  return { emit, close, response };
}

function replay(emit, record, id) {
  emit("answer", { id, cached: true });
  emit("sources", record.sources);
  emit("delta", { text: record.answer });
  if (record.call) emit("call", publicCall(record.call));
  emit("done", { id, cached: true, saved: true, ...publicRecord(record) });
}

// Visitors see a proven call or none; why a call was dropped stays in the logs.
function publicCall(call) {
  return call && !call.dropped ? call : null;
}

export function publicRecord(r) {
  return { question: r.question, answer: r.answer, refused: r.refused, sources: r.sources,
           fixes: r.fixes, created: r.created, finish: r.finish, call: publicCall(r.call),
           quotes: r.quotes || { spans: [], pieces: 0, found: 0 }, note: noteOf(r) };
}

// Anything that went less than fully well is said on the answer, never left unsaid.
const callFailed = (r) => Boolean(r.call?.dropped?.startsWith("call failed"));
function noteOf(r) {
  if (r.finish === "length") return "This answer reached its length limit and stops early.";
  if (!r.graded && r.refused) return "The ranking step was unavailable, so the right rule may have been missed. Try again in a few minutes.";
  if (!r.graded) return "The ranking step was unavailable, so check this answer against its sources.";
  if (callFailed(r)) return "The referee's call is unavailable right now.";
  return null;
}

const jsonError = (status, code, message) =>
  new Response(JSON.stringify({ error: { code, message } }), { status, headers: { "Content-Type": "application/json" } });

export async function onRequestPost(context) {
  const { request, env } = context;
  if (!(request.headers.get("content-type") || "").includes("application/json")) {
    return jsonError(415, "bad-question", "Send the question as JSON.");
  }
  let body;
  try { body = await request.json(); } catch { return jsonError(400, "bad-question", "That request could not be read."); }
  const question = typeof body?.question === "string" ? body.question.trim() : "";
  if (question.length < 3) return jsonError(400, "bad-question", "Ask a question about the Laws of the Game.");
  if (question.length > MAX_CHARS) return jsonError(400, "bad-question", `Keep the question under ${MAX_CHARS} characters.`);

  const started = Date.now();
  const ip = request.headers.get("cf-connecting-ip") || "local";
  const id = await answerId(question);

  // A question answered before is served from the cache: no bot check, no limit, no model.
  const cached = env.ANSWERS ? await env.ANSWERS.get(`a:${id}`, "json").catch(() => null) : null;
  if (cached) {
    const { emit, close, response } = sse();
    replay(emit, cached, id);
    close();
    context.waitUntil(report(env, { name: "saved", ms: Date.now() - started, question }));
    return response;
  }

  if (!(await verifyTurnstile(env, body.token, ip))) {
    return jsonError(403, "bot-check", "The check that you are not a bot did not pass. Reload the page and try again.");
  }
  if (!allowed(ip)) {
    return jsonError(429, "slow-down", `That is ${LIMIT.questions} new questions in ${LIMIT.minutes} minutes. Try again in a few minutes.`);
  }
  const today = await dayCount(env, ip);
  if (today?.full) {
    context.waitUntil(report(env, { name: "daily", ms: Date.now() - started, question }));
    return jsonError(429, "slow-down", `That is ${PER_DAY} new questions today, the most one person can ask in a day. Shared answers still open, and you can ask more tomorrow.`);
  }

  const { emit, close, response } = sse();
  const work = (async () => {
    emit("answer", { id, cached: false });
    try {
      const record = await run(env, question, emit);
      // Cache complete answers only: not one cut off by the length limit, one written from passages
      // the grader never sorted (it was busy), nor one whose call
      // step failed (busy or down), so a later visit gets its call. Only a saved answer has a share link.
      // "saved" is sent only once it is true, so a share link never points at nothing.
      let saved = Boolean(env.ANSWERS) && record.graded && record.finish !== "length" && !callFailed(record);
      if (saved) {
        saved = await env.ANSWERS.put(`a:${id}`, JSON.stringify(record), { expirationTtl: KEEP_DAYS * 86400 })
          .then(() => true, (e) => { console.error("answer not saved", e?.message || e); return false; });
      }
      if (today) context.waitUntil(today.add());   // a question that failed does not count
      emit("done", { id, cached: false, saved, ...publicRecord(record) });
      context.waitUntil(report(env, { name: record.refused ? "refused" : "answered", ms: Date.now() - started, question, record }));
      console.log(JSON.stringify({ id, ms: record.ms, tokens: record.tokens, refused: record.refused, graded: record.graded,
                                   call: record.call ? record.call.dropped ? `dropped: ${record.call.dropped}` : record.call.family : null }));
    } catch (e) {
      const known = e instanceof AskError;
      if (!known) console.error("ask failed", e?.stack || e);
      context.waitUntil(report(env, { name: known ? e.code : "answer", ok: false, ms: Date.now() - started, question }));
      emit("error", known ? { code: e.code, message: e.message } : { code: "answer", message: "Something went wrong. Try again in a minute." });
    } finally {
      close();
    }
  })();
  context.waitUntil(work);
  return response;
}
