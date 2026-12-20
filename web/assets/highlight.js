// Which lines of a cited passage the answer relied on: a line-for-line port of src/highlight.py.
// No model: the claim a citation backs is compared word by word with each line of the passage. A line
// is marked only when it shares enough content words with the claim; with no clear match nothing is
// marked, so the highlight never points at the wrong line. Lengths count characters as Python does.

const STOP = new Set(`the a an and or of to in on at for by with is are be been was were it its this that these those as from
if when which who what than then there their they them not no may must can any all each other such into
only also has have had does do done will would shall should under within before after while being his her`.split(/\s+/));
export const MIN_SHARED = 3;
export const NEAR_BEST = 0.7;
export const MAX_MARKED = 4;
export const SHORT_CHARS = 420;
export const LONG_LINE = 300;
export const FULL_CHARS = 2000;

const len = (s) => { let n = 0; for (const _ of s) n++; return n; };   // code points, as Python's len
const head = (s, n) => Array.from(s).slice(0, n).join("");

// Python's str.strip() and \s: Unicode whitespace.
const strip = (s) => s.replace(/^\s+|\s+$/gu, "");

export function words(text) {
  const out = new Set();
  for (const w of text.toLowerCase().match(/[a-z]+/g) || []) if (w.length > 2 && !STOP.has(w)) out.add(w);
  return out;
}

export function segments(text) {
  return text.split(/(?<=[.!?:;])\s+|\n/u).map(strip).filter(Boolean);
}

export function claims(answer) {
  const out = new Map();
  for (const block of answer.split(/\n\s*\n/u)) {
    const cps = Array.from(block);
    // code-point index of each UTF-16 position, to slice as Python does
    let prev = 0;
    for (const m of block.matchAll(/\[(\d+)\]/g)) {
      const start = len(block.slice(0, m.index));
      let claim = cps.slice(prev, start).join("");
      if (words(claim).size < 4) claim = cps.slice(Math.max(0, start - 400), start).join("");
      const n = Number(m[1]);
      if (!out.has(n)) out.set(n, []);
      out.get(n).push(claim);
      prev = start + len(m[0]);
    }
  }
  return out;
}

const shared = (a, b) => { let n = 0; for (const w of a) if (b.has(w)) n++; return n; };

export function marked(lines, claimList) {
  const claimWords = claimList.map(words);
  if (!claimWords.length) return [];
  const lineWords = lines.map(words);
  const scores = lineWords.map((lw) => Math.max(...claimWords.map((cw) => shared(lw, cw))));
  const best = scores.length ? Math.max(...scores) : 0;
  if (best < MIN_SHARED) return [];
  const floor = Math.max(MIN_SHARED, NEAR_BEST * best);
  const keep = [];
  scores.forEach((v, i) => { if (v >= floor && lineWords[i].size >= 2) keep.push(i); });
  return keep.slice(0, MAX_MARKED);
}

// {short, full, cutTop, cutEnd}: short and full are lists of [line, isMarked].
export function views(text, claimList) {
  const lines = segments(text);
  const hl = marked(lines, claimList);
  const isHl = new Set(hl);
  const first = hl.length ? hl[0] : 0;
  const lo = hl.length ? Math.max(0, first - 1) : 0;
  const span = hl.length ? Math.max(4, hl[hl.length - 1] - lo + 2) : 3;
  const window = lines.slice(lo, lo + span);
  const short = [];
  let used = 0;
  for (let j = 0; j < window.length; j++) {
    const i = lo + j;
    let s = window[j];
    if (used > SHORT_CHARS && !isHl.has(i)) break;
    if (!isHl.has(i) && len(s) > LONG_LINE) {
      const cut = head(s, LONG_LINE);
      const at = cut.lastIndexOf(" ");
      s = at === -1 ? cut : cut.slice(0, at);
    }
    short.push([s, isHl.has(i)]);
    used += len(s);
  }
  const trimmed = short.length < window.length || short.some(([s], j) => s !== lines[lo + j]);
  const full = [];
  let total = 0;
  const lastHl = hl.length ? hl[hl.length - 1] : -1;
  for (let i = 0; i < lines.length; i++) {
    if (total > FULL_CHARS && i > lastHl) break;
    full.push([lines[i], isHl.has(i)]);
    total += len(lines[i]);
  }
  return { short, full, cutTop: lo > 0, cutEnd: trimmed || lo + span < lines.length };
}
