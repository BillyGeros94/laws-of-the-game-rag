// GET /api/answer?id=<id>: a stored answer, for share links (/a/<id>).
import { publicRecord } from "./ask.js";

export async function onRequestGet({ request, env }) {
  const id = new URL(request.url).searchParams.get("id") || "";
  const json = (status, data, cache = "no-store") =>
    new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", "Cache-Control": cache } });
  if (!/^[a-km-np-z2-9]{10}$/.test(id)) return json(400, { error: { code: "bad-id", message: "That link is not valid." } });
  const record = env.ANSWERS ? await env.ANSWERS.get(`a:${id}`, "json").catch(() => null) : null;
  if (!record) return json(404, { error: { code: "gone", message: "This answer has expired or never existed. Ask the question again." } });
  return json(200, { id, ...publicRecord(record) }, "public, max-age=300");
}
