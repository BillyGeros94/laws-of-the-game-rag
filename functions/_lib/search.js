// Search over the exported index: a line-for-line port of src/lexical.py and the dense and
// hybrid parts of src/retrieve.py. tests/parity checks it against the Python search step by
// step, so the two must change together.
//
// The grading step (grade mode) is a model call and lives in the API function; this module
// returns the hybrid order and the pool the grader is shown.

import { KNOWN_WORDS } from "./known_words.js";

export const CONFIG = {
  TOP_K: 4,          // passages dense and hybrid mode return (grade mode's fallback)
  CANDIDATES: 20,    // results each search contributes to the fusion
  RRF_K: 60,         // reciprocal rank fusion constant
  GRADE_POOL: 16,    // fused candidates the grader is shown
  GRADE_MIN: 2,
  MAX_SOURCES: 6,
  MAX_TOP1_DISTANCE: 0.32,
};

// ---------------------------------------------------------------- words and terms

// Words people use that the Laws do not; each adds the Laws' own terms to the keyword query.
export const FAN_TERMS = {
  "dive": "simulation feigns deceive",
  "dives": "simulation feigns deceive",
  "diving": "simulation feigns deceive",
  "booked": "caution cautioned",
  "booking": "caution cautioned",
  "sent off": "sending-off sent",
  "time-wasting": "delaying restart",
  "time wasting": "delaying restart",
  "keeper": "goalkeeper",
  "ref": "referee",
  "linesman": "assistant referee",
  "linesmen": "assistant referees",
  "back-pass": "deliberately kicked goalkeeper team-mate hands",
  "backpass": "deliberately kicked goalkeeper team-mate hands",
  "professional foul": "denying obvious goal-scoring opportunity",
  "shootout": "penalties penalty shoot-out kicks penalty mark",
  "shoot-out": "penalties penalty shoot-out kicks penalty mark",
  "swear": "offensive insulting abusive language",
  "swears": "offensive insulting abusive language",
  "swearing": "offensive insulting abusive language",
  "argues": "dissent",
  "arguing": "dissent",
  "second yellow": "second caution sent off",
  "encroaches": "encroachment",
  "encroaching": "encroachment",
  "area too early": "encroachment offends",
  "box too early": "encroachment offends",
  "striker": "attacker",
  "strikers": "attackers",
  "winger": "attacker",
  "goalie": "goalkeeper",
  "shoves": "pushes",
  "shouts": "dissent offensive abusive",
  "earring": "jewellery",
  "earrings": "jewellery",
  "center": "centre",
  "already has a yellow": "second caution sent off",
  "already booked": "second caution sent off",
  "certain goal": "denying goal obvious goal-scoring opportunity",
  "clean through": "denying obvious goal-scoring opportunity",
  "through on goal": "denying obvious goal-scoring opportunity",
  "last man": "denying obvious goal-scoring opportunity",
  "one on one": "denying obvious goal-scoring opportunity",
  "goal-bound": "denying goal obvious goal-scoring opportunity",
  "handball": "handling hand arm",
  "handballs": "handling hand arm",
  "a penalty": "penalty kick awarded direct free kick offence inside penalty area",
  "high foot": "playing dangerous manner",
  "foot high": "playing dangerous manner",
  "high boot": "playing dangerous manner",
  "studs up": "serious foul play endangers",
  "spits": "biting spitting sent off",
  "shirt": "holding holds",
  "pulls back": "holding holds",
  "two-footed": "serious foul play excessive force",
  "play on": "advantage allows play continue",
  "clear attacking": "advantage allows play continue",
  "off his line": "goalkeeper goal line kick retaken",
  "off her line": "goalkeeper goal line kick retaken",
  "another cautionable": "second caution same match sent off",
};

export const STOPWORDS = new Set(`a an and are as at be been but by can could did do does for from had has have
how i if in into is it its may might must not of on or our shall should so than that the their
them then there these they this those to was we were what when where which who whom why will
with would you your`.split(/\s+/));

const WORD = /[a-z0-9]+(?:[-'][a-z0-9]+)*/g;

// Python's \b is Unicode-aware; JavaScript's is ASCII-only, so word edges are spelled out.
const EDGE_BEFORE = "(?<![\\p{L}\\p{N}_])";
const EDGE_AFTER = "(?![\\p{L}\\p{N}_])";

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Python's str.lower() maps a few characters differently from toLowerCase(); none of them
// can produce [a-z0-9] except U+0130 (capital I with dot), which both turn into "i" + U+0307.
export function words(text) {
  return text.toLowerCase().replaceAll("\u2019", "'").match(WORD) || [];
}

export function stem(word) {
  for (const [suffix, keep] of [["ies", "y"], ["es", ""], ["s", ""], ["ing", ""], ["ed", ""]]) {
    if (word.endsWith(suffix) && word.length - suffix.length >= 4 && !word.endsWith("ss")) {
      return word.slice(0, word.length - suffix.length) + keep;
    }
  }
  return word;
}

export function terms(text) {
  return words(text).filter((w) => !STOPWORDS.has(w)).map(stem);
}

// ---------------------------------------------------------------- BM25

export class BM25 {
  constructor(docs, k1 = 1.5, b = 0.75) {
    this.k1 = k1;
    this.b = b;
    this.docs = docs.map((d) => {
      const counts = new Map();
      for (const t of terms(d)) counts.set(t, (counts.get(t) || 0) + 1);
      return counts;
    });
    this.lengths = this.docs.map((d) => { let n = 0; for (const v of d.values()) n += v; return n; });
    this.avgLength = this.lengths.reduce((a, b) => a + b, 0) / this.lengths.length;
    const df = new Map();
    for (const d of this.docs) for (const t of d.keys()) df.set(t, (df.get(t) || 0) + 1);
    const n = this.docs.length;
    this.idf = new Map();
    for (const [t, f] of df) this.idf.set(t, Math.log(1 + (n - f + 0.5) / (f + 0.5)));
  }

  scores(queryTerms) {
    const unique = [...new Set(queryTerms)];
    const result = new Float64Array(this.docs.length);
    for (let i = 0; i < this.docs.length; i++) {
      const doc = this.docs[i];
      const norm = this.k1 * (1 - this.b + this.b * this.lengths[i] / this.avgLength);
      for (const t of unique) {
        const tf = doc.get(t);
        if (tf) result[i] += this.idf.get(t) * tf * (this.k1 + 1) / (tf + norm);
      }
    }
    return result;
  }
}

// ---------------------------------------------------------------- difflib port

// difflib.SequenceMatcher(None, a, b).ratio() for b = the questioned word, a = a corpus word.
// words() yields only [a-z0-9'-], so characters are handled as ASCII codes in typed arrays;
// the algorithm is difflib's own (find_longest_match, get_matching_blocks), step for step.
const codes = (s) => { const a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i) & 127; return a; };
const codeCache = new WeakMap();   // possibilities array -> its words as code arrays

class Matcher {
  constructor(b) {
    this.b = codes(b);
    const n = this.b.length;
    this.b2j = Array.from({ length: 128 }, () => []);
    for (let j = 0; j < n; j++) this.b2j[this.b[j]].push(j);
    if (n >= 200) {   // autojunk: difflib drops "popular" characters from the index
      const ntest = Math.floor(n / 100) + 1;
      for (let c = 0; c < 128; c++) if (this.b2j[c].length > ntest) this.b2j[c] = [];
    }
    this.counts = new Int32Array(128);
    for (let j = 0; j < n; j++) this.counts[this.b[j]]++;
    this.avail = new Int32Array(128);
  }

  longest(a, alo, ahi, blo, bhi) {
    const b = this.b;
    let besti = alo, bestj = blo, bestsize = 0;
    let prev = new Int32Array(b.length + 1), next = new Int32Array(b.length + 1);
    let prevTouched = [], nextTouched = [];
    for (let i = alo; i < ahi; i++) {
      for (const j of this.b2j[a[i]]) {
        if (j < blo) continue;
        if (j >= bhi) break;
        const k = (j > 0 ? prev[j - 1] : 0) + 1;   // prev holds only the last row's entries
        next[j] = k;
        nextTouched.push(j);
        if (k > bestsize) { besti = i - k + 1; bestj = j - k + 1; bestsize = k; }
      }
      for (const j of prevTouched) prev[j] = 0;
      [prev, next] = [next, prev];
      [prevTouched, nextTouched] = [nextTouched, prevTouched];
      nextTouched.length = 0;
    }
    // No junk function, so only the extension over equal elements applies.
    while (besti > alo && bestj > blo && a[besti - 1] === b[bestj - 1]) { besti--; bestj--; bestsize++; }
    while (besti + bestsize < ahi && bestj + bestsize < bhi && a[besti + bestsize] === b[bestj + bestsize]) bestsize++;
    return [besti, bestj, bestsize];
  }

  ratio(a) {
    const la = a.length, lb = this.b.length;
    const queue = [[0, la, 0, lb]];
    let matches = 0;
    while (queue.length) {
      const [alo, ahi, blo, bhi] = queue.pop();
      const [i, j, k] = this.longest(a, alo, ahi, blo, bhi);
      if (k) {
        matches += k;
        if (alo < i && blo < j) queue.push([alo, i, blo, j]);
        if (i + k < ahi && j + k < bhi) queue.push([i + k, ahi, j + k, bhi]);
      }
    }
    return la + lb ? 2.0 * matches / (la + lb) : 1.0;
  }

  quickRatio(a) {   // upper bound on ratio(), as in difflib
    const avail = this.avail;
    avail.set(this.counts);
    let matches = 0;
    for (let i = 0; i < a.length; i++) if (avail[a[i]]-- > 0) matches++;
    const length = a.length + this.b.length;
    return length ? 2.0 * matches / length : 1.0;
  }
}

// difflib.get_close_matches(word, possibilities, n=1, cutoff)[0], or null.
export function closestMatch(word, possibilities, cutoff = 0.85) {
  let coded = codeCache.get(possibilities);
  if (!coded) { coded = possibilities.map(codes); codeCache.set(possibilities, coded); }
  const m = new Matcher(word);
  const lb = m.b.length;
  let best = null, bestScore = -1;
  for (let n = 0; n < possibilities.length; n++) {
    const a = coded[n], la = a.length;
    if ((la + lb ? 2.0 * Math.min(la, lb) / (la + lb) : 1.0) < cutoff) continue;   // real_quick_ratio
    if (m.quickRatio(a) < cutoff) continue;
    const score = m.ratio(a);
    if (score < cutoff) continue;
    // heapq.nlargest over (score, x): a higher score wins, then the larger string.
    const x = possibilities[n];
    if (score > bestScore || (score === bestScore && x > best)) { best = x; bestScore = score; }
  }
  return best;
}

export function correctSpelling(question, vocabulary, vocabularyList) {
  const fixes = new Map();
  for (const word of new Set(words(question))) {
    if ([...word].length < 5 || vocabulary.has(word) || STOPWORDS.has(word) || KNOWN_WORDS.has(word)) continue;
    const match = closestMatch(word, vocabularyList, 0.85);
    if (match) fixes.set(word, match);
  }
  let corrected = question;
  for (const [wrong, right] of fixes) {
    const re = new RegExp(EDGE_BEFORE + escapeRe(wrong) + EDGE_AFTER, "giu");
    corrected = corrected.replace(re, () => right);
  }
  return [corrected, Object.fromEntries(fixes)];
}

export function expand(question) {
  const lowered = question.toLowerCase();
  const extra = [];
  for (const [fan, laws] of Object.entries(FAN_TERMS)) {
    if (new RegExp(EDGE_BEFORE + escapeRe(fan) + EDGE_AFTER, "u").test(lowered)) extra.push(laws);
  }
  return [question, ...extra].join(" ");
}

// "Notes and modifications" holds what a competition may choose (temporary dismissals, youth football).
export const optional = (chunk) => chunk.section === "Notes and modifications";

// Reciprocal rank fusion. Ties keep first-seen order, like Counter.most_common().
export function rrf(...rankings) {
  const fused = new Map();
  for (const ranking of rankings) {
    ranking.forEach((index, r) => fused.set(index, (fused.get(index) || 0) + 1 / (CONFIG.RRF_K + r + 1)));
  }
  return [...fused.entries()].sort((x, y) => y[1] - x[1]).map(([index]) => index);
}

// ---------------------------------------------------------------- the corpus

export function breadcrumb(c) {
  const section = (c.section || "").replace(/\s*\|\s*/g, " - ");
  return [c.title, section, c.heading, c.subheading || ""].filter(Boolean).join(" > ");
}

export function distinct(order, chunks, k) {
  const picked = [], seen = new Set();
  for (const i of order) {
    const context = chunks[i].context || chunks[i].text;
    if (!seen.has(context)) {
      seen.add(context);
      picked.push(i);
      if (picked.length === k) break;
    }
  }
  return picked;
}

// Stable sorts: equal scores keep index order.
const ascending = (values) => [...values.keys()].sort((x, y) => values[x] - values[y] || x - y);
const descending = (values) => [...values.keys()].sort((x, y) => values[y] - values[x] || x - y);

export class Corpus {
  // chunks: the parsed chunks.json; vectors: a Float32Array of count * dim values.
  constructor(chunks, vectors, dim) {
    if (vectors.length !== chunks.length * dim) throw new Error("vectors do not match the chunks");
    this.chunks = chunks;
    this.vectors = vectors;
    this.dim = dim;
    const fullTexts = chunks.map((c) => `${breadcrumb(c)}\n${c.text}`);
    this.bm25 = new BM25(fullTexts);
    this.vocabulary = new Set();
    for (const t of fullTexts) for (const w of words(t)) this.vocabulary.add(w);
    this.vocabularyList = [...this.vocabulary];
  }

  // The keyword query a question becomes: spelling fixed against the corpus, fan terms added.
  query(question) {
    const [corrected, fixes] = correctSpelling(question, this.vocabulary, this.vocabularyList);
    return { corrected, fixes, expanded: expand(corrected) };
  }

  // 1 - cosine for every chunk; the query vector must have unit length.
  distances(vector) {
    const { dim, vectors } = this;
    const out = new Float64Array(this.chunks.length);
    for (let i = 0; i < out.length; i++) {
      let dot = 0;
      const base = i * dim;
      for (let d = 0; d < dim; d++) dot += vectors[base + d] * vector[d];
      out[i] = 1 - dot;
    }
    return out;
  }

  // Everything the Python retrieve() computes before grading.
  // vector: the embedding of QUERY_PREFIX + corrected question (dense mode: the raw question).
  search(question, vector, { mode = "hybrid", k = CONFIG.TOP_K } = {}) {
    const distances = this.distances(vector);
    const denseOrder = ascending(distances);
    if (mode === "dense") {
      return { distances, denseOrder, order: distinct(denseOrder, this.chunks, k) };
    }
    const q = this.query(question);
    const keywordScores = this.bm25.scores(terms(q.expanded));
    const keywordOrder = descending(keywordScores).filter((i) => keywordScores[i] > 0);
    const candidates = rrf(denseOrder.slice(0, CONFIG.CANDIDATES), keywordOrder.slice(0, CONFIG.CANDIDATES));
    return {
      ...q, distances, denseOrder, keywordScores, keywordOrder, candidates,
      order: distinct(candidates, this.chunks, k),
      pool: candidates.slice(0, CONFIG.GRADE_POOL),
    };
  }

  // Grade mode, given the grader's scores for the pool (index in pool -> 0..3), or null
  // when grading failed: the passages graded GRADE_MIN or more, best first, else the hybrid order.
  afterGrading(result, grades) {
    if (!grades) return result.order;
    const scored = result.pool.map((i, n) => [i, grades[n] ?? 0]);
    const kept = scored.filter(([, g]) => g >= CONFIG.GRADE_MIN)
      // best grade first; within a grade the Laws before the optional modifications, then search order
      .sort((x, y) => y[1] - x[1] || optional(this.chunks[x[0]]) - optional(this.chunks[y[0]]))
      .map(([i]) => i);
    return kept.length ? distinct(kept, this.chunks, CONFIG.MAX_SOURCES) : result.order;
  }

  // The refusal gate (src/rag.py gate_refuses).
  gateRefuses(order, distances, topGrade = -1) {
    if (!order.length) return true;
    if (topGrade >= CONFIG.GRADE_MIN) return false;
    const closest = Math.min(...order.map((i) => distances[i]));
    return CONFIG.MAX_TOP1_DISTANCE !== null && closest > CONFIG.MAX_TOP1_DISTANCE;
  }
}
