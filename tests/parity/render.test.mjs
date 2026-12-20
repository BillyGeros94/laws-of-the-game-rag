// The answer renderer (web/assets/render.js): safe HTML, citations, verified-quote marks, cards.
import { test } from "node:test";
import assert from "node:assert/strict";
import { renderAnswer, cardOf, escapeHtml } from "../../web/assets/render.js";

test("model text is escaped, never run", () => {
  const html = renderAnswer('<img src=x onerror="alert(1)"> **bold** & more', { sources: 0 });
  assert.ok(!html.includes("<img"));
  assert.ok(html.includes("&lt;img"));
  assert.ok(html.includes("<strong>bold</strong>"));
  assert.equal(escapeHtml(`"'<>&`), "&quot;&#39;&lt;&gt;&amp;");
});

test("citations link to real sources only", () => {
  const html = renderAnswer("Offside [1] and more [3].", { sources: 2 });
  assert.match(html, /<a class="cite" href="#src-1" data-src="1"[^>]*>1<\/a>/);
  assert.ok(!html.includes('href="#src-3"'));
  assert.ok(html.includes("[3]"));
});

test("a verified quote span becomes a mark tied to its source", () => {
  const answer = "The Law says “a player is not in an offside position if level” [1].";
  const start = answer.indexOf("a player"), end = answer.indexOf(" if level") + " if level".length;
  const html = renderAnswer(answer, { spans: [{ start, end, source: 1 }], sources: 1 });
  assert.match(html, /<mark class="q" data-src="1">a player is not in an offside position if level<\/mark>/);
  assert.ok(!/[\uE000-\uE002]/.test(html));
});

test("lists, headings and tables", () => {
  const html = renderAnswer("### Decision\n\n- one\n- two\n\n| a | b |\n|---|---|\n| 1 | 2 |", { sources: 0 });
  assert.match(html, /<h[34]>Decision<\/h[34]>/);
  assert.match(html, /<ul>\s*<li>one<\/li>\s*<li>two<\/li>\s*<\/ul>/);
  assert.match(html, /<table>/);
  assert.match(html, /<td>2<\/td>/);
});

test("cards only for the card families", () => {
  assert.equal(cardOf("cards", "Yellow"), "y");
  assert.equal(cardOf("dogso", "Red"), "r");
  assert.equal(cardOf("cards", "Second yellow, then red"), "pair");
  assert.equal(cardOf("dogso", "No card"), "none");
  assert.equal(cardOf("offside", "Offside"), null);
  assert.equal(cardOf("penalty", "Yellow"), null);
});

test("underscores make bold only at word edges, as in CommonMark", () => {
  const html = renderAnswer("a __rule__ b, but window.__y and snake__case__name stay as they are", { sources: 0 });
  assert.ok(html.includes("<strong>rule</strong>"));
  assert.ok(html.includes("window.__y") && html.includes("snake__case__name"));
});
