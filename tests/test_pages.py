"""Checks on the generated pages (tools/build_pages.py): no Law text is lost in the cleaning, no diagram captions
are left, every page has its title and link-preview tags, and every internal link and anchor resolves."""
import html
import json
import re
import sys
from pathlib import Path
from urllib.parse import unquote, urlparse

import pytest

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"
sys.path.insert(0, str(ROOT / "tools"))
import build_pages  # noqa: E402

CHUNKS = json.loads((ROOT / "functions" / "_data" / "chunks.json").read_text(encoding="utf-8"))
PAGES = sorted(p for p in WEB.rglob("*.html") if "assets" not in p.parts)


def text_of(page_html):
    body = page_html.split("<main", 1)[1]
    t = re.sub(r"<[^>]+>", " ", body)
    return re.sub(r"\s+", " ", html.unescape(t)).strip()


def law_chunks(n):
    return [c for c in CHUNKS if c["doc_type"] == "laws" and re.match(rf"Law {n}\s+\|", c["section"])]


@pytest.mark.parametrize("n", range(1, 18))
def test_every_sentence_of_the_law_is_on_its_page(n):
    page = text_of((WEB / "laws" / str(n) / "index.html").read_text(encoding="utf-8"))
    missing = []
    for c in law_chunks(n):
        text = c["text"]
        for old, _ in build_pages.REPAIRS:          # diagram captions, replaced on purpose
            text = text.replace(old, "\n")
        for cut in (c["heading"], c["subheading"]):  # headings are shown as headings
            if cut:
                text = text.replace(cut, "\n")
        for piece in re.split(r"\n|(?<=[.:;])\s+(?=[A-Z‘*•◦])", text):
            piece = re.sub(r"\s+", " ", piece.lstrip("•◦* ")).strip()
            title = re.sub(r"^Law \d+\s*\|\s*", "", c["section"]).strip()
            if piece.endswith(" " + title):         # the running head glued to a sentence
                piece = piece[: -len(title) - 1]
            if len(piece) >= 25 and piece not in page:
                missing.append(piece[:90])
    assert not missing, f"Law {n}: {len(missing)} pieces missing, e.g. {missing[:3]}"


@pytest.mark.parametrize("n", range(1, 18))
def test_no_diagram_captions_left(n):
    page = text_of((WEB / "laws" / str(n) / "index.html").read_text(encoding="utf-8"))
    assert not re.search(r"\b[A-Z]{3,}(?:[ -][A-Z]{2,}){2,}", page.replace("LAWS OF THE GAME", ""))


def test_every_repair_still_matches_the_index():
    everything = "\n".join(c["text"] for c in CHUNKS)
    assert all(old in everything for old, _ in build_pages.REPAIRS)


@pytest.mark.parametrize("page", PAGES, ids=lambda p: str(p.relative_to(WEB)))
def test_page_has_title_and_preview_tags(page):
    s = page.read_text(encoding="utf-8")
    assert s.count("<h1") == 1
    assert re.search(r"<title>[^<]{5,}</title>", s)
    for prop in ("og:title", "og:description", "og:url", "og:image"):
        m = re.search(rf'property="{prop}" content="([^"]+)"', s)
        assert m, prop
        if prop in ("og:url", "og:image"):
            assert m.group(1).startswith(build_pages.SITE)
    image = re.search(r'property="og:image" content="([^"]+)"', s).group(1)
    assert (WEB / urlparse(image).path.lstrip("/")).is_file()


def resolve(href):
    path = urlparse(href).path
    target = WEB / unquote(path).lstrip("/")
    return target / "index.html" if path.endswith("/") or target.is_dir() else target


@pytest.mark.parametrize("page", PAGES, ids=lambda p: str(p.relative_to(WEB)))
def test_internal_links_and_anchors_resolve(page):
    s = page.read_text(encoding="utf-8")
    ids = set(re.findall(r'\sid="([^"]+)"', s))
    bad = []
    for href in re.findall(r'(?:href|src)="([^"]+)"', s):
        if href.startswith(("http://", "https://", "mailto:")):
            continue
        if href.startswith("#"):
            if href[1:] not in ids:
                bad.append(href)
        elif not resolve(href).is_file():
            bad.append(href)
    assert not bad, bad


def test_questions_to_try_fit_the_question_box():
    for n, qs in build_pages.QUESTIONS.items():
        assert 1 <= n <= 17 and qs
        assert all(3 <= len(q) <= 400 for q in qs)


def test_scenes_list_matches_the_pages():
    scenes = json.loads((ROOT / "tools" / "scenes.json").read_text(encoding="utf-8"))
    for n in range(1, 18):
        s = (WEB / "laws" / str(n) / "index.html").read_text(encoding="utf-8")
        assert s.count('class="pitch scene mini"') == len(scenes.get(str(n), []))


def test_every_page_gives_the_right_number_of_passages():
    for p in PAGES:
        for found in re.findall(r"(\d+) passages", p.read_text(encoding="utf-8")):
            assert int(found) == len(CHUNKS) or "laws" in p.parts, (p, found)
