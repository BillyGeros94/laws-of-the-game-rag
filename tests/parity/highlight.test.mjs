// web/assets/highlight.js gives exactly what src/highlight.py gives (fixtures from make_highlight_fixtures.py).
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { claims, marked, segments, views, words } from "../../web/assets/highlight.js";

const file = new URL("./highlight_fixtures.json", import.meta.url);
const fixtures = existsSync(file) ? JSON.parse(readFileSync(file, "utf-8")) : null;

test("highlight.js matches highlight.py on every case", { skip: !fixtures && "run make_highlight_fixtures.py first" }, () => {
  const cases = fixtures.slice(0, -1);
  let n = 0;
  for (const [k, c] of cases.entries()) {
    const cl = claims(c.answer);
    assert.deepEqual(Object.fromEntries([...cl].map(([key, v]) => [String(key), v])), c.claims, `case ${k}: claims`);
    c.passages.forEach((text, j) => {
      const want = c.results[j];
      const claimList = cl.get(j + 1) || [];
      const lines = segments(text);
      assert.deepEqual(lines, want.segments, `case ${k}.${j}: segments`);
      assert.deepEqual(marked(lines, claimList), want.marked, `case ${k}.${j}: marked`);
      const v = views(text, claimList);
      assert.deepEqual([v.short, v.full, v.cutTop, v.cutEnd], [want.short, want.full, want.cut_top, want.cut_end], `case ${k}.${j}: views`);
      n++;
    });
  }
  assert.ok(n > 600, `${n} passages compared`);
});

test("words() matches", { skip: !fixtures && "no fixtures" }, () => {
  for (const [text, want] of fixtures.at(-1).words) assert.deepEqual([...words(text)].sort(), want, text);
});
