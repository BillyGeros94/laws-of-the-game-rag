// The question pipeline: search, grade, gate, answer. Kept apart from the HTTP handler so
// tests can run it with stand-ins for Workers AI and Groq.
import chunks from "../_data/chunks.json";
import info from "../_data/index.json";
import vectorBytes from "../_data/vectors.bin";
import { CONFIG, Corpus, breadcrumb, saidRules } from "./search.js";
import { MODELS, QUERY_PREFIX, REFUSAL, answerMessages, isRefusal, normalizeCitations, pages } from "./rag.js";
import { answer, decide, grade } from "./llm.js";
import { CALL_MODEL, callMessages, checkCall, fromLines, retryMessages } from "./calls.js";
import { findQuotes } from "./quotes.js";

// Built once per isolate, when the module loads, with one warm-up search so the first
// visitor does not pay for compiling the search code.
export const corpus = new Corpus(chunks, new Float32Array(vectorBytes), info.dim);
corpus.search("When is a player in an offside position?", corpus.vectors.subarray(0, info.dim));

export const INDEX_VERSION = info.chunks_sha256.slice(0, 12);
export const PROMPT_VERSION = "7";   // change when a prompt or a model changes: old cached answers then expire

export class AskError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

// The question's vector: Workers AI in production (CLS pooling, as the Python model uses),
// or a stand-in service given by EMBED_URL in local tests.
async function embed(env, text) {
  let data;
  try {
    if (env.AI) {
      data = (await env.AI.run(MODELS.EMBED, { text: [text], pooling: "cls" })).data[0];
    } else if (env.EMBED_URL) {
      const res = await fetch(env.EMBED_URL, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: [text], pooling: "cls" }) });
      data = (await res.json()).result.data[0];
    } else {
      throw new Error("no embedding service");
    }
  } catch (e) {
    throw new AskError("search", "The search is unavailable right now. Try again in a minute.");
  }
  const v = Float32Array.from(data);
  let norm = 0;
  for (const x of v) norm += x * x;
  norm = Math.sqrt(norm);
  if (v.length !== info.dim || !norm) throw new AskError("search", "The search is unavailable right now. Try again in a minute.");
  for (let i = 0; i < v.length; i++) v[i] /= norm;
  return v;
}

function source(i, n, grades, pool, distances) {
  const c = corpus.chunks[i];
  const at = pool ? pool.indexOf(i) : -1;
  return {
    n, id: c.id, title: c.title, doc_type: c.doc_type, status: c.status, date: c.date,
    section: c.section, heading: c.heading, subheading: c.subheading || "",
    pages: pages(c), page_start: c.page_start, page_end: c.page_end,
    location: breadcrumb(c), text: c.text, context: c.context || c.text,
    grade: grades && at !== -1 ? grades[at] : null,
    distance: Math.round(distances[i] * 10000) / 10000,
  };
}

// Each model's own time and tokens, for the private analytics: {"Grade · gpt-oss-20b": {ms, tokens, calls}}.
function meter() {
  const models = {};
  const timed = async (step, model, call) => {
    const start = Date.now(), key = `${step} · ${model.split("/").pop()}`;
    let out;
    try { return (out = await call()); }
    finally {
      const m = (models[key] ||= { ms: 0, tokens: 0, calls: 0 });
      m.calls++;
      m.ms += Date.now() - start;
      m.tokens += out?.tokens || 0;
    }
  };
  return { models, timed };
}

// Runs the pipeline for one question. emit(event, data) reports progress:
//   step {name}, sources [...], delta {text}; returns the finished record.
export async function run(env, question, emit) {
  const t0 = Date.now();
  const { models, timed } = meter();
  emit("step", { name: "search" });
  const q = corpus.query(question);
  const vector = await embed(env, QUERY_PREFIX + q.corrected);
  const found = corpus.search(question, vector);

  emit("step", { name: "grade" });
  const passages = found.pool.map((i) => [breadcrumb(corpus.chunks[i]), corpus.chunks[i].text]);
  let graded = await timed("Grade", MODELS.GRADE, () => grade(env, question, passages));
  // All zeros for a question the search found close passages for: asked once more, with more thinking.
  if (graded.scores?.every((s) => s === 0) && Math.min(...found.pool.map((i) => found.distances[i])) <= CONFIG.MAX_TOP1_DISTANCE) {
    const again = await timed("Grade", MODELS.GRADE, () => grade(env, question, passages, "medium"));
    graded = { ...(again.scores ? again : graded), tokens: (graded.tokens || 0) + (again.tokens || 0) };
  }
  const order = corpus.afterGrading(found, graded.scores);
  const topGrade = graded.scores && found.pool.includes(order[0]) ? graded.scores[found.pool.indexOf(order[0])] : -1;
  const sources = order.map((i, k) => source(i, k + 1, graded.scores, found.pool, found.distances));
  emit("sources", sources);

  // The answer is written from each passage's full text (its context), so quotes and the call are checked on it too.
  const passagesRead = sources.map((s) => ({ ...s, text: s.context }));

  const record = {
    question, sources, fixes: q.fixes,
    graded: Boolean(graded.scores), refused: false, answer: "", finish: null, call: null,
    tokens: graded.tokens || 0, models, created: new Date().toISOString(),
    version: `${INDEX_VERSION}.${PROMPT_VERSION}`,
  };

  // The gate: nothing retrieved is close enough to answer from; no answer-model call. Only when the grader has answered:
  // without it the distance alone turns away everyday wordings, and the answer model refuses what its sources do not cover.
  if ((graded.scores || !order.length) && corpus.gateRefuses(order, found.distances, topGrade, saidRules(question, corpus.chunks))) {
    record.refused = true;
    record.answer = REFUSAL;
    record.gate = true;
    emit("delta", { text: REFUSAL });
  } else {
    emit("step", { name: "write" });
    const hits = order.map((i) => corpus.chunks[i]);
    try {
      const out = await timed("Answer", MODELS.ANSWER, () => answer(env, answerMessages(question, hits), (text) => emit("delta", { text })));
      record.answer = normalizeCitations(out.text.trim());
      record.quotes = findQuotes(record.answer, passagesRead);   // which quoted words get the marker
      record.finish = out.finish;
      record.tokens += out.tokens;
      record.refused = isRefusal(record.answer);
    } catch (e) {
      if (e.kind === "busy") {
        const minutes = Math.ceil((e.wait || 0) / 60);
        throw new AskError("busy", `Lots of questions right now. Try again in ${minutes > 1 ? `about ${minutes} minutes` : "a minute"}.`);
      }
      throw new AskError("answer", "The answer could not be written. Try again in a minute.");
    }
    if (!record.answer) throw new AskError("answer", "The answer came back empty. Try again in a minute.");
    // The stream ended without saying it was finished: half an answer must not pass for a whole one.
    if (!record.finish) throw new AskError("answer", "The answer was cut off. Try again in a minute.");

    // The call: named by a model of its own from the finished answer, then checked against the
    // sources. A failed or unproven call shows nothing; the answer stands either way.
    if (!record.refused) {
      emit("step", { name: "call" });
      const messages = callMessages(question, record.answer, passagesRead);
      let decided = await timed("Call", CALL_MODEL, () => decide(env, messages, CALL_MODEL));
      record.tokens += decided.tokens;
      record.call = decided.reply === null ? { dropped: `call failed: ${decided.error}` } : checkCall(decided.reply, passagesRead, question, record.answer);
      if (record.call.dropped && decided.reply) {   // refused by the checks: one more try, by line number
        const why = record.call.dropped, reply = decided.reply.slice(0, 1000);
        const again = await timed("Call", CALL_MODEL, () => decide(env, retryMessages(question, record.answer, passagesRead, why), CALL_MODEL));
        record.tokens += again.tokens;
        const call = again.reply === null ? { dropped: `call failed: ${again.error}` } : checkCall(fromLines(again.reply, passagesRead), passagesRead, question, record.answer);
        record.callRetry = { why, reply: again.reply && again.reply.slice(0, 1000), error: again.error, got: call.dropped || call.family };   // for the logs
        if (call.family && call.family !== "none") { record.call = call; decided = again; }
        else record.call = { dropped: call.dropped?.startsWith("call failed") ? call.dropped : why, reply };
      }
      if (record.call.dropped && decided.reply && !record.call.reply) record.call.reply = decided.reply.slice(0, 1000);   // for the logs
      record.callReply = decided.reply ? decided.reply.slice(0, 2000) : null;   // private: kept for the evaluation, never sent to the page
      emit("call", record.call.dropped ? null : record.call);   // why it was dropped stays in the logs
    }
  }
  record.ms = Date.now() - t0;
  return record;
}

export { CONFIG };
