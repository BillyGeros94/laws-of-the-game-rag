// Every call the back end can return has its own drawing, and the drawings name only calls the back end knows.
import { test } from "node:test";
import assert from "node:assert/strict";
import { FAMILIES } from "../../functions/_lib/calls.js";
import { SCENES, sceneFor } from "../../web/assets/pitch.js";

test("every family has a scene set, and no scene set is unknown to the back end", () => {
  assert.deepEqual(Object.keys(SCENES).sort(), Object.keys(FAMILIES).sort());
});

for (const [family, f] of Object.entries(FAMILIES)) {
  test(`${family}: the drawn calls are exactly the allowed calls`, () => {
    assert.deepEqual(Object.keys(SCENES[family].calls).sort(), [...f.calls].sort());
  });

  for (const call of f.calls) {
    test(`${family} / ${call}: a complete drawing`, () => {
      const s = sceneFor({ family, call });
      assert.ok(s, "no scene");
      assert.ok(typeof s.svg === "string" && s.svg.length > 50, "empty drawing");
      assert.ok(Array.isArray(s.labels) && s.labels.length > 0, "no labels");
      assert.ok(typeof s.says === "string" && s.says.length > 20, "no description for screen readers");
      if (s.law != null) assert.ok(f.laws.includes(s.law) || family === "restart" || family === "goal", `law ${s.law} not a ${family} law`);
      for (const l of s.labels) assert.ok(l.text && Number.isFinite(l.x) && Number.isFinite(l.y), `bad label ${JSON.stringify(l)}`);
    });
  }

  test(`${family}: "it depends" has its shared drawing`, () => {
    const s = sceneFor({ family, depends: true, outcomes: f.calls.slice(0, 2) });
    assert.ok(s && s.svg.length > 50, "no shared scene");
  });
}

test("no call, an unknown family or an unknown call draws nothing", () => {
  assert.equal(sceneFor(null), null);
  assert.equal(sceneFor({ family: "none" }), null);
  assert.equal(sceneFor({ family: "weather", call: "Rain" }), null);
  assert.equal(sceneFor({ family: "offside", call: "Goal" }), null);
});
