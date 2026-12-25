// Writes web/assets/situations.json from data/game/situations.csv: the referee game's situations, each with its
// ruling, the Law's words and the drawing that fits. Run from the repository root after changing the file:
//     node tools/build_game.mjs
// Only add rows at the end: a shared game names its situations by number.
import { readFileSync, writeFileSync } from "node:fs";
import { FAMILIES } from "../functions/_lib/calls.js";
import { factFor } from "../web/assets/facts.js";
import { sceneFor } from "../web/assets/pitch.js";

const text = readFileSync(new URL("../data/game/situations.csv", import.meta.url), "utf8");
const rows = []; let row = [], cell = "", quoted = false;
for (let i = 0; i < text.length; i++) {
  const c = text[i];
  if (quoted) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') quoted = false; else cell += c; }
  else if (c === '"') quoted = true;
  else if (c === ",") { row.push(cell); cell = ""; }
  else if (c === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
  else cell += c;
}
const [head, ...body] = rows;
const chunks = JSON.parse(readFileSync(new URL("../functions/_data/chunks.json", import.meta.url), "utf8"));
const all = chunks.map((_, i) => i + 1);
const out = body.map((r) => {
  const s = Object.fromEntries(head.map((h, i) => [h, r[i]]));
  if (!FAMILIES[s.family]?.calls.includes(s.call)) throw new Error(`${s.id}: ${s.call} is not a ${s.family} call`);
  const call = { family: s.family, call: s.call };
  const fact = factFor(chunks, all, s.question, call)?.name;
  if (!fact && !sceneFor(call)) throw new Error(`${s.id}: nothing to draw`);
  return { n: Number(s.id.slice(1)), family: s.family, call: s.call, booked: s.note === "booked" || undefined, scored: s.note === "scored" || undefined, q: s.question, quote: s.quote, why: s.why || undefined, law: Number(s.law), page: Number(s.page), fact };
});
writeFileSync(new URL("../web/assets/situations.json", import.meta.url), "[\n" + out.map((s) => JSON.stringify(s)).join(",\n") + "\n]\n");
console.log(`${out.length} situations`);
if (process.argv[2]) for (const s of out) if (s.fact) console.log(s.n, s.fact, "|", s.call, "|", s.q);
