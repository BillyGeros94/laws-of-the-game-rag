"""Which lines of a cited passage the answer relied on, for the marker-pen highlight in the app.

No model call: the claim a citation backs is compared word by word with each line of the passage.
A line is marked only when it shares enough content words with the claim; with no clear match
nothing is marked, so the highlight never points at the wrong line."""
import re

STOP = set("""the a an and or of to in on at for by with is are be been was were it its this that these those as from
if when which who what than then there their they them not no may must can any all each other such into
only also has have had does do done will would shall should under within before after while being his her""".split())
MIN_SHARED = 3      # a line needs at least this many content words in common with the claim
NEAR_BEST = 0.7     # and at least this share of the best line's score
MAX_MARKED = 4
SHORT_CHARS = 420   # the collapsed view stops adding unmarked lines after about this many characters
LONG_LINE = 300     # an unmarked line longer than this is cut at a word in the collapsed view
FULL_CHARS = 2000   # the expanded view


def words(text):
    """Content words: lower case, 3+ letters, no stop words."""
    return {w for w in re.findall(r"[a-z]+", text.lower()) if len(w) > 2 and w not in STOP}


def segments(text):
    """A passage as lines: sentences, and each bullet or line break on its own."""
    return [s.strip() for s in re.split(r"(?<=[.!?:;])\s+|\n", text) if s.strip()]


def claims(answer):
    """{citation number: [claim text, ...]}. The claim a citation backs is the text since the previous
    citation in the same paragraph; markers back to back, like "[1] [2]", share the claim before them."""
    out = {}
    for block in re.split(r"\n\s*\n", answer):
        prev = 0
        for m in re.finditer(r"\[(\d+)\]", block):
            claim = block[prev:m.start()]
            if len(words(claim)) < 4:
                claim = block[max(0, m.start() - 400):m.start()]
            out.setdefault(int(m.group(1)), []).append(claim)
            prev = m.end()
    return out


def marked(lines, claim_list):
    """Indices of the lines to highlight (at most MAX_MARKED), or [] when nothing matches clearly."""
    claim_words = [words(c) for c in claim_list]
    if not claim_words:
        return []
    scores = [max(len(words(s) & cw) for cw in claim_words) for s in lines]
    best = max(scores, default=0)
    if best < MIN_SHARED:
        return []
    keep = [i for i, v in enumerate(scores) if v >= max(MIN_SHARED, NEAR_BEST * best) and len(words(lines[i])) >= 2]
    return keep[:MAX_MARKED]


def views(text, claim_list):
    """The passage as (short, full, cut_top, cut_end). short and full are lists of (line, is_marked).
    The short view starts one line before the first marked line and ends soon after the last."""
    lines = segments(text)
    hl = marked(lines, claim_list)
    first = hl[0] if hl else 0
    lo = max(0, first - 1) if hl else 0
    span = max(4, hl[-1] - lo + 2) if hl else 3
    short, used = [], 0
    for j, s in enumerate(lines[lo:lo + span]):
        i = lo + j
        if used > SHORT_CHARS and i not in hl:
            break
        if i not in hl and len(s) > LONG_LINE:
            s = s[:LONG_LINE].rsplit(" ", 1)[0]
        short.append((s, i in hl))
        used += len(s)
    trimmed = len(short) < len(lines[lo:lo + span]) or any(s != lines[lo + j] for j, (s, _) in enumerate(short))
    full, total = [], 0
    for i, s in enumerate(lines):
        if total > FULL_CHARS and i > (hl[-1] if hl else -1):
            break
        full.append((s, i in hl))
        total += len(s)
    return short, full, lo > 0, trimmed or lo + span < len(lines)
