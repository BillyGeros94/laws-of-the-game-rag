// The call test set (data/eval/calls.csv) checked against the index: every expected call is on the
// list, and every Laws quote behind it really is, word for word, on the page given, in a Law that
// can make that call. No model involved.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { FAMILIES, quoteIn } from "../../functions/_lib/calls.js";

export function parseCsv(text) {
  const rows = [];
  let row = [], field = "", quoted = false;
  text = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(field); field = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field); field = "";
      if (row.some((f) => f !== "")) rows.push(row);
      row = [];
    } else field += ch;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  const [head, ...body] = rows;
  return body.map((r) => Object.fromEntries(head.map((h, k) => [h, r[k] ?? ""])));
}

const rows = parseCsv(readFileSync(new URL("../../data/eval/calls.csv", import.meta.url), "utf-8"));
const chunks = JSON.parse(readFileSync(new URL("../../functions/_data/chunks.json", import.meta.url), "utf-8"));
const lawOf = (section) => { const m = /^Law (\d{1,2})\b/.exec(section || ""); return m ? Number(m[1]) : null; };

export function expectedCalls(row) {
  const e = row.expected_call;
  return e.startsWith("depends: ") ? e.slice(9).split(" / ") : [e];
}

test("the set has its shape", () => {
  assert.ok(rows.length >= 60, `${rows.length} rows`);
  assert.equal(new Set(rows.map((r) => r.id)).size, rows.length, "ids are unique");
  for (const r of rows) assert.ok(["dev", "held_out"].includes(r.set), `${r.id}: set ${r.set}`);
  const per = {};
  for (const r of rows) per[r.family] = (per[r.family] || 0) + 1;
  for (const f of Object.keys(FAMILIES)) assert.ok((per[f] || 0) >= 4, `${f}: only ${per[f] || 0} questions`);
  assert.ok(rows.filter((r) => r.expected_call.startsWith("depends: ")).length >= 3, "'it depends' cases");
  assert.ok(rows.filter((r) => r.family === "refuse").length >= 4, "questions it must refuse");
});

test("every expected call is on its family's list", () => {
  for (const r of rows) {
    if (r.family === "none" || r.family === "refuse") { assert.equal(r.expected_call, r.family, r.id); continue; }
    assert.ok(Object.hasOwn(FAMILIES, r.family), `${r.id}: family ${r.family}`);
    const calls = [...expectedCalls(r), ...(r.accept ? r.accept.split("|") : [])];
    for (const c of calls) assert.ok(FAMILIES[r.family].calls.includes(c), `${r.id}: "${c}" is not a ${r.family} call`);
  }
});

test("every Laws quote is in the index, on its page, in a Law that can make the call", () => {
  const problems = [];
  for (const r of rows.filter((x) => FAMILIES[x.family])) {
    if (!r.law_quote) { problems.push(`${r.id}: no Laws quote`); continue; }
    const page = Number(r.law_page);
    const homes = chunks.filter((c) => quoteIn(r.law_quote, c.text));
    if (!homes.length) { problems.push(`${r.id}: quote not found in any passage: "${r.law_quote}"`); continue; }
    const onPage = homes.filter((c) => Number(c.page_start) <= page && page <= Number(c.page_end || c.page_start));
    if (!onPage.length) { problems.push(`${r.id}: quote is on p.${homes.map((c) => `${c.page_start}-${c.page_end}`).join(",")}, not p.${page}`); continue; }
    const fits = onPage.some((c) => lawOf(c.section) === null || FAMILIES[r.family].laws.includes(lawOf(c.section)));
    if (!fits) problems.push(`${r.id}: a ${r.family} call cannot rest on ${onPage[0].section}`);
  }
  assert.deepEqual(problems, []);
});
