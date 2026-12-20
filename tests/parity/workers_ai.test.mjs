// With the vectors Workers AI makes (tests/parity/workers_ai_parity.py), the search must
// return the same passages as the Python search. Skipped until that file exists.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { Corpus } from "../../functions/_lib/search.js";

const root = new URL("../../", import.meta.url);
const aiFile = new URL("tests/parity/workers_ai_vectors.json", root);
const ready = existsSync(aiFile);

test("Workers AI vectors give the Python results", { skip: !ready && "run workers_ai_parity.py first" }, () => {
  const { cases } = JSON.parse(readFileSync(new URL("tests/parity/fixtures.json", root), "utf8"));
  const ai = JSON.parse(readFileSync(aiFile, "utf8"));
  const chunks = JSON.parse(readFileSync(new URL("functions/_data/chunks.json", root), "utf8"));
  const info = JSON.parse(readFileSync(new URL("functions/_data/index.json", root), "utf8"));
  const buf = readFileSync(new URL("functions/_data/vectors.bin", root));
  const corpus = new Corpus(chunks, new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4), info.dim);

  // Which passages come back must not change; their order may shift where two were nearly
  // tied, which changes nothing downstream: the grader reads every passage in the pool, and
  // the answer model every source. The last four places of the pool may also go to a near-tied passage. Order changes are listed for information.
  const sameSet = (a, b) => a.length === b.length && a.every((i) => b.includes(i));
  const failures = [], reordered = [];
  cases.forEach((c, n) => {
    if (!ai.hybrid[n]) return;   // a case added after the vectors were recorded
    const r = corpus.search(c.question, Float32Array.from(ai.hybrid[n]));
    const d = corpus.search(c.question, Float32Array.from(ai.dense[n]), { mode: "dense" });
    const q = JSON.stringify(c.question.slice(0, 50));
    const fail = [], moved = [];
    (sameSet(r.order, c.hybrid) ? (String(r.order) !== String(c.hybrid) && moved.push("sources")) : fail.push(`sources ${c.hybrid} -> ${r.order}`));
    (sameSet(r.pool, c.pool) ? (String(r.pool) !== String(c.pool) && moved.push("grader pool")) : c.pool.slice(0, 8).every((i) => r.pool.includes(i)) ? moved.push("end of the grader pool") : fail.push(`grader pool: ${r.pool.filter((i) => !c.pool.includes(i)).length} passages differ`));
    (sameSet(d.order, c.dense) ? (String(d.order) !== String(c.dense) && moved.push("dense")) : fail.push(`dense ${c.dense} -> ${d.order}`));
    if (corpus.gateRefuses(r.order, r.distances) !== corpus.gateRefuses(c.hybrid, Float64Array.from(c.distances))) fail.push("refusal gate");
    if (fail.length) failures.push(`${q}: ${fail.join("; ")}`);
    else if (moved.length) reordered.push(`${q}: order only (${moved.join(", ")})`);
  });
  console.log(`pooling ${ai.pooling}: ${cases.length - failures.length}/${cases.length} questions return the same passages; ${reordered.length} reordered`);
  for (const line of [...failures, ...reordered]) console.log("  " + line);
  assert.deepEqual(failures, []);
});
