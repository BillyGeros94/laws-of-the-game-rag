"""The English words the spelling fixer must leave alone.

The fixer replaces a word the Laws never use with the closest word they do. For a typo that is
right ("offsdie" -> "offside"); for a real word it is not ("hearing" -> "wearing"). This script
takes the common English words, asks the fixer about each, and lists every one it would turn into
another word. Changes of ending only ("saves" -> "save"), of hyphen ("teammate" -> "team-mate")
and from American to British spelling ("color" -> "colour") help the search and stay.

Writes src/known_words.txt (Python) and functions/_lib/known_words.js (the site).
Run it again whenever the index changes, from the repository root, after src/ingest.py:
    python tools/known_words.py wordlist.txt       (one word a line: frequent, correctly spelt words)
"""
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, "src")
from lexical import FAN_WORDS, STOPWORDS, closest_word, stem, words  # noqa: E402

ENDING = re.compile(r"(?:ations?|ings?|ed|es|ly|s|e|d)$")   # not "-er": a striker is not a strike
RUDE = re.compile(r"shit|fuck|cunt|porn|whor|slut|rape|nigg|fag|dick|cock|bitch|penis|vagina")   # kept out of a public file
# football talk that no word list has, close to other words: a whinger is not a winger
FOOTBALL = "whinger whingers whingeing worldie worldies shinned mishit strop strops stroppy knock wrist".split()
MIN_ROOT = 5   # "theme" and "them" share a short root and nothing else


def squash(word):
    return re.sub(r"[-']", "", word)


def root(word):
    return re.sub(r"(.)\1$", r"\1", ENDING.sub("", squash(word)))


def british(word):
    """The British spelling of an American word, or the word itself."""
    word = re.sub(r"(?<=[a-z]{2})or(?=$|s$|ed$|ing$|able$|ful$|less$|ite$)", "our", word)
    word = re.sub(r"(?<=[a-z]{2})iz(?=e|i|a)", "is", word)
    return re.sub(r"ense$", "ence", re.sub(r"(?<=[a-z]{2}t)er$", "re", word))


def same_word(word, match):
    """True when the change only helps: the same word in another form or spelling."""
    if squash(word) == squash(match) or stem(word) == stem(match) and len(stem(word)) >= MIN_ROOT:
        return True
    if british(word) == match or stem(british(word)) == stem(match):
        return True
    return len(root(word)) >= MIN_ROOT and root(word) == root(match)


def main():
    chunks = json.loads(Path("functions/_data/chunks.json").read_text(encoding="utf-8"))
    crumb = lambda c: " > ".join(p for p in (c["title"], re.sub(r"\s*\|\s*", " - ", c["section"]), c["heading"], c["subheading"]) if p)
    vocabulary = {w for c in chunks for w in words(f"{crumb(c)}\n{c['text']}")}
    known, fan = set(), set(FAN_WORDS)
    for word in [*Path(sys.argv[1]).read_text(encoding="utf-8").split(), *FOOTBALL]:
        if len(word) < 5 or word in vocabulary or word in STOPWORDS or word in fan or RUDE.search(word):
            continue
        match = closest_word(word, vocabulary)
        if match and not same_word(word, match):
            known.add(word)
    lines, line = [], ""
    for word in sorted(known):
        if len(line) + len(word) > 110:
            lines.append(line)
            line = ""
        line = f"{line} {word}".strip()
    text = "\n".join([*lines, line]) + "\n"
    Path("src/known_words.txt").write_bytes(text.encode("ascii"))
    Path("functions/_lib/known_words.js").write_bytes(
        ("// Made by tools/known_words.py: real English words the spelling fixer must not turn into another word.\n"
         f"export const KNOWN_WORDS = new Set(`{text}`.trim().split(/\\s+/));\n").encode("ascii"))
    print(f"{len(known)} words, {len(text) // 1024} KB")


if __name__ == "__main__":
    main()
