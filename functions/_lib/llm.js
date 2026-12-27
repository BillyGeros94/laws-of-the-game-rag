// Groq's OpenAI-compatible chat API: one call for grading, a streamed call for the answer.
import { MODELS, MAX_ANSWER_TOKENS, gradeMessages, parseScores } from "./rag.js";

const GROQ = "https://api.groq.com/openai/v1/chat/completions";

export class LLMError extends Error {
  constructor(kind, status, detail = "", wait = 0) {
    super(`${kind} (${status}) ${detail}`.trim());
    this.wait = wait;     // seconds until a rate limit clears, when Groq says
    this.kind = kind;     // "busy" (rate limit), "rejected" (400), "failed"
    this.status = status;
  }
}

// A per-minute limit clears in seconds: Groq says when, and a short wait beats a worse answer. A long
// one (the day's limit) is reported at once. MAX_WAIT_S is raised by the evaluation only.
const WAIT_S = 12;
const TRIES = 3;
// A request that hangs must fail, not leave the visitor waiting: the whole reply, the longest stream,
// and the longest silence inside a stream.
const REPLY_MS = 30_000, STREAM_MS = 90_000, SILENCE_MS = 25_000;

async function post(env, body, fetcher = fetch) {
  if (!env.GROQ_API_KEY) throw new LLMError("failed", 0, "GROQ_API_KEY is not set");
  let res, wait;
  for (let k = 1; ; k++) {
    res = await fetcher(env.GROQ_URL || GROQ, {
      method: "POST",
      headers: { "Authorization": `Bearer ${env.GROQ_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(body.stream ? STREAM_MS : REPLY_MS),
    });
    wait = res.status === 429 ? Number(res.headers.get("retry-after")) : 0;
    if (!(wait > 0) || wait > Number(env.MAX_WAIT_S || WAIT_S) || k === TRIES) break;
    await res.body?.cancel();
    await new Promise((done) => setTimeout(done, wait * 1000 + 250));
  }
  if (!res.ok) {
    const detail = (await res.text().catch(() => "")).slice(0, 200);
    throw new LLMError(res.status === 429 ? "busy" : res.status === 400 ? "rejected" : "failed", res.status, detail, wait || 0);
  }
  return res;
}

// Grades for the passages ([location, text] pairs), or null when grading fails: the caller
// then falls back to the search order, as src/grade.py does.
export async function grade(env, question, passages, effort = "low") {
  const request = {
    model: MODELS.GRADE, temperature: 0, max_completion_tokens: 2000, reasoning_effort: effort,
    messages: gradeMessages(question, passages),
  };
  let usage = 0;
  for (const jsonMode of [true, false]) {   // the provider rejects replies failing its JSON check
    try {
      const res = await post(env, jsonMode ? { ...request, response_format: { type: "json_object" } } : request);
      const data = await res.json();
      usage += data.usage?.total_tokens || 0;
      const scores = parseScores(data.choices?.[0]?.message?.content, passages.length);
      if (scores) return { scores, tokens: usage };
    } catch (e) {
      if (e instanceof LLMError && e.kind === "rejected") continue;
      return { scores: null, tokens: usage, error: e.kind || "failed" };
    }
  }
  return { scores: null, tokens: usage, error: "unusable" };
}

// Groq's free tier refuses a request for the calls model that may write more than 1,000 tokens (since
// 27 December 2026). Its thinking alone could use them all, so it is off: the answer is already written.
const DECIDE_TOKENS = 900;

// The call for a finished answer: the model's raw reply (checked by checkCall), or null when the
// call fails. A failed call never fails the answer: it only means no stamp or drawing.
export async function decide(env, messages, model) {
  const request = { model, temperature: 0, max_completion_tokens: DECIDE_TOKENS, reasoning_effort: "low", messages };
  if (model.startsWith("qwen/")) request.reasoning_effort = "none";
  let usage = 0;
  for (const jsonMode of [true, false]) {
    try {
      const res = await post(env, jsonMode ? { ...request, response_format: { type: "json_object" } } : request);
      const data = await res.json();
      usage += data.usage?.total_tokens || 0;
      const reply = data.choices?.[0]?.message?.content;
      if (reply) return { reply, tokens: usage };
    } catch (e) {
      if (e instanceof LLMError && e.kind === "rejected") continue;
      return { reply: null, tokens: usage, error: e.kind || "failed" };
    }
  }
  return { reply: null, tokens: usage, error: "empty" };
}

// The answer, streamed: calls onDelta(text) for each piece and returns the whole reply.
export async function answer(env, messages, onDelta) {
  const res = await post(env, {
    model: MODELS.ANSWER, temperature: 0, max_completion_tokens: MAX_ANSWER_TOKENS,
    messages, stream: true,
  });
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "", text = "", finish = null, usage = null;
  for (;;) {
    let timer;
    const silence = new Promise((_, no) => { timer = setTimeout(() => no(new LLMError("failed", 0, "stream went silent")), SILENCE_MS); });
    const { value, done } = await Promise.race([reader.read(), silence])
      .catch((e) => { reader.cancel().catch(() => {}); throw e; }).finally(() => clearTimeout(timer));
    if (done) break;
    buffer += value;
    let cut;
    while ((cut = buffer.indexOf("\n")) !== -1) {
      const line = buffer.slice(0, cut).trim();
      buffer = buffer.slice(cut + 1);
      if (!line.startsWith("data:")) continue;
      const payload = line.slice(5).trim();
      if (payload === "[DONE]") continue;
      let chunk;
      try { chunk = JSON.parse(payload); } catch { continue; }
      if (chunk.error) throw new LLMError("failed", 200, chunk.error.message || "stream error");
      const choice = chunk.choices?.[0];
      const delta = choice?.delta?.content;
      if (delta) { text += delta; onDelta(delta); }
      if (choice?.finish_reason) finish = choice.finish_reason;
      usage = chunk.x_groq?.usage || chunk.usage || usage;
    }
  }
  return { text, finish, tokens: usage?.total_tokens || 0 };
}
