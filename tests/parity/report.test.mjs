// What the private analytics is told about a question, and that it can never disturb the answer.
import { test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
register("./bundler_hooks.mjs", import.meta.url);
const { onRequestPost, publicRecord } = await import("../../functions/api/ask.js");
const { corpus } = await import("../../functions/_lib/engine.js");

const vector = Array.from(corpus.vectors.subarray(0, 384));
const reply = (content, tokens) => Response.json({ choices: [{ message: { content }, finish_reason: "stop" }], usage: { total_tokens: tokens } });
const piece = (text, finish = null, usage) => `data: ${JSON.stringify({ choices: [{ delta: { content: text }, finish_reason: finish }], usage })}\n\n`;
const stream = (text) => new Response(piece(text) + piece("", "stop", { total_tokens: 300 }) + "data: [DONE]\n\n");
const scores = JSON.stringify({ scores: Object.fromEntries(Array.from({ length: 16 }, (_, i) => [i + 1, i ? 0 : 3])) });
const QUESTION = "The goalkeeper comes off the line early and saves the penalty. What happens?";

let sent, analytics, answerWith, visitor = 0;
globalThis.fetch = async (url, init) => {
  if (String(url).includes("siteverify")) return Response.json({ success: true });
  if (String(url).includes("site-analytics")) { sent.push({ url: String(url), headers: init.headers, body: JSON.parse(init.body) }); return analytics(); }
  const body = JSON.parse(init.body);
  if (body.stream) return answerWith();
  return body.model.startsWith("qwen/") ? reply('{"family":"none"}', 200) : reply(scores, 100);
};

async function ask({ token = "secret", saved = null, answer = () => stream("The kick is retaken [1]."), then = async () => new Response(null, { status: 204 }) } = {}) {
  sent = []; analytics = then; answerWith = answer;
  const waiting = [], puts = [];
  const env = { GROQ_API_KEY: "x", TURNSTILE_SECRET: "x", ANALYTICS_TOKEN: token, AI: { run: async () => ({ data: [vector] }) },
    ANSWERS: { get: async (k) => (k.startsWith("day:") ? null : saved), put: async (k, v) => { if (!k.startsWith("day:")) puts.push(JSON.parse(v)); } } };
  const request = new Request("https://x/api/ask", { method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": `10.1.0.${++visitor}`, "user-agent": "Someone's phone" },
    body: JSON.stringify({ question: QUESTION, token: "t" }) });
  const text = await (await onRequestPost({ request, env, waitUntil: (p) => waiting.push(p) })).text();
  for (let n = 0; n < waiting.length; n++) await waiting[n];   // reports are added while the work runs
  return { text, puts };
}

test("an answered question: result, wait and each model's time and tokens", async () => {
  const { text } = await ask();
  assert.match(text, /event: done/);
  assert.equal(sent.length, 1);
  const { body, headers } = sent[0];
  assert.equal(headers.Authorization, "Bearer secret");
  assert.deepEqual([body.app, body.kind, body.name, body.ok, body.text, body.n], ["laws", "ask", "answered", true, QUESTION, 600]);
  assert.deepEqual(Object.fromEntries(Object.entries(body.data.models).map(([k, m]) => [k, m.tokens])),
    { "Grade · gpt-oss-20b": 100, "Answer · gpt-oss-120b": 300, "Call · qwen3.8-27b": 200 });
  assert.ok(Object.values(body.data.models).every((m) => Number.isFinite(m.ms)) && Number.isFinite(body.ms));
  assert.equal(body.data.topic, "No call needed");
});

test("nothing about the visitor is sent", async () => {
  await ask();
  assert.ok(!/10\.1\.0\.|phone/i.test(JSON.stringify(sent)));
});

test("a refusal, a saved answer and a reached limit each say so", async () => {
  await ask({ answer: () => stream("The provided documents do not contain this.") });
  assert.deepEqual([sent[0].body.name, sent[0].body.ok], ["refused", true]);
  await ask({ saved: { question: QUESTION, answer: "Retaken.", sources: [], refused: false } });
  assert.deepEqual([sent.length, sent[0].body.name, sent[0].body.n, sent[0].body.data], [1, "saved", 0, undefined]);
  const { text } = await ask({ answer: () => new Response("{}", { status: 429, headers: { "retry-after": "840" } }) });
  assert.match(text, /event: error/);
  assert.deepEqual([sent[0].body.name, sent[0].body.ok], ["busy", false]);
});

test("ten new questions a day each: the eleventh is told so, others and saved answers go on", async () => {
  const kv = new Map(), waiting = [];
  sent = []; analytics = async () => new Response(null, { status: 204 }); answerWith = () => stream("The kick is retaken [1].");
  const env = { GROQ_API_KEY: "x", TURNSTILE_SECRET: "x", ANALYTICS_TOKEN: "secret", AI: { run: async () => ({ data: [vector] }) },
    ANSWERS: { get: async (k, type) => (type === "json" ? (kv.get("saved") ?? null) : kv.get(k) ?? null), put: async (k, v, o) => { if (k.startsWith("day:")) { assert.equal(o.expirationTtl, 86400); kv.set(k, v); } } } };
  const go = async (ip) => { const res = await onRequestPost({ env, waitUntil: (p) => waiting.push(p), request: new Request("https://x/api/ask", { method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": ip }, body: JSON.stringify({ question: QUESTION, token: "t" }) }) }); await res.text(); for (let n = 0; n < waiting.length; n++) await waiting[n]; return res.status; };
  const realNow = Date.now; let clock = realNow();
  Date.now = () => clock;   // eleven minutes apart, so only the daily limit counts
  try {
    const good = answerWith; answerWith = () => new Response("{}", { status: 429, headers: { "retry-after": "840" } });
    for (let n = 0; n < 3; n++) { clock += 11 * 60_000; await go("2a02:587:1:2::5"); }   // three that fail do not count
    answerWith = good;
    const out = [];
    for (let n = 1; n <= 11; n++) { clock += 11 * 60_000; out.push(await go(`2a02:587:1:2:${n}::1`)); }   // one home, changing IPv6 addresses
    assert.deepEqual(out, [...Array(10).fill(200), 429]);
    assert.equal(await go("10.9.9.9"), 200);
    for (const p of waiting) await p;
    assert.equal(sent.filter((s) => s.body.name === "daily" && s.body.ok).length, 1);
    assert.ok(![...kv.keys()].some((k) => k.includes("2a02") || k.includes("10.9")), "no address in the store");
    kv.set("saved", { question: QUESTION, answer: "Retaken.", sources: [], refused: false });
    assert.equal(await go("2a02:587:1:2:99::1"), 200);
    kv.delete("saved");
    env.ANSWERS.get = async (k, type) => { if (type === "json") return null; throw new Error("store down"); };
    const quiet = console.error; console.error = () => {};
    assert.equal(await go("2a02:587:1:2:98::1"), 200, "a failing store never blocks a visitor");
    console.error = quiet;
  } finally { Date.now = realNow; }
});

test("without the key nothing is sent", async () => {
  const { text } = await ask({ token: "" });
  assert.match(text, /event: done/);
  assert.equal(sent.length, 0);
});

test("analytics down, refusing or slow: the answer is the same", async () => {
  const error = console.error; console.error = () => {};
  for (const then of [async () => { throw new TypeError("network"); }, async () => new Response("no", { status: 500 })]) {
    const { text, puts } = await ask({ then });
    assert.match(text, /event: done/); assert.doesNotMatch(text, /event: error/); assert.equal(puts.length, 1);
  }
  console.error = error;
});

test("model times stay private: the page never receives them", async () => {
  const { text, puts } = await ask();
  assert.doesNotMatch(text, /gpt-oss|qwen/);
  assert.equal(publicRecord(puts[0]).models, undefined);
});
