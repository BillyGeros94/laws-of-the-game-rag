// The answer as HTML: the model's markdown (paragraphs, lists, headings, bold, tables), the quotes the
// back end verified wrapped in marks, and [n] citations as links to their source. Everything is escaped
// first, so nothing in an answer can inject markup.

const OPEN = "\uE000", MID = "\uE001", CLOSE = "\uE002";   // private-use markers for quote spans

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

// Wrap the verified quote spans (UTF-16 offsets into the answer) in markers before parsing.
function withSpans(answer, spans = []) {
  let out = "", at = 0;
  for (const s of [...spans].sort((a, b) => a.start - b.start)) {
    if (s.start < at || s.end > answer.length || s.end <= s.start) continue;
    out += answer.slice(at, s.start) + OPEN + s.source + MID + answer.slice(s.start, s.end) + CLOSE;
    at = s.end;
  }
  return out + answer.slice(at);
}

function inline(text, nSources) {
  let s = escapeHtml(text);
  s = s.replace(/`([^`\n]+)`/g, "<code>$1</code>");
  s = s.replace(/\*\*([^*\n](?:[^\n]*?[^*\n])?)\*\*/g, "<strong>$1</strong>");
  s = s.replace(/(?<!\w)__([^_\n](?:[^\n]*?[^_\n])?)__(?!\w)/g, "<strong>$1</strong>");   // like CommonMark: not inside words (window.__x)
  s = s.replace(/(^|[^\w*])\*([^*\s\n](?:[^*\n]*?[^*\s\n])?)\*(?!\w)/g, "$1<em>$2</em>");
  s = s.replace(/(^|[^\w])_([^_\s\n](?:[^_\n]*?[^_\s\n])?)_(?!\w)/g, "$1<em>$2</em>");
  s = s.replace(/\[(\d{1,2})\]/g, (m, n) => (Number(n) >= 1 && Number(n) <= nSources)
    ? `<a class="cite" href="#src-${n}" data-src="${n}" aria-label="Source ${n}">${n}</a>` : m);
  s = s.replace(new RegExp(`${OPEN}(\\d+)${MID}`, "g"), '<mark class="q" data-src="$1">').replaceAll(CLOSE, "</mark>");
  return s;
}

const LIST = /^(\s*)([-*+\u2022\u25E6]|\d{1,2}[.)])\s+(.*)$/;
const RULE = /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/;
const HEAD = /^\s*(#{1,6})\s+(.*?)\s*#*\s*$/;
const ROW = /^\s*\|.*\|\s*$/;
const SEP = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;
const cells = (line) => line.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());

// Markdown to HTML for one answer. spans: [{start, end, source}] from the back end.
export function renderAnswer(answer, { spans = [], sources = 0 } = {}) {
  const lines = withSpans(answer, spans).replace(/\r\n?/g, "\n").split("\n");
  const html = [];
  let para = [], list = null;
  const flushPara = () => {
    if (!para.length) return;
    const parts = para.map((l, k) => inline(l.replace(/\s+$/, ""), sources) + (k < para.length - 1 && / {2,}$/.test(l) ? "<br>" : ""));
    html.push(`<p>${parts.join(" ").replace(/<br> /g, "<br>")}</p>`);
    para = [];
  };
  const flushList = () => {
    if (!list) return;
    html.push(`<${list.tag}>${list.items.map((i) => `<li>${inline(i, sources)}</li>`).join("")}</${list.tag}>`);
    list = null;
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) { flushPara(); flushList(); continue; }
    if (RULE.test(line)) { flushPara(); flushList(); html.push("<hr>"); continue; }
    const h = HEAD.exec(line);
    if (h) { flushPara(); flushList(); const tag = h[1].length <= 2 ? "h3" : "h4"; html.push(`<${tag}>${inline(h[2], sources)}</${tag}>`); continue; }
    if (ROW.test(line) && i + 1 < lines.length && SEP.test(lines[i + 1])) {
      flushPara(); flushList();
      const headCells = cells(line);
      const rows = [];
      i += 2;
      while (i < lines.length && ROW.test(lines[i])) rows.push(cells(lines[i++]));
      i--;
      html.push(`<table><thead><tr>${headCells.map((c) => `<th>${inline(c, sources)}</th>`).join("")}</tr></thead><tbody>${
        rows.map((r) => `<tr>${r.map((c) => `<td>${inline(c, sources)}</td>`).join("")}</tr>`).join("")}</tbody></table>`);
      continue;
    }
    const li = LIST.exec(line);
    if (li) {
      flushPara();
      const tag = /\d/.test(li[2]) ? "ol" : "ul";
      if (!list || list.tag !== tag) { flushList(); list = { tag, items: [] }; }
      list.items.push(li[3]);
      continue;
    }
    if (list && /^\s{2,}\S/.test(line)) { list.items[list.items.length - 1] += " " + line.trim(); continue; }
    flushList();
    para.push(line);
  }
  flushPara(); flushList();
  // a mark left open by a span that crossed a block boundary is closed by the browser; strip strays
  return html.join("\n").replace(/[\uE000-\uE002]/g, "");
}

// The words of a call, for the verdict line.
export const FAMILY_LABEL = {
  offside: "Offside · Law 11", cards: "Disciplinary action · Law 12", fouls: "Fouls · Law 12",
  penalty: "The penalty kick · Law 14", handball: "Handball · Law 12", dogso: "Denying a goal · Law 12",
  goal: "Goal or no goal · Law 10", restart: "The restart", in_play: "In or out of play · Law 9",
};

// Which card a call shows: "y", "r", "pair" (second yellow, then red), "none" (no card) or null.
export function cardOf(family, decision) {
  if (family !== "cards" && family !== "dogso") return null;
  return { Yellow: "y", Red: "r", "Second yellow, then red": "pair", "No card": "none" }[decision] || null;
}
