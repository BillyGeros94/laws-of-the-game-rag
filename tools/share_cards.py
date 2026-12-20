"""Draw the link-preview images (1200x630) shown when a page of the site is shared.

Writes web/assets/share/<card>.png: home, answer (every /a/<id> link; the question and the call go in
the link's title, filled in by functions/a/[id].js), laws (the Laws pages) and how. Run again only
when the design or the wording changes.

Needs Playwright (pip install playwright, then playwright install chromium, or pass
--channel msedge to use an installed Edge). Run from the repository root:
    python tools/share_cards.py
"""
import argparse
import html
from pathlib import Path

from playwright.sync_api import sync_playwright

WEB = Path("web")
OUT = WEB / "assets" / "share"
FONTS = (WEB / "assets" / "fonts").resolve().as_uri()
PINK = "#ff8ad8"
# The site's logo (web/favicon.svg): a pink quote mark, because every answer quotes the Laws.
MARK = (WEB / "favicon.svg").read_text(encoding="utf-8").strip()

CARDS = {
    "home": ("Ask the", "rulebook.", "IFAB Laws of the Game 2026/27<br>every answer quotes the Laws, or says it can't", "pitch"),
    "answer": ("The call,", "from the Laws.", "the answer quotes the Laws of the Game 2026/27<br>and marks the exact lines it used", "cards"),
    "laws": ("The 17", "Laws.", "each Law in plain words, its calls drawn<br>and the text the answers are built from", "grid"),
    "how": ("Four steps.", "Every time.", "search · grade · answer · check<br>and when the Laws don't say, it says so", "steps"),
}

CSS = """
@font-face { font-family: "Mona Sans"; src: url("FONTS/mona-sans.woff2") format("woff2"); font-weight: 200 900; font-stretch: 75% 125%; }
@font-face { font-family: "Martian Mono"; src: url("FONTS/martian-mono.woff2") format("woff2"); font-weight: 400 500; }
* { box-sizing: border-box; margin: 0; padding: 0; }
.card { width: 1200px; height: 630px; position: relative; overflow: hidden; background: #0c0c10; color: #f3f3f7; padding: 56px 64px; }
.top { display: flex; justify-content: space-between; align-items: center; font: 400 17px/1 "Martian Mono"; letter-spacing: .04em; text-transform: uppercase; color: #8b8b98; }
.brand { display: flex; align-items: center; gap: 16px; font: 800 26px/1 "Mona Sans"; font-stretch: 112%; color: #f3f3f7; letter-spacing: -.01em; text-transform: uppercase; }
.brand svg { width: 34px; height: 34px; display: block; }
h1 { font-family: "Mona Sans"; font-weight: 850; font-stretch: 78%; font-size: 150px; line-height: .86; text-transform: uppercase;
     letter-spacing: -.01em; margin-top: 70px; white-space: nowrap; display: inline-block; }
.lede { position: absolute; left: 64px; bottom: 56px; font: 400 19px/1.6 "Martian Mono"; color: #c9c9d3; }
.deco { position: absolute; right: 64px; top: 150px; }
.pitch { width: 470px; height: 304px; border-radius: 16px; border: 1px solid rgba(255,255,255,.12); background:
  repeating-linear-gradient(90deg, rgba(255,255,255,.03) 0 9.5%, transparent 9.5% 19%), #15151b; overflow: hidden; }
.pitch svg { width: 100%; height: 100%; display: block; }
.cards { width: 380px; height: 300px; }
.cards i { position: absolute; width: 150px; height: 210px; border-radius: 12px; display: block; box-shadow: 10px 14px 0 rgba(243,243,247,.08); }
.cards .y { left: 40px; top: 40px; background: #ffd23f; transform: rotate(-10deg); }
.cards .r { left: 180px; top: 60px; background: #ff4d5e; transform: rotate(9deg); }
.grid { display: grid; grid-template-columns: repeat(6, 70px); gap: 10px; }
.grid b { height: 70px; border-radius: 12px; background: #15151b; border: 1px solid rgba(255,255,255,.1); display: grid; place-items: center;
  font: 900 34px/1 "Mona Sans"; font-stretch: 75%; color: #f3f3f7; }
.grid b.on { border-color: PINK; }
.steps { display: grid; gap: 14px; width: 330px; }
.steps div { display: flex; align-items: center; gap: 16px; border: 1px solid rgba(255,255,255,.1); background: #15151b; border-radius: 14px;
  padding: 18px 20px; font: 400 18px/1 "Martian Mono"; text-transform: uppercase; color: #c9c9d3; }
.steps div::before { content: ""; width: 12px; height: 12px; border-radius: 50%; background: PINK; }
""".replace("FONTS", FONTS).replace("PINK", PINK)

LINE = 'fill="none" stroke="#f3f3f7" stroke-opacity=".45" stroke-width=".35"'
PITCH = f"""<svg viewBox="0 0 105 68"><g {LINE}>
<rect x="1" y="1" width="103" height="66" rx="1"/><path d="M52.5 1v66"/><circle cx="52.5" cy="34" r="9.15"/>
<rect x="1" y="13.85" width="16.5" height="40.3"/><rect x="87.5" y="13.85" width="16.5" height="40.3"/>
<rect x="1" y="24.85" width="5.5" height="18.3"/><rect x="98.5" y="24.85" width="5.5" height="18.3"/></g>
<path d="M80 3v62" stroke="{PINK}" stroke-width=".5" stroke-dasharray="1.4 .9"/>
<path d="M58 40 L82.5 29.5" fill="none" stroke="#f3f3f7" stroke-opacity=".45" stroke-width=".35" stroke-dasharray="1 1"/>
<circle cx="58" cy="40" r="1.7" fill="#f3f3f7"/><circle cx="66" cy="50" r="1.7" fill="#f3f3f7"/>
<circle cx="80" cy="20" r="1.7" fill="#15151b" stroke="#f3f3f7" stroke-opacity=".75" stroke-width=".45"/>
<circle cx="74" cy="44" r="1.7" fill="#15151b" stroke="#f3f3f7" stroke-opacity=".75" stroke-width=".45"/>
<circle cx="97" cy="34" r="1.7" fill="#15151b" stroke="#f3f3f7" stroke-opacity=".75" stroke-width=".45"/>
<circle cx="82.5" cy="29.5" r="1.7" fill="{PINK}"/></svg>"""


def deco(kind):
    if kind == "pitch":
        return f'<div class="deco pitch">{PITCH}</div>'
    if kind == "cards":
        return '<div class="deco cards"><i class="y"></i><i class="r"></i></div>'
    if kind == "grid":
        return '<div class="deco grid">' + "".join(f'<b{" class=on" if n == 11 else ""}>{n}</b>' for n in range(1, 18)) + "</div>"
    return '<div class="deco steps">' + "".join(f"<div>0{i} · {s}</div>" for i, s in enumerate(("Search", "Grade", "Answer", "Check"), 1)) + "</div>"


def card(key, line1, line2, lede, kind):
    e = html.escape
    return (f'<div class="card" id="{key}"><div class="top"><span class="brand">{MARK}Laws of the Game</span><span>IFAB 2026/27</span></div>'
            f'<h1>{e(line1)}<br>{e(line2)}</h1>{deco(kind)}<p class="lede">{lede}</p></div>')


FIT = """
for (const el of document.querySelectorAll("h1")) {
  const deco = el.parentElement.querySelector(".deco");
  const max = deco.offsetLeft - 40 - 64;
  let size = parseFloat(getComputedStyle(el).fontSize);
  while (el.getBoundingClientRect().width > max && size > 60) { size -= 4; el.style.fontSize = size + "px"; }
}
"""


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--channel", help="browser channel, e.g. msedge (default: Playwright's Chromium)")
    args = parser.parse_args()
    doc = (f"<!DOCTYPE html><html><head><meta charset='utf-8'><style>{CSS}</style></head><body>"
           f"{''.join(card(k, *v) for k, v in CARDS.items())}</body></html>")
    OUT.mkdir(parents=True, exist_ok=True)
    page_file = OUT / "_cards.html"
    page_file.write_text(doc, encoding="utf-8")
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(channel=args.channel) if args.channel else p.chromium.launch()
            page = browser.new_page(viewport={"width": 1200, "height": 630})
            page.goto(page_file.resolve().as_uri())
            page.evaluate("document.fonts.ready.then(() => document.fonts.size)")
            page.wait_for_timeout(300)
            page.evaluate(FIT)
            for key in CARDS:
                page.locator(f"#{key}").screenshot(path=str(OUT / f"{key}.png"))
            browser.close()
    finally:
        page_file.unlink(missing_ok=True)
    print(f"{len(CARDS)} cards written to {OUT}")


if __name__ == "__main__":
    main()
