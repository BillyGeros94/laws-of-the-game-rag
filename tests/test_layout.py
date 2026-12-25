"""The chunks keep the Laws' own shape: every line is there, a new paragraph or heading is never glued to the list
item above it, and an item inside another one keeps its level. (December 2026: 25 places had lost it, and "Sending-off
offences include ..." stood inside the list of warnings for team officials.)"""
import json
import re
import sys
from collections import defaultdict
from pathlib import Path

import pytest

sys.path.insert(0, "src")
from chunk import read_layout, squash  # noqa: E402

LAWS = "laws_of_the_game_2026_27.pdf"
CHUNKS = [c for c in map(json.loads, Path("data/processed/chunks.jsonl").read_text(encoding="utf-8").splitlines()) if c["filename"] == LAWS]
LINES = [(c, line) for c in CHUNKS for line in c["text"].split("\n")]


def with_line(start):
    return [c for c, line in LINES if line.startswith(start)]


def test_each_list_stands_under_its_own_opening_line():
    for opener in ("A substitute or substituted player is cautioned if guilty of:", "Sending-off Sending-off offences include (but are not limited to):",
                   "Caution Caution offences include (but are not limited to):", "For any other offences:", "If, after the penalty kick has been taken:",
                   "Until the ball is in play, all opponents must remain:", "The substitute only enters:"):
        assert with_line(opener), opener


def test_a_coach_who_kicks_the_ball_away_is_sent_off_not_warned():
    for c in with_line("• delaying the restart of play by the opposing team"):
        before = c["text"][:c["text"].index("• delaying the restart of play by the opposing team")]
        assert before.rstrip().split("\n")[-1].startswith("Sending-off Sending-off offences include"), before


def test_the_exceptions_at_a_penalty_stand_under_except_for_the_following():
    c = with_line("except for the following when play will be stopped")[0]
    after = c["text"].split("except for the following when play will be stopped")[1].split("\n")[1:4]
    assert [line[:2] for line in after] == ["◦ "] * 3 and any("feinting to kick the ball" in line for line in after)


def test_the_penalty_table_has_a_line_for_every_case():
    for case in ("‘Illegal’ feinting Indirect free kick and caution", "Wrong kicker Indirect", "Ball kicked backwards Indirect", "Double touch by kicker |", "Goalkeeper and kicker offend at the same time |"):
        assert with_line(case), case


def test_a_new_paragraph_a_nested_item_and_a_running_line_are_told_apart():
    lines = ["• outer item that runs", "on here", "• inner item", "New paragraph after the list:", "• next"]
    page = {"doc_type": "laws", "layout": [["Text at the margin", 53.9, "Cambria"], [lines[0], 53.9, "Cambria"], [lines[1], 62.7, "Cambria"],
                                           [lines[2], 63.8, "Cambria"], [lines[3], 53.9, "Cambria"], [lines[4], 53.9, "Cambria"]]}
    marks, table = read_layout(page, lines)
    assert [bool(m.get("new")) for m in marks] == [False, False, False, True, False]
    assert [bool(m.get("nested")) for m in marks] == [False, False, True, False, False] and table is False


def test_pages_without_a_layout_are_read_as_before():
    assert read_layout({"doc_type": "circular"}, ["• a", "b"]) == ([{}, {}], False)


CLEAN = Path("data/processed/pages_clean.jsonl")


@pytest.mark.skipif(not CLEAN.exists(), reason="needs the parsed PDFs (python src/parse.py, src/clean.py)")
def test_the_whole_book_line_by_line():
    text = defaultdict(str)
    for c in CHUNKS:
        for p in range(c["page_start"], c["page_end"] + 1):
            text[p] += "\n" + c["text"]
    lost, glued, flat = [], [], []
    for page in map(json.loads, CLEAN.read_text(encoding="utf-8").splitlines()):
        if page["filename"] != LAWS:
            continue
        lines = [line for line in page["text"].split("\n") if line.strip()]
        marks, _ = read_layout(page, lines)
        chunk_lines = text[page["page"]].split("\n")
        whole = squash(text[page["page"]])
        starts = [squash(line) for line in chunk_lines]
        for line, mark in zip(lines, marks):
            key = squash(line)
            if len(key) >= 12 and key not in whole:
                lost.append((page["page"], line))
            if mark.get("new") and len(key) >= 4 and not any(s.startswith(key) for s in starts):
                glued.append((page["page"], line))
            if mark.get("nested") and not any(re.match("◦", c) and squash(c).startswith(key) for c in chunk_lines):
                flat.append((page["page"], line))
    assert not lost, lost[:10]
    assert not glued, glued[:10]
    assert not flat, flat[:10]
