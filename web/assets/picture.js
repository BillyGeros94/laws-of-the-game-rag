// The answer as a picture to share: the question, the call, its drawing and the Law's words. Drawn on a canvas on the
// reader's own device, in the theme they are using; nothing is sent anywhere.
import { FAMILY_LABEL, cardOf } from "./render.js";
import { LINES } from "./pitch.js";

const W = 1080, PAD = 72, IN = W - PAD * 2;
const MARK = document.querySelector(".brand .mark");
const INLINE = ["fill", "fill-opacity", "stroke", "stroke-opacity", "stroke-width", "stroke-linecap", "stroke-linejoin", "stroke-dasharray", "transform", "transform-box", "transform-origin"];

function image(svg) {
  return new Promise((ok, no) => {
    const img = new Image();
    img.onload = () => ok(img); img.onerror = no;
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(svg));
  });
}
// the finished drawing, without its animation and with its colours written into it
async function still(scene, w, h) {
  const [vx, vy, vw, vh] = scene.view || [0, 0, 105, 68];
  const box = document.createElement("div");
  box.className = "scene still"; box.setAttribute("aria-hidden", "true");
  box.style.setProperty("--z", String(105 / vw));
  box.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vx} ${vy} ${vw} ${vh}" width="${w}" height="${h}">${scene.plain ? "" : `<g>${LINES}</g>`}<g>${scene.svg}</g></svg>`;
  document.body.append(box);
  try {
    const svg = box.firstElementChild;
    for (const el of svg.querySelectorAll("*")) {
      const css = getComputedStyle(el), drawn = el.hasAttribute("pathLength");   // a line that draws itself: show it whole
      const style = INLINE.filter((k) => !(drawn && k === "stroke-dasharray") && css.getPropertyValue(k)).map((k) => `${k}:${css.getPropertyValue(k)}`).join(";");
      el.removeAttribute("class"); el.setAttribute("style", style);
    }
    return await image(svg);
  } finally { box.remove(); }
}

const FONT = { disp: '"Mona Sans", sans-serif', text: '"Hanken Grotesk", sans-serif', mono: '"Martian Mono", monospace' };
const theme = () => { const css = getComputedStyle(document.documentElement); return (k) => css.getPropertyValue(k).trim(); };
const ready = () => Promise.all([`850 condensed 100px ${FONT.disp}`, `800 32px ${FONT.disp}`, `600 40px ${FONT.text}`, `500 20px ${FONT.mono}`].map((f) => document.fonts.load(f)));
const png = (canvas) => new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error("no picture"))), "image/png"));
async function header(c, put, v) {   // the logo and the name, at the top of every picture
  if (MARK) { const m = MARK.cloneNode(true); m.setAttribute("xmlns", "http://www.w3.org/2000/svg"); m.setAttribute("width", 44); m.setAttribute("height", 44); c.drawImage(await image(m), PAD, PAD, 44, 44); }
  put("LAWS OF THE GAME", PAD + 60, PAD + 32, `800 27px ${FONT.disp}`, v("--ink"));
}

// The referee game's score: how many were right and in which order, never which situations they were.
export async function scorePicture(marks) {
  const v = theme(), canvas = document.createElement("canvas"), c = canvas.getContext("2d");
  await ready();
  const H = 1080; canvas.width = W; canvas.height = H;
  c.fillStyle = v("--bg"); c.fillRect(0, 0, W, H);
  const put = (text, x, y, f, colour, align = "left") => { c.font = f; c.fillStyle = colour; c.textAlign = align; c.fillText(text, x, y); return c.measureText(text).width; };
  await header(c, put, v);
  const right = marks.filter(Boolean).length;
  put("YOU'RE THE REFEREE", PAD, 262, `500 22px ${FONT.mono}`, v("--accent"));
  const wide = put(String(right), PAD - 8, 640, `850 condensed 460px ${FONT.disp}`, v("--ink"));
  put("OUT OF", PAD + wide + 36, 452, `850 condensed 96px ${FONT.disp}`, v("--muted"));
  put(String(marks.length), PAD + wide + 36, 640, `850 condensed 220px ${FONT.disp}`, v("--muted"));
  const gap = 24, size = (IN - gap * (marks.length - 1)) / marks.length;
  marks.forEach((ok, i) => {
    const x = PAD + i * (size + gap), y = 716;
    c.beginPath(); c.roundRect(x, y, size, 104, 20);
    if (ok) { c.fillStyle = v("--accent"); c.fill(); } else { c.strokeStyle = v("--line2"); c.lineWidth = 3; c.stroke(); }
    c.beginPath(); c.lineWidth = 9; c.lineCap = "round"; c.lineJoin = "round"; c.strokeStyle = v(ok ? "--on-accent" : "--muted");
    const cx = x + size / 2, cy = y + 52;
    if (ok) { c.moveTo(cx - 22, cy + 2); c.lineTo(cx - 6, cy + 18); c.lineTo(cx + 24, cy - 18); }
    else { c.moveTo(cx - 17, cy - 17); c.lineTo(cx + 17, cy + 17); c.moveTo(cx + 17, cy - 17); c.lineTo(cx - 17, cy + 17); }
    c.stroke();
  });
  put("Can you beat it?", PAD, 916, `600 42px ${FONT.text}`, v("--ink"));
  put("ASK-THE-LAWS.PAGES.DEV/REFEREE", PAD, 1000, `500 20px ${FONT.mono}`, v("--ink2"));
  return png(canvas);
}

export async function sharePicture({ question, call, scene, name }) {
  const v = theme(), font = FONT;
  await ready();
  const canvas = document.createElement("canvas"), c = canvas.getContext("2d");

  const lines = (text, f, width, max) => {
    c.font = f;
    const out = []; let row = "";
    for (const word of text.replace(/\s+/g, " ").trim().split(" ")) {
      const next = row ? `${row} ${word}` : word;
      if (c.measureText(next).width <= width || !row) row = next; else { out.push(row); row = word; }
    }
    out.push(row);
    if (out.length <= max) return out;
    let last = out[max - 1];
    while (c.measureText(last + " …").width > width && last.includes(" ")) last = last.slice(0, last.lastIndexOf(" "));
    return [...out.slice(0, max - 1), last + " …"];
  };
  const fit = (text, make, size, width, least) => { while (size > least && (c.font = make(size), c.measureText(text).width > width)) size -= 2; return size; };

  // measure first: the picture is as tall as what it holds
  const ask = `600 ${question.length > 150 ? 34 : 42}px ${font.text}`, askH = question.length > 150 ? 44 : 53;
  const asked = lines(question, ask, IN, 7);
  const outcomes = call.depends ? call.depends : [call];
  const big = (s) => `850 condensed ${s}px ${font.disp}`;
  const rows = outcomes.map((o) => {
    const card = cardOf(call.family, o.call), room = IN - (card ? (call.depends ? 74 : 104) : 0), text = o.call.toUpperCase();
    return { text, card, size: fit(text, big, call.depends ? 72 : 118, room, 44),
      when: o.condition ? lines("If " + o.condition.replace(/^if\s+/i, ""), `500 28px ${font.text}`, IN, 2) : [] };
  });
  const quote = call.depends ? null : call.quote;
  const quoteF = `500 30px ${font.text}`, quoted = quote ? lines(`“${quote}”`, quoteF, IN - 34, 4) : [];
  const pitchH = scene ? Math.round(IN * 68 / 105) : 0;
  let H = PAD + 44 + 52 + asked.length * askH + 34 + 24 + 14;
  for (const r of rows) H += r.size + 14 + r.when.length * 38 + (call.depends ? 18 : 0);
  H += (scene ? 30 + pitchH : 0) + (quoted.length ? 38 + quoted.length * 42 : 0) + 44 + 1 + 34 + 20 + PAD - 16;
  canvas.width = W; canvas.height = Math.round(H);

  c.fillStyle = v("--bg"); c.fillRect(0, 0, W, H);
  c.textBaseline = "alphabetic";
  const put = (text, x, y, f, colour, align = "left") => { c.font = f; c.fillStyle = colour; c.textAlign = align; c.fillText(text, x, y); };
  const mono = (s) => `500 ${s}px ${font.mono}`;
  let y = PAD;
  await header(c, put, v);
  put("IFAB 2026/27", W - PAD, y + 30, mono(18), v("--muted"), "right");
  y += 44 + 52;
  for (const row of asked) { put(row, PAD, y + askH * .72, ask, v("--ink")); y += askH; }
  y += 34;
  put(`${call.depends ? "IT DEPENDS" : "THE CALL"} · ${FAMILY_LABEL[call.family].toUpperCase()}`, PAD, y + 20, mono(18), v("--accent"));
  y += 24 + 14;
  for (const r of rows) {
    let x = PAD;
    if (r.card) {   // the card held up, as on the page
      const h = r.size * .74, w = h * .72, one = (kind, dx) => {
        c.save(); c.translate(x + dx + w / 2, y + r.size * .52); c.rotate(-.14); c.beginPath(); c.roundRect(-w / 2, -h / 2, w, h, 6);
        if (kind === "none") { c.strokeStyle = v("--ink2"); c.lineWidth = 3; c.setLineDash([8, 6]); c.stroke(); } else { c.fillStyle = v(kind === "r" ? "--red" : "--yellow"); c.fill(); }
        c.restore();
      };
      if (r.card === "pair") { one("y", 0); one("r", 14); } else one(r.card, 0);
      x += w + (r.card === "pair" ? 40 : 26);
    }
    put(r.text, x, y + r.size * .87, big(r.size), v("--ink"));
    y += r.size + 14;
    for (const row of r.when) { put(row, PAD, y + 26, `500 28px ${font.text}`, v("--ink2")); y += 38; }
    if (call.depends) y += 18;
  }
  if (scene) {
    y += 30;
    const s = IN / 440;   // label sizes, from a scene 440 px wide on the page
    c.save(); c.beginPath(); c.roundRect(PAD, y, IN, pitchH, 28); c.clip();
    c.fillStyle = v("--soft"); c.fillRect(PAD, y, IN, pitchH);
    c.globalAlpha = .03; c.fillStyle = v("--ink"); for (let i = 0; i < 6; i++) c.fillRect(PAD + i * IN * .19, y, IN * .095, pitchH); c.globalAlpha = 1;
    c.drawImage(await still(scene, IN, pitchH), PAD, y, IN, pitchH);
    const tag = (text, x, top, f, colour, edge, padX, h) => {
      c.font = f; const w = c.measureText(text).width + padX * 2;
      return { w, draw: (left) => { c.beginPath(); c.roundRect(left, top, w, h, 5 * s); c.fillStyle = v("--bg"); c.fill(); c.lineWidth = 2; c.strokeStyle = edge; c.stroke(); put(text, left + padX, top + h * .68, f, colour); } };
    };
    const [vx, vy, vw, vh] = scene.view || [0, 0, 105, 68];
    for (const l of scene.labels) {
      const fx = (l.x - vx) / vw, fy = (l.y - vy) / vh, key = /\bkey\b/.test(l.cls), h = 18 * s;
      const top = y + fy * pitchH - (/\bbelow\b/.test(l.cls) ? 0 : h);
      const t = tag(l.text.toUpperCase(), 0, top, mono(9.5 * s), v(key ? "--ink" : "--ink2"), v(key ? "--accent" : "--line2"), 6 * s, h);
      const mid = /\bmid\b/.test(l.cls), x = PAD + fx * IN;
      t.draw(!mid && (fx > .67 || /\bend\b/.test(l.cls)) ? x - t.w + 8 * s : !mid && fx < .33 ? x - 8 * s : x - t.w / 2);
    }
    const n = tag(name.toUpperCase(), 0, y + pitchH * .95 - 22 * s, mono(10 * s), v("--ink"), v("--line2"), 8 * s, 22 * s);
    n.draw(PAD + IN * .97 - n.w);
    c.restore();
    c.strokeStyle = v("--line2"); c.lineWidth = 2; c.beginPath(); c.roundRect(PAD, y, IN, pitchH, 28); c.stroke();
    y += pitchH;
  }
  if (quoted.length) {
    y += 38;
    c.fillStyle = v("--accent"); c.fillRect(PAD, y + 2, 6, quoted.length * 42 - 6);
    for (const row of quoted) { put(row, PAD + 34, y + 30, quoteF, v("--ink2")); y += 42; }
  }
  y += 44;
  c.fillStyle = v("--line2"); c.fillRect(PAD, y, IN, 1);
  y += 1 + 34;
  put(location.host.endsWith("vasilisgerontatis.com") ? location.host.toUpperCase() : "LAWS.VASILISGERONTATIS.COM", PAD, y + 16, mono(20), v("--ink"));
  put("NOT AN OFFICIAL IFAB SERVICE", W - PAD, y + 16, mono(15), v("--muted"), "right");
  return png(canvas);
}
