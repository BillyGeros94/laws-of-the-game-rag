// /a/<id>: a saved answer. The page is the Ask page (its JavaScript opens the answer); this puts the
// question and the call into the title and link-preview tags, which link previews read without running JavaScript.
const SITE = "Laws of the Game";

function lawOf(record) {
  const src = record.call?.source ? record.sources?.[record.call.source - 1] : record.sources?.[0];
  const m = /^Law (\d+)/.exec(src?.section || "");
  return m ? ` (Law ${m[1]})` : "";
}

function preview(record) {
  const q = record.question.length > 90 ? `${record.question.slice(0, 89).trimEnd()}…` : record.question;
  const call = record.call && !record.call.dropped ? record.call : null;
  let verdict;
  if (record.refused) verdict = "Not in the Laws: none of the passages found answers this, so it doesn't guess.";
  else if (call?.depends) verdict = `It depends: ${call.depends.map((d) => d.call).join(" or ")}${lawOf(record)}.`;
  else if (call?.call) verdict = `The call: ${call.call}${lawOf(record)}.`;
  else verdict = "Answered from the Laws.";
  return {
    title: q,
    description: `${verdict} The answer quotes the IFAB Laws of the Game 2026/27 and marks the lines it used.`,
  };
}

export async function onRequestGet({ request, env, params }) {
  const url = new URL(request.url);
  const id = String(params.id || "");
  if (!/^[a-km-np-z2-9]{10}$/.test(id)) {   // not a link this site makes: the Not found page
    const missing = await env.ASSETS.fetch(new URL("/404", url));
    return new Response(missing.body, { status: 404, headers: missing.headers });
  }
  const page = await env.ASSETS.fetch(new URL("/", url));
  if (!env.ANSWERS) return page;
  const record = await env.ANSWERS.get(`a:${id}`, "json").catch(() => null);
  if (!record?.question) return page;   // expired: the page itself says so

  const { title, description } = preview(record);
  const set = (value) => ({ element(el) { el.setAttribute("content", value); } });
  const res = new HTMLRewriter()
    .on("title", { element(el) { el.setInnerContent(`${title} · ${SITE}`); } })
    .on('meta[name="description"]', set(description))
    .on('meta[property="og:title"]', set(title))
    .on('meta[property="og:description"]', set(description))
    .on('meta[property="og:url"]', set(`${url.origin}/a/${id}`))
    .on('meta[property="og:image"]', set(`${url.origin}/assets/share/answer.png`))
    .on('meta[property="og:image:alt"]', set(`${SITE}: a call from the Laws`))
    .on('meta[name="twitter:title"]', set(title))
    .on('meta[name="twitter:description"]', set(description))
    .on('meta[name="twitter:image"]', set(`${url.origin}/assets/share/answer.png`))
    .transform(page);
  const headers = new Headers(res.headers);
  headers.set("Cache-Control", "public, max-age=300");
  return new Response(res.body, { status: res.status, headers });
}
