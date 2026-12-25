// Tells the private analytics what happened to a question: the result, the wait, each model's time and
// tokens, and the question's text (kept there for 90 days, without emails or phone numbers).
// Nothing about the visitor is sent. Without ANALYTICS_TOKEN nothing is sent at all, and a failure
// here never touches the answer.
const TO = "https://site-analytics.billymatrix7.workers.dev/event";
const TOPICS = { offside: "Offside", cards: "Cards", fouls: "Fouls", penalty: "Penalties", handball: "Handball",
  dogso: "Clear chance denied", goal: "Goals", restart: "Restarts", in_play: "Ball in play" };

export function report(env, { name, ok = true, ms, question, record }) {
  if (!env.ANALYTICS_TOKEN) return Promise.resolve();
  const call = record?.call;
  const topic = !record || record.refused ? "" : call?.dropped ? "Call not proven" : TOPICS[call?.family] || "No call needed";
  const body = { app: "laws", kind: "ask", name, ok, ms, n: record?.tokens || 0, text: question };
  if (record) body.data = { topic, models: record.models };
  return fetch(TO, { method: "POST", signal: AbortSignal.timeout(8000),
    headers: { Authorization: `Bearer ${env.ANALYTICS_TOKEN}`, "Content-Type": "application/json" }, body: JSON.stringify(body) })
    .then((res) => { if (!res.ok) console.error("analytics refused the report", res.status); },
      (e) => console.error("analytics not reached", e?.message || e));
}
