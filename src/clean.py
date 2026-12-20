"""Clean the raw page records: drop empty pages, strip furniture, normalise whitespace."""
import json
import re
from collections import defaultdict
from pathlib import Path

IN = Path("data/processed/pages_raw.jsonl")
OUT = Path("data/processed/pages_clean.jsonl")

MIN_CHARS = 50

# Rule 2: running footer, optionally with the page number glued to the front.
# Group 1 captures the section label after the pipe.
FOOTER = re.compile(r"^\d*Laws of the Game \d{4}/\d{2}\s*\|\s*(.+?)\s*$")
# Rule 3: a page number on its own line.
PAGE_NUMBER = re.compile(r"^\d{1,3}$")
# Rules 4 and 5: "2/4" style page counters.
PAGE_COUNTER = re.compile(r"^\d/\d$")
# Rule 9: a page with only the book's title on it ("Laws of the Game 26/27 Laws of the Game 2026/27").
COVER_ONLY = re.compile(r"^(?:Laws of the Game \d{2,4}/\d{2}\s*)+$")
# Rule 8: pitch-diagram labels (see drop_diagram_labels).
LEGEND = "Goalkeeper (GK)"
DIAGRAM_WORDS = {LEGEND, "Defender", "Attacker", "Referee", "Movement of the player",
                 "Movement of the ball", "Interfering with play", "Interfering with an opponent",
                 "Gaining advantage", "Offside", "Not offside", "offence", "Goal kick",
                 "Corner kick", "AARs", "No AAR",
                 # the positioning legend on p.212: "Goalkeeper / Referee / ... / Additional / assistant referee"
                 "Goalkeeper", "Assistant", "referee", "Additional", "assistant referee"}
# Player tags and diagram numbers, alone or leading a label: "(B2)", "(GK) (GK)", "11 (B)", "(GK)Offside".
DIAGRAM_TAGS = re.compile(r"^(?:\s*(?:\([A-Z]{1,2}\d?\)|\d{1,2}))+")
# Rule 8b: the captions under the handball pictures (p.116-117), a run of these alone. Left in, they
# were taken for a sub-heading and hid "2. Indirect free kick" under it.
HANDBALL_CAPTION = re.compile(r"^(?:No handball|Handball|\d{1,2})$")
DIAGRAM_HEADING = re.compile(r"^\d{1,2}\.\s+[A-Z][^.]{0,60}$")
# Rule 6b: typographic ligatures, so "ﬁnger" matches a search for "finger".
LIGATURES = str.maketrans({"ﬀ": "ff", "ﬁ": "fi", "ﬂ": "fl", "ﬃ": "ffi", "ﬄ": "ffl"})
# Rule 4: circular letterhead.
CIRCULAR_NUMBER = re.compile(r"^Circular no\. \d+$")
CIRCULAR_EXACT = {"The International Football Association Board", "theifab.com", "www.theifab.com"}
CIRCULAR_PREFIXES = ("Münstergasse", "+41 (0)")
# Rule 7: the Laws book's "Details of all Law changes" (PDF pages 170-192) is a redline.
# Deleted words are struck through, which text extraction keeps as ordinary words
# ("a maximum of six eight may be used"), so repealed wording would read as current.
# The current wording is in the Laws themselves. The plain summary on pages 167-169 is kept.
REDLINE_PAGES = range(170, 193)


def load_pages():
    """Return the raw page records as a list of dicts."""
    with open(IN, "r", encoding="utf-8") as f:
        return [json.loads(line) for line in f]


def is_diagram_label(line):
    """True for a line that is only diagram labels: legend words, player tags, numbers."""
    rest = DIAGRAM_TAGS.sub("", line).strip()
    return rest == "" or rest in DIAGRAM_WORDS


def drop_diagram_labels(lines):
    """Rule 8: drop the labels of the pitch diagrams in the practical guidelines.

    Every diagram's labels come out of the PDF as a run of short lines around its legend
    ("Goalkeeper (GK)", "Defender", "Movement of the ball", "Offside", "offence", "(A)", "12").
    Each run is found from its legend line outwards and dropped; text after a run (p.221) is
    kept. A numbered heading directly above a run ("4. Offside" on p.231) was pushed below its
    text by the page layout, so it is moved to the top of the page, where its section starts.
    """
    norm = [" ".join(line.split()) for line in lines]
    drop = [False] * len(lines)
    headings = []
    for i, text in enumerate(norm):
        legend = text == LEGEND or (
            text == "Goalkeeper" and i + 1 < len(norm) and norm[i + 1] in ("Referee", "Defender"))
        if not legend or drop[i]:
            continue
        start = i
        while start > 0 and is_diagram_label(norm[start - 1]):
            start -= 1
        end = i
        while end + 1 < len(lines) and is_diagram_label(norm[end + 1]):
            end += 1
        for j in range(start, end + 1):
            drop[j] = True
        if start > 0 and DIAGRAM_HEADING.match(norm[start - 1]) and not drop[start - 1]:
            drop[start - 1] = True
            headings.append(lines[start - 1])
    return headings + [line for line, d in zip(lines, drop) if not d]


def drop_handball_captions(lines):
    """Rule 8b: drop runs of three or more lines that are only handball picture captions."""
    kept, run = [], []
    for line in [*lines, None]:
        if line is not None and HANDBALL_CAPTION.match(line.strip()):
            run.append(line)
            continue
        if len(run) < 3 or not any("andball" in r for r in run):
            kept += run
        run = []
        if line is not None:
            kept.append(line)
    return kept


def clean_text(text, doc_type, page):
    """Return (cleaned text, section) for one page."""
    lines = text.splitlines()

    # Rule 3 is tested on the page's original first line, before anything is removed,
    # so a body line that happens to be a number can never be mistaken for the page number.
    if lines and PAGE_NUMBER.match(lines[0].strip()):
        lines = lines[1:]

    section = ""
    kept = []
    for line in lines:
        stripped = line.strip()

        # Rule 2: capture the section label, then drop the line.
        match = FOOTER.match(stripped)
        if match:
            if not section:
                section = match.group(1)
            continue

        # Rule 3b: in the Laws book the printed number equals the PDF page index, so any
        # remaining line equal to this page's own number is a stray page number
        # (a repeated number, or one at the end of the page).
        if doc_type == "laws" and stripped == str(page):
            continue

        # Rule 4: circular letterhead.
        if doc_type == "circular":
            if (stripped in CIRCULAR_EXACT
                    or stripped.startswith(CIRCULAR_PREFIXES)
                    or CIRCULAR_NUMBER.match(stripped)
                    or PAGE_COUNTER.match(stripped)):
                continue

        # Rule 5: trials lose only the page counter.
        if doc_type == "trial" and PAGE_COUNTER.match(stripped):
            continue

        kept.append(line)

    if doc_type == "laws":
        kept = drop_handball_captions(drop_diagram_labels(kept))

    # Rule 6: whitespace.
    text = "\n".join(kept).replace(" ", " ").translate(LIGATURES)
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r" +\n", "\n", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip(), section


def main():
    """Load, clean, write JSONL, print per-file stats."""
    pages = load_pages()
    OUT.parent.mkdir(parents=True, exist_ok=True)

    stats = defaultdict(lambda: {"in": 0, "dropped": 0, "redline": 0, "before": 0, "after": 0})
    with open(OUT, "w", encoding="utf-8") as f:
        for page in pages:
            s = stats[page["filename"]]
            s["in"] += 1

            # Rule 1: drop near-empty pages.
            if len(page["text"]) < MIN_CHARS:
                s["dropped"] += 1
                continue

            # Rule 7: drop the redline pages.
            if page["doc_type"] == "laws" and page["page"] in REDLINE_PAGES:
                s["dropped"] += 1
                s["redline"] += 1
                continue

            text, section = clean_text(page["text"], page["doc_type"], page["page"])

            # Rule 9: drop a Laws page that holds nothing but the book's title (the back cover).
            if page["doc_type"] == "laws" and COVER_ONLY.match(" ".join(text.split())):
                s["dropped"] += 1
                continue

            record = {**page, "text": text, "section": section}
            f.write(json.dumps(record, ensure_ascii=False) + "\n")

            s["before"] += len(page["text"])
            s["after"] += len(text)

    for filename, s in stats.items():
        kept = s["in"] - s["dropped"]
        print(filename)
        print(f"  pages in: {s['in']} | dropped: {s['dropped']} (redline: {s['redline']}) | kept: {kept}")
        if kept:
            print(f"  avg chars before/after: {s['before'] // kept}/{s['after'] // kept}")


if __name__ == "__main__":
    main()
