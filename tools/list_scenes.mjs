// Writes tools/scenes.json: for each Law, the calls drawn by web/assets/pitch.js whose scene belongs to it.
// tools/build_pages.py reads it for the Laws pages. Run from the repository root after changing a scene:
//     node tools/list_scenes.mjs
import { writeFileSync } from "node:fs";
import { scenesForLaw } from "../web/assets/pitch.js";
import { factsForLaw } from "../web/assets/facts.js";
import { FAMILY_LABEL } from "../web/assets/render.js";

const out = {};
for (let n = 1; n <= 17; n++) {
  const list = scenesForLaw(n).map(({ family, call }) => ({
    family, call, label: (FAMILY_LABEL[family] || family).replace(/\s*·\s*Law \d+$/, ""),
  }));
  list.push(...factsForLaw(n).map((name) => ({ family: "fact", call: name, label: "The Law" })));
  if (list.length) out[n] = list;
}
writeFileSync(new URL("./scenes.json", import.meta.url), JSON.stringify(out, null, 1) + "\n");
console.log(Object.entries(out).map(([n, l]) => `Law ${n}: ${l.length}`).join(", "));
