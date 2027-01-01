// Failures must be said, never hidden: the whole ask endpoint with stand-ins for Groq, the bot check,
// the embedding model and the store, each made to fail in turn.
import { test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
register("./bundler_hooks.mjs", import.meta.url);
const { onRequestPost } = await import("../../functions/api/ask.js");
const { corpus } = await import("../../functions/_lib/engine.js");
const { REFUSAL } = await import("../../functions/_lib/rag.js");

const vector = Array.from(corpus.vectors.subarray(0, 384));
const reply = (content) => Response.json({ choices: [{ message: { content }, finish_reason: "stop" }], usage: { total_tokens: 1 } });
const busy = (wait) => new Response("{}", { status: 429, headers: wait ? { "retry-after": String(wait) } : {} });
const piece = (text, finish = null) => `data: ${JSON.stringify({ choices: [{ delta: { content: text }, finish_reason: finish }] })}\n\n`;
const stream = (pieces, { hang = false } = {}) => new Response(new ReadableStream({
  start(c) { for (const p of pieces) c.enqueue(new TextEncoder().encode(p)); if (!hang) c.close(); } }));
const whole = () => stream([piece("The kick is retaken [1]."), piece("", "stop"), "data: [DONE]\n\n"]);

// Groq's three jobs are told apart by the request: the streamed one answers, Qwen names the call.
const groq = { grade: null, answer: null, call: null };
const good = { grade: () => reply(JSON.stringify({ scores: Object.fromEntries(Array.from({ length: 16 }, (_, i) => [i + 1, i ? 0 : 3])) })), answer: whole, call: () => reply('{"family":"none"}') };
globalThis.fetch = async (url, init) => {
  if (String(url).includes("siteverify")) return Response.json({ success: true });
  const body = JSON.parse(init.body), job = body.stream ? "answer" : body.model.startsWith("qwen/") ? "call" : "grade";
  return (groq[job] || good[job])(body);
};

let visitor = 0;
async function ask({ put = async () => {}, near = true, ...models } = {}) {
  Object.assign(groq, { grade: null, answer: null, call: null }, models);
  const puts = [], log = [];
  const env = { GROQ_API_KEY: "x", TURNSTILE_SECRET: "x", AI: { run: async () => ({ data: [near ? vector : vector.map((x) => -x)] }) },
    ANSWERS: { get: async () => null, put: async (...a) => { if (a[0].startsWith("day:")) return; log.push("put"); await put(...a); puts.push(a); } } };
  const request = new Request("https://x/api/ask", { method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": `10.0.0.${++visitor}` },
    body: JSON.stringify({ question: "The goalkeeper comes off the line early and saves the penalty. What happens?", token: "t" }) });
  const res = await onRequestPost({ request, env, waitUntil() {} });
  const events = (await res.text()).split("\n\n").filter(Boolean).map((b) => {
    const [e, d] = b.split("\n"); return [e.slice(7), JSON.parse(d.slice(6))]; });
  const of = (name) => events.find(([e]) => e === name)?.[1];
  return { done: of("done"), error: of("error"), puts };
}

test("all well: saved, no note", async () => {
  const { done, puts } = await ask();
  assert.equal(done.saved, true); assert.equal(done.note, null); assert.equal(puts.length, 1);
});

test("the answer says it is saved only after the save finished", async () => {
  let stored = false;
  const slow = async () => { await new Promise((r) => setTimeout(r, 150)); stored = true; };
  const { done } = await ask({ put: slow });
  assert.equal(done.saved, true); assert.equal(stored, true);
});

test("a failed save offers no share link", async () => {
  const { done } = await ask({ put: async () => { throw new Error("KV limit"); } });
  assert.equal(done.saved, false); assert.ok(done.answer);
});

test("an answer cut off in the middle is an error and is never stored", async () => {
  const { done, error, puts } = await ask({ answer: () => stream([piece("The kick is")]) });
  assert.equal(done, undefined); assert.match(error.message, /cut off/); assert.equal(puts.length, 0);
});

test("an answer at its length limit says so and is not stored", async () => {
  const { done, puts } = await ask({ answer: () => stream([piece("The kick is retaken"), piece("", "length")]) });
  assert.match(done.note, /length limit/); assert.equal(done.saved, false); assert.equal(puts.length, 0);
});

test("the day's limit gives the real waiting time", async () => {
  const { error } = await ask({ answer: () => busy(840) });
  assert.match(error.message, /about 14 minutes/);
});

test("ranking unavailable: the answer says so and is not stored", async () => {
  const { done, puts } = await ask({ grade: () => busy() });
  assert.match(done.note, /ranking step/); assert.equal(puts.length, 0);
});

test("no passage is close: refused when the grader agrees, left to the answer model when it is busy", async () => {
  let asked = 0;
  const answer = () => { asked++; return whole(); };
  const none = () => reply(JSON.stringify({ scores: Object.fromEntries(Array.from({ length: 20 }, (_, i) => [i + 1, 0])) }));
  const turned = await ask({ near: false, grade: none, answer });
  assert.equal(turned.done.refused, true); assert.equal(asked, 0); assert.equal(turned.done.note, null);
  const { done, puts } = await ask({ near: false, grade: () => busy(), answer });
  assert.equal(done.refused, false); assert.equal(asked, 1); assert.match(done.note, /check this answer/); assert.equal(puts.length, 0);
});

test("a refusal without the ranking says that the rule may have been missed", async () => {
  const { done, puts } = await ask({ grade: () => busy(), answer: () => stream([piece(REFUSAL), piece("", "stop"), "data: [DONE]\n\n"]) });
  assert.equal(done.refused, true); assert.match(done.note, /may have been missed/); assert.equal(puts.length, 0);
});

test("the call unavailable: the answer says so and is not stored", async () => {
  const { done, puts } = await ask({ call: () => busy() });
  assert.match(done.note, /call is unavailable/); assert.equal(done.call, null); assert.equal(puts.length, 0);
});

test("a model that goes silent ends in an error, not an endless wait", { timeout: 60_000 }, async () => {
  const { error, puts } = await ask({ answer: () => stream([piece("The kick")], { hang: true }) });
  assert.ok(error); assert.equal(puts.length, 0);
});
