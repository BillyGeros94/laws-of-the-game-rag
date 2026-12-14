"""The app's look: the referee's rulebook. The rulebook gives the structure (white printed pages, clause numbers in
the margin, a contents page, a thumb index of the 17 Laws); the referee gives the signals (a yellow card for an
answer, a red card for a refusal, the substitution board, the VAR check). Colours follow the theme chosen in
Streamlit's menu: each token is light-dark(light, dark), the same values as .streamlit/config.toml."""
import html

import streamlit as st

PALETTE = {
    "light": {"bg": "#ffffff", "ink": "#060606", "ink2": "#262626", "muted": "#5b5b5b", "soft": "#f1f1f1",
              "line": "rgba(0,0,0,.12)", "line2": "rgba(0,0,0,.32)"},
    "dark": {"bg": "#060606", "ink": "#ffffff", "ink2": "#d2d2d2", "muted": "#919191", "soft": "#121212",
             "line": "rgba(255,255,255,.13)", "line2": "rgba(255,255,255,.3)"},
}

FONTS = ("https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@600;700;800&family=Barlow:wght@400;500;600;700"
         "&family=Source+Serif+4:ital,opsz,wght@0,8..60,400;0,8..60,600;1,8..60,500&family=IBM+Plex+Mono:wght@500;600"
         "&family=Doto:wght@800&display=swap")

CSS = """
<style>
@import url('{fonts}');
:root { --bg: {bg}; --ink: {ink}; --ink2: {ink2}; --muted: {muted}; --soft: {soft}; --line: {line}; --line2: {line2};
  --paper: #ffffff; --pink: #0a0a0a; --pmuted: #555555; --pline: rgba(0,0,0,.14);
  --y: #ffd400; --r: #e5192b; --led: #3dff7a; --board: #000000;
  --cd: 'Barlow Condensed', 'Barlow', sans-serif; --mono: 'IBM Plex Mono', ui-monospace, monospace;
  --serif: 'Source Serif 4', Georgia, serif; }
.stApp, .stApp p, .stApp li, .stApp input, .stApp td, .stApp th { font-family: 'Barlow', system-ui, sans-serif; }
.stApp { background: var(--bg); }
.stApp .block-container, [data-testid="stMainBlockContainer"] { max-width: 1240px; padding: 0 94px 3rem 40px !important; }
[data-testid="stMainBlockContainer"] > div > [data-testid="stVerticalBlock"] { gap: 0; }
/* Streamlit's header is invisible but lies over the page: let clicks through, except on its own buttons */
header[data-testid="stHeader"] { background: transparent; pointer-events: none; }
header[data-testid="stHeader"] * { pointer-events: none; }
header[data-testid="stHeader"] button, header[data-testid="stHeader"] a { pointer-events: auto; }
[data-testid="InputInstructions"] { display: none; }
.stApp :focus-visible { outline: 3px solid var(--y) !important; outline-offset: 2px; }
.mo { font-family: var(--mono); font-size: 12px; letter-spacing: .04em; text-transform: uppercase; color: var(--muted); }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }

/* ---- top bar (sticky) ---- */
[data-testid="stLayoutWrapper"]:has(> .st-key-topbar) { position: sticky; top: 0; z-index: 990; background: var(--bg); }
.st-key-topbar { border-bottom: 2px solid var(--ink); height: 62px; padding-right: 44px; flex-wrap: nowrap; gap: 20px; }
.brand { display: flex; align-items: center; gap: 14px; white-space: nowrap; }
.brand b { font: 800 22px/1 var(--cd); text-transform: uppercase; letter-spacing: .02em; color: var(--ink); }
.mark { position: relative; width: 26px; height: 26px; flex: none; }
.mark i { position: absolute; width: 15px; height: 21px; border-radius: 2px; }
.mark i:first-child { background: var(--r); left: 9px; top: 1px; transform: rotate(12deg); }
.mark i:last-child { background: var(--y); left: 1px; top: 3px; transform: rotate(-8deg); box-shadow: 1px 0 0 var(--bg); }
.st-key-nav { height: 62px; flex-wrap: nowrap; gap: 0; justify-content: flex-end; }
.st-key-nav .stButton button { height: 62px; min-height: 0; padding: 0 16px; border: 0; border-radius: 0; background: none;
  border-bottom: 4px solid transparent; margin-bottom: -2px; box-shadow: none; }
.st-key-nav .stButton button p { font: 700 16px/1 var(--cd); text-transform: uppercase; letter-spacing: .04em; color: var(--muted); }
.st-key-nav .stButton button:hover p { color: var(--ink); }
.st-key-nav .stButton button[kind="primary"] { border-bottom-color: var(--y); }
.st-key-nav .stButton button[kind="primary"] p { color: var(--ink); }

.st-key-jump { display: none; }   /* holds the one-off scroll script */
/* Streamlit Cloud's header buttons (Fork, GitHub; Share, star, edit for the owner) sat on the nav: only the ⋮ menu stays */
[data-testid="stToolbarActions"], [data-testid="stToolbar"] div:has(> [data-testid="stMainMenu"]) > :not([data-testid="stMainMenu"]) { display: none !important; }
/* ---- thumb index: the 17 Laws as tabs on the right edge ---- */
.st-key-thumb { position: fixed; right: 0; top: 64px; width: 54px; z-index: 980; gap: 0; background: var(--bg);
  border-left: 1px solid var(--line); }
.st-key-thumb .lbl { writing-mode: vertical-rl; transform: rotate(180deg); padding: 12px 0; margin: 0 auto; font-size: 10.5px; }
.st-key-thumb .stButton button { width: 53px; height: 36px; min-height: 0; padding: 0; border: 0; border-radius: 0;
  border-top: 1px solid var(--line); background: var(--bg); position: relative; }
.st-key-thumb .stButton button p { font: 700 17px/1 var(--cd); color: var(--muted); }
.st-key-thumb .stButton button:hover { background: var(--soft); }
.st-key-thumb .stButton button:hover p { color: var(--ink); }
.st-key-thumb .stButton button[kind="primary"] { background: var(--ink); }
.st-key-thumb .stButton button[kind="primary"] p { color: var(--bg); }
.st-key-thumb [class*="st-key-tab_c"] button::after { content: ""; position: absolute; right: 7px; top: 7px;
  width: 5px; height: 5px; background: var(--y); }

/* ---- home ---- */
.hero { padding: 70px 0 0; }
.stApp h1.disp { margin: 16px 0 0; padding: 0; font: 800 clamp(52px, 8.4vw, 124px)/.86 var(--cd); text-transform: uppercase; letter-spacing: -.01em; color: var(--ink); }
.stApp h1.disp .tail { display: block; color: var(--muted); }
.stApp p.lead { max-width: 620px; margin: 26px 0 0; font-size: 19px; line-height: 1.55; color: var(--ink2); }
.st-key-ask { margin-top: 34px; max-width: 900px; }
.st-key-ask [data-testid="stForm"] { border: 0; padding: 0; }
.st-key-ask [data-testid="stHorizontalBlock"] { gap: 0; align-items: stretch; flex-wrap: nowrap; }
.st-key-ask [data-baseweb="input"], .st-key-ask [data-testid="stTextInputRootElement"] { height: 64px; border: 2px solid var(--ink);
  border-right: 0; border-radius: 2px 0 0 2px; background: var(--bg); }
.st-key-ask input { font: 500 19px 'Barlow', sans-serif; color: var(--ink); padding-left: 20px; caret-color: var(--ink); }
.st-key-ask input::placeholder { color: var(--muted); opacity: 1; }
.st-key-ask .stFormSubmitButton button { height: 64px; width: 100%; border: 2px solid var(--ink); border-left: 0;
  border-radius: 0 2px 2px 0; background: var(--y); padding: 0 26px; }
.st-key-ask .stFormSubmitButton button p { font: 800 19px/1 var(--cd); text-transform: uppercase; letter-spacing: .04em;
  color: #060606 !important; white-space: nowrap; }
.st-key-ask .stFormSubmitButton button p::after { content: " \\2192"; }
.st-key-ask .stFormSubmitButton button:hover { background: #ffe033; }
.stApp p.hint { margin: 12px 0 0; font-size: 15px; color: var(--muted); }
.board { margin-top: 44px; background-color: var(--board); border: 1px solid #1d1d1d; border-radius: 2px; display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr)); background-image: radial-gradient(rgba(255,255,255,.07) 1px, transparent 1.2px);
  background-size: 7px 7px; }
.board > div { padding: 20px 22px 18px; border-left: 1px solid #1d1d1d; }
.board > div:first-child { border-left: 0; }
.board b { display: block; font: 800 clamp(34px, 3.6vw, 50px)/1 'Doto', var(--mono); color: var(--led);
  text-shadow: 0 0 14px rgba(61,255,122,.35); letter-spacing: .02em; }
.board > div > span { display: block; margin-top: 10px; font: 500 11.5px var(--mono); letter-spacing: .06em;
  text-transform: uppercase; color: #b9b9b9; }
.sec { padding: 64px 0 0; }
.sh { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: flex-end; gap: 6px 16px; padding-bottom: 12px;
  border-bottom: 2px solid var(--ink); margin-bottom: 18px; }
.sh h2 { margin: 0; padding: 0; font: 800 34px/1 var(--cd); text-transform: uppercase; letter-spacing: .01em; color: var(--ink); }
/* case cards and contents rows: HTML with an invisible full-size button over it */
[class*="st-key-case_"], [class*="st-key-law_"] { position: relative; gap: 0; }
[class*="st-key-case_"] > [class*="st-key-casebtn_"], [class*="st-key-law_"] > [class*="st-key-lawbtn_"] { position: absolute !important; inset: 0; z-index: 2; width: 100% !important; height: 100%; margin: 0; }
[class*="st-key-casebtn_"] .stButton, [class*="st-key-lawbtn_"] .stButton { width: 100%; height: 100%; }
[class*="st-key-case_"] .stButton button, [class*="st-key-law_"] .stButton button { width: 100%; height: 100%;
  background: transparent; border: 0; border-radius: 2px; box-shadow: none; }
[class*="st-key-case_"] .stButton button p, [class*="st-key-law_"] .stButton button p { opacity: 0; }
.case { display: flex; flex-direction: column; gap: 12px; padding: 18px 20px; border: 1px solid var(--line2); border-radius: 2px;
  min-height: 150px; height: 100%; }
[class*="st-key-case_"]:hover .case { border-color: var(--ink); background: var(--soft); }
.case .h { display: flex; justify-content: space-between; align-items: center; color: var(--muted); }
.case .q { font: 600 20px/1.3 'Barlow', sans-serif; color: var(--ink); }
.case .v { margin-top: auto; display: flex; align-items: center; gap: 8px; }
.mini { width: 11px; height: 15px; border-radius: 1.5px; background: var(--y); transform: rotate(-8deg); flex: none; }
.mini.red { background: var(--r); }
.st-key-cases [data-testid="stHorizontalBlock"] { gap: 12px; align-items: stretch; }
/* Streamlit pulls markdown up by 1rem (meant for a trailing <p>); the cards, rows and thumb label carry no <p> */
.st-key-thumb [data-testid="stMarkdownContainer"], [class*="st-key-case_"] [data-testid="stMarkdownContainer"],
[class*="st-key-law_"] [data-testid="stMarkdownContainer"] { margin-bottom: 0; }
/* equal-height cards in a row: stretch every wrapper between the column and the card */
.st-key-cases [data-testid="stColumn"] > *, .st-key-cases [data-testid="stColumn"] [data-testid="stLayoutWrapper"],
[class*="st-key-case_"], [class*="st-key-case_"] > [data-testid="stElementContainer"]:first-child,
[class*="st-key-case_"] > [data-testid="stElementContainer"]:first-child > *,
[class*="st-key-case_"] > [data-testid="stElementContainer"]:first-child > * > *,
[class*="st-key-case_"] [data-testid="stMarkdownContainer"] { height: 100%; }
.st-key-cases { gap: 12px; }
.law { display: grid; grid-template-columns: 62px auto 1fr auto; align-items: baseline; gap: 12px; padding: 12px 6px;
  border-bottom: 1px solid var(--line); }
[class*="st-key-law_"]:hover .law { background: var(--soft); }
.law.on { background: var(--soft); box-shadow: inset 3px 0 0 var(--y); }
.law .n { font: 800 26px/1 var(--cd); color: var(--ink); }
.law .nm { font: 500 19px/1.25 var(--serif); color: var(--ink); }
.law .dl { border-bottom: 2px dotted var(--line2); transform: translateY(-5px); }
.law .ex { background: var(--y); color: #060606; padding: 1px 5px; margin-left: 8px; }
.st-key-toc [data-testid="stHorizontalBlock"] { gap: 44px; flex-wrap: nowrap; }
.st-key-toc [data-testid="stColumn"] { width: calc(50% - 22px) !important; flex: 1 1 calc(50% - 22px) !important; min-width: 0 !important; }
.st-key-toc [data-testid="stColumn"] > div { gap: 0; }

/* ---- answer ---- */
.run { display: flex; align-items: center; gap: 12px; padding: 26px 0 12px; border-bottom: 2px solid var(--ink); }
.run .dl { flex: 1; border-bottom: 2px dotted var(--line2); }
.run .mo { color: var(--ink); }
.run .mo:last-child { white-space: nowrap; }
.run .dl { min-width: 16px; }
.st-key-back { margin-top: 14px; }
.st-key-back button { background: none; border: 0; padding: 0; min-height: 40px; box-shadow: none; }
.st-key-back button p { font: 500 12px var(--mono); letter-spacing: .04em; text-transform: uppercase; color: var(--muted); }
.st-key-back button p::before { content: "\\2190  "; }
.st-key-back button:hover p { color: var(--ink); }
.stApp h1.qh { margin: 6px 0 0; padding: 0; font: 800 clamp(34px, 4.2vw, 58px)/.95 var(--cd); text-transform: uppercase; max-width: 1000px; color: var(--ink); }
.stApp h1 [data-testid="stHeaderActionElements"], .stApp h2 [data-testid="stHeaderActionElements"] { display: none; }   /* no anchor-link icons */
.var { margin-top: 24px; display: flex; flex-wrap: wrap; align-items: stretch; background: var(--board); color: #fff;
  border-radius: 2px; border: 1px solid #1d1d1d; }
.var .k { display: flex; align-items: center; gap: 10px; padding: 12px 18px; font: 800 18px/1 var(--cd); letter-spacing: .06em;
  text-transform: uppercase; border-right: 1px solid #2a2a2a; min-width: 200px; }
.var .k i { width: 10px; height: 10px; background: var(--y); animation: blink .8s steps(2) infinite; }
.var .k.done i { background: var(--led); animation: none; box-shadow: 0 0 10px var(--led); }
.var .k.err i { background: var(--r); animation: none; }
.var ol { display: flex; flex-wrap: wrap; gap: 6px 24px; list-style: none; margin: 0; padding: 12px 18px; align-items: center; }
.var li { display: flex; align-items: center; gap: 8px; margin: 0; font: 500 12px var(--mono); letter-spacing: .04em;
  text-transform: uppercase; color: #6b6b6b; }
.var li i { width: 8px; height: 8px; border: 1.5px solid currentColor; }
.var li.done { color: #d6d6d6; } .var li.done i { background: var(--led); border-color: var(--led); }
.var li.now { color: #fff; } .var li.now i { border-color: var(--y); background: var(--y); animation: blink .8s steps(2) infinite; }
.var li b { color: #fff; font-weight: 600; }
@keyframes blink { 50% { opacity: .2; } }
.st-key-result { margin-top: 34px; }
.st-key-result > [data-testid="stHorizontalBlock"] { gap: 48px; }
.verdict { display: flex; align-items: center; gap: 18px; }
.bigcard { width: 40px; height: 56px; border-radius: 3px; background: var(--y); transform: rotate(-8deg); flex: none;
  box-shadow: inset 0 0 0 1px rgba(0,0,0,.15); }
.bigcard.red { background: var(--r); }
.verdict b { display: block; font: 800 40px/1 var(--cd); text-transform: uppercase; color: var(--ink); }
.st-key-body { margin-top: 24px; }
.st-key-body p, .st-key-body li { font-size: 19px; line-height: 1.62; color: var(--ink2); }
.st-key-body strong { color: var(--ink); font-weight: 700; }
.st-key-body table { font-size: 16px; }
.st-key-body th, .st-key-body td { border-color: var(--line2); color: var(--ink2); }
.cite { position: relative; display: inline-grid; place-items: center; min-width: 24px; height: 24px; padding: 0 6px; margin: 0 2px;
  vertical-align: 1px; background: var(--y); color: #060606 !important; font: 600 12px var(--mono); text-decoration: none !important;
  border-radius: 1px; line-height: 1; }
.cite:hover { background: #ffe033; }
.cite .tip { position: absolute; bottom: calc(100% + 8px); left: 50%; transform: translateX(-50%); white-space: nowrap;
  background: var(--ink); color: var(--bg); font: 500 11px var(--mono); letter-spacing: .04em; padding: 6px 9px; opacity: 0;
  pointer-events: none; transition: opacity .15s; z-index: 4; }
.cite:hover .tip, .cite:focus-visible .tip { opacity: 1; }
.foot2 { display: flex; flex-wrap: wrap; gap: 6px 20px; margin-top: 24px; padding-top: 14px; border-top: 1px solid var(--line); }
.stApp p.refp { margin: 18px 0 0; font-size: 19px; line-height: 1.55; color: var(--ink2); }
.notice { margin-top: 28px; padding: 18px 20px; border: 1px dashed var(--line2); border-left: 4px solid var(--r);
  border-radius: 2px; color: var(--ink2); font: 400 17px/1.5 'Barlow', sans-serif; }
.st-key-retry { margin-top: 14px; }
.st-key-retry .stButton button { height: 48px; padding: 0 22px; border: 2px solid var(--ink); border-radius: 2px; background: var(--y); }
.st-key-retry .stButton button p { font: 800 17px/1 var(--cd); text-transform: uppercase; letter-spacing: .04em; color: #060606 !important; }
.st-key-retry .stButton button:hover { background: #ffe033; }
/* the pages */
.sheets { display: flex; flex-direction: column; gap: 16px; }
.also { margin: 6px 0 0; }
.sheet { background: var(--paper); color: var(--pink); border-radius: 2px; padding: 20px 26px 18px; scroll-margin-top: 90px;
  box-shadow: 0 0 0 1px var(--pline); }
.sheet:target { box-shadow: 0 0 0 4px var(--y); }
.sheet.dim { background: #e9e9e9; }
.shd { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; padding-bottom: 10px; border-bottom: 1px solid var(--pink); }
.shd .mo { color: var(--pmuted); }
.shd .pg { font: 800 26px/1 var(--cd); color: var(--pink); }
.lawh { margin: 14px 0 2px; font: 800 22px/1.05 var(--cd); text-transform: uppercase; color: var(--pink); }
.stApp p.hd { margin: 0; font: italic 500 17px/1.35 var(--serif); color: #333; }
.txt { display: grid; grid-template-columns: 34px minmax(0, 1fr); gap: 4px; margin-top: 12px; }
.cl { font: 800 24px/1.1 var(--cd); color: var(--pink); }
.stApp p.ptx { margin: 0; font: 400 16px/1.62 var(--serif); color: #1d1d1d; }
.ptx mark { background: var(--y); color: #000; padding: 1px 2px; -webkit-box-decoration-break: clone; box-decoration-break: clone; }
.cut { color: #5f5f5f; }
.sheet .full { display: none; }
.sheet:has(details[open]) .short { display: none; }
.sheet:has(details[open]) .full { display: block; }
.sft { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; margin-top: 14px; padding-top: 12px; border-top: 1px solid var(--pline); }
.sn { display: inline-grid; place-items: center; min-width: 24px; height: 24px; padding: 0 6px; font: 600 12px var(--mono);
  border: 1.5px solid var(--pink); color: var(--pink); }
.sheet.cited .sn { background: var(--y); border-color: var(--y); }
.gr { display: inline-flex; gap: 3px; align-items: center; }
.gr .mo { color: var(--pmuted); margin-right: 4px; }
.gr i { width: 13px; height: 6px; background: #d4d4d4; }
.gr i.f { background: var(--pink); }
.trial { font: 600 11px var(--mono); text-transform: uppercase; letter-spacing: .05em; border: 1.5px dashed var(--pink); padding: 2px 6px; color: var(--pink); }
.sft details { margin-left: auto; }
.sft summary { list-style: none; cursor: pointer; }
.sft summary::-webkit-details-marker { display: none; }
.sft summary, .sft a { font: 500 12px var(--mono); letter-spacing: .04em; text-transform: uppercase; color: var(--pmuted) !important;
  text-decoration: none !important; min-height: 32px; display: inline-flex; align-items: center; }
.sft summary:hover, .sft a:hover { color: var(--pink) !important; }
.sft details[open] summary .more { display: none; }
.sft details:not([open]) summary .less { display: none; }

/* ---- method ---- */
.lawsheet { margin-top: 0; }
.steps { display: grid; grid-template-columns: 34px minmax(0, 1fr); gap: 14px 4px; margin-top: 16px; }
.steps h3 { margin: 0; padding: 0; font: 800 20px/1.1 var(--cd); text-transform: uppercase; color: var(--pink); }
.steps p { margin: 4px 0 0; font: 400 16px/1.6 var(--serif); color: #1d1d1d; }
.steps mark { background: var(--y); color: #000; padding: 1px 2px; }
.bars { display: flex; flex-direction: column; gap: 14px; max-width: 760px; }
.bl { display: grid; grid-template-columns: 110px 1fr 60px; gap: 14px; align-items: center; }
.trk { height: 26px; background: var(--soft); }
.fl { height: 100%; background: var(--muted); border-radius: 0 2px 2px 0; }
.fl.y { background: var(--y); }
.bl .v { font: 600 15px var(--mono); color: var(--ink); }
.notes { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); column-gap: 44px; margin: 0; padding: 0; list-style: none; }
.notes li { display: grid; grid-template-columns: 34px 1fr; padding: 14px 0; margin: 0; border-bottom: 1px solid var(--line);
  color: var(--ink2); font-size: 16.5px; }
.notes li span { font: 800 20px/1.2 var(--cd); color: var(--ink); }
.notes b { color: var(--ink); }
.end { margin-top: 80px; padding: 20px 0 34px; border-top: 2px solid var(--ink); display: flex; flex-wrap: wrap; gap: 8px 28px;
  justify-content: space-between; }

/* ---- narrower screens ---- */
@media (max-width: 1000px) {
  .board { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .board > div:nth-child(3) { border-left: 0; }
  .board > div:nth-child(n+3) { border-top: 1px solid #1d1d1d; }
}
@media (max-width: 760px) {
  .stApp .block-container, [data-testid="stMainBlockContainer"] { padding: 0 16px 3rem !important; }
  .st-key-topbar { gap: 8px; padding-right: 40px; height: 56px; }
  .brand { gap: 10px; } .brand b { font-size: 17px; } .brand .yr { display: none; }
  .st-key-nav, .st-key-nav .stButton button { height: 56px; }
  .st-key-nav .stButton button { padding: 0 8px; }
  .st-key-nav .stButton button p { font-size: 14.5px; }
  .st-key-thumb { position: static; width: auto; flex-direction: row; flex-wrap: nowrap; overflow-x: auto; border-left: 0;
    border-bottom: 1px solid var(--line); scrollbar-width: none; }
  .st-key-thumb .lbl { display: none; }
  .st-key-thumb .stButton button { width: 40px; height: 40px; border-top: 0; border-right: 1px solid var(--line); }
  .st-key-thumb [data-testid="stElementContainer"] { width: auto !important; flex: none; }
  .hero { padding: 40px 0 0; }
  .stApp h1.disp { font-size: 56px; }
  .stApp p.lead { font-size: 17px; }
  .st-key-ask [data-testid="stHorizontalBlock"] { flex-wrap: wrap; gap: 10px; }
  .st-key-ask [data-testid="stColumn"] { width: 100% !important; flex: 1 1 100% !important; }
  .st-key-ask [data-baseweb="input"], .st-key-ask [data-testid="stTextInputRootElement"] { border-right: 2px solid var(--ink); border-radius: 2px; height: 58px; }
  .st-key-ask .stFormSubmitButton button { border-left: 2px solid var(--ink); border-radius: 2px; height: 56px; }
  .st-key-ask [data-testid="stColumn"] [data-testid="stElementContainer"], .st-key-ask .stFormSubmitButton { width: 100% !important; }
  .board > div { padding: 16px; } .board b { font-size: 32px; }
  .sec { padding: 48px 0 0; } .sh h2 { font-size: 28px; }
  .case { min-height: 0; }
  .law { grid-template-columns: 44px auto 1fr auto; gap: 8px; }
  .law .n { font-size: 22px; } .law .nm { font-size: 17px; }
  .stApp h1.qh { font-size: 36px; }
  .var .k { min-width: 0; width: 100%; border-right: 0; border-bottom: 1px solid #2a2a2a; }
  .st-key-result > [data-testid="stHorizontalBlock"] { gap: 34px; }
  .verdict b { font-size: 32px; }
  .st-key-body p, .st-key-body li { font-size: 17.5px; }
  .sheet { padding: 16px 16px 14px; }
  .txt, .steps { grid-template-columns: 26px minmax(0, 1fr); }
  .stApp p.ptx { font-size: 15.5px; }
  .bl { grid-template-columns: 70px 1fr 48px; gap: 10px; }
  .notes { grid-template-columns: 1fr; }
  .st-key-toc [data-testid="stHorizontalBlock"] { gap: 0; }
  .st-key-result > [data-testid="stHorizontalBlock"], .st-key-cases [data-testid="stHorizontalBlock"],
  .st-key-toc [data-testid="stHorizontalBlock"] { flex-wrap: wrap; }
  .st-key-result [data-testid="stColumn"], .st-key-cases [data-testid="stColumn"],
  .st-key-toc [data-testid="stColumn"] { width: 100% !important; flex: 1 1 100% !important; min-width: 100% !important; }
}
@media (max-width: 360px) {
  .st-key-topbar { gap: 4px; padding-right: 36px; }
  .brand b { font-size: 14px; letter-spacing: 0; } .brand { gap: 7px; }
  .st-key-nav .stButton button { padding: 0 5px; } .st-key-nav .stButton button p { font-size: 13.5px; letter-spacing: .01em; }
  .board b { font-size: 28px; }
}
</style>
"""


def apply():
    """The page's styles, with each colour as light-dark(light, dark) so the browser follows the theme Streamlit shows."""
    css = CSS
    tokens = {k: f"light-dark({PALETTE['light'][k]}, {PALETTE['dark'][k]})" for k in PALETTE["light"]}
    for k, v in {**tokens, "fonts": FONTS}.items():
        css = css.replace("{" + k + "}", v)
    st.markdown(css, unsafe_allow_html=True)


def show(markup: str):
    """Raw HTML. Blank lines are removed: in Markdown a blank line would end the HTML block."""
    st.markdown("\n".join(line for line in markup.splitlines() if line.strip()), unsafe_allow_html=True)


def esc(text) -> str:
    return html.escape(str(text), quote=True)


BRAND = ('<div class="brand"><span class="mark" aria-hidden="true"><i></i><i></i></span><b>Laws of the Game</b>'
         '<span class="mo yr">RAG · 2026/27</span></div>')


def board(cells):
    """The substitution board: [(value, label), ...] in green dot-matrix digits."""
    items = "".join(f'<div role="listitem"><b>{esc(v)}</b><span>{esc(label)}</span></div>' for v, label in cells)
    return f'<div class="board" role="list">{items}</div>'


def section_head(title: str, note: str = "") -> str:
    return f'<div class="sh"><h2>{esc(title)}</h2><span class="mo">{esc(note)}</span></div>'


def strip(label: str, state: str, steps):
    """The VAR check strip. state: "" (checking), "done" or "err". steps: [(pre, bold, post, "done"|"now"|""), ...]"""
    items = "".join(f'<li class="{c}"><i aria-hidden="true"></i><span>{esc(a)}<b>{esc(b)}</b>{esc(p)}</span></li>'
                    for a, b, p, c in steps)
    return (f'<div class="var" role="status"><div class="k {state}"><i aria-hidden="true"></i>{esc(label)}</div>'
            f'<ol>{items}</ol></div>')


def footer() -> str:
    return ('<div class="end mo"><span>Source: The IFAB, Laws of the Game 2026/27</span>'
            '<span>Independent reference, not affiliated with The IFAB</span></div>')
