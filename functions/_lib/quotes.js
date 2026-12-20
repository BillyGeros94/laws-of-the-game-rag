// The quotes in an answer that get the marker: text the answer puts in quotation marks whose words
// really appear, in order, in one of the retrieved passages. A quote cut with "..." is marked piece
// by piece. Anything not found is left unmarked, so a marked quote is always verbatim.
import { quoteIn, wordsOf } from "./calls.js";

const QUOTED = /\u201C([^\u201D]{6,800})\u201D|"([^"\n]{6,800})"/g;
const CUT = /\s*(?:\.\.\.|\u2026|\[\.\.\.\]|\[\u2026\])\s*/g;
const CITES = /\[(\d+)\]/g;
const MIN_WORDS = 3;

// Citation numbers in a paragraph, with positions.
function citations(text, from, to) {
  const out = [];
  for (const m of text.slice(from, to).matchAll(CITES)) out.push({ n: Number(m[1]), at: from + m.index });
  return out;
}

function paragraphOf(text, at) {
  const start = text.lastIndexOf("\n\n", at);
  const end = text.indexOf("\n\n", at);
  return [start === -1 ? 0 : start + 2, end === -1 ? text.length : end];
}

// The sources to try for a quote: the citation right after it (before the next quote), then the
// one before it in the same paragraph, then every other source.
function candidates(text, start, end, nextQuote, sources) {
  const [pStart, pEnd] = paragraphOf(text, start);
  const cites = citations(text, pStart, pEnd);
  const after = cites.filter((c) => c.at >= end && c.at < Math.min(nextQuote, pEnd));
  const firstAfter = after.length ? after.filter((c, k) => k === 0 || c.at - after[k - 1].at <= 4) : [];
  const before = cites.filter((c) => c.at < start).slice(-1);
  const order = [...firstAfter, ...before].map((c) => c.n);
  for (const s of sources) order.push(s.n);
  return [...new Set(order)].map((n) => sources.find((s) => s.n === n)).filter(Boolean);
}

// [{start, end, source}] in the answer string (UTF-16 offsets), sorted, not overlapping;
// plus how many quoted pieces there were and how many were found.
export function findQuotes(answer, sources) {
  const spans = [];
  let pieces = 0;
  const matches = [...answer.matchAll(QUOTED)];
  matches.forEach((m, k) => {
    const body = m[1] ?? m[2];
    const bodyStart = m.index + 1;
    const nextQuote = k + 1 < matches.length ? matches[k + 1].index : answer.length;
    // pieces between cuts, with their offsets
    let at = 0;
    const parts = [];
    for (const cut of body.matchAll(CUT)) {
      parts.push([at, cut.index]);
      at = cut.index + cut[0].length;
    }
    parts.push([at, body.length]);
    for (let [a, b] of parts) {
      while (a < b && /[\s,;:.'"\u2018\u2019]/.test(body[a])) a++;
      while (b > a && /[\s,;:'"\u2018\u2019]/.test(body[b - 1])) b--;
      const piece = body.slice(a, b);
      if (wordsOf(piece).length < MIN_WORDS) continue;
      pieces++;
      const home = candidates(answer, m.index, m.index + m[0].length, nextQuote, sources)
        .find((s) => quoteIn(piece, s.text));
      if (home) spans.push({ start: bodyStart + a, end: bodyStart + b, source: home.n });
    }
  });
  return { spans, pieces, found: spans.length };
}
