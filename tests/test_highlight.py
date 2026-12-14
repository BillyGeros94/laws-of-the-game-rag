"""Unit tests for the line highlighter used by the app. No models are loaded and no API is called.

Run from the project folder:  python -m unittest discover tests
"""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "src"))

from highlight import MAX_MARKED, SHORT_CHARS, claims, marked, segments, views, words   # noqa: E402

OFFSIDE = ("A player is in an offside position if any part of the head, body or feet is in the opponents' half. "
           "The hands and arms of all players, including the goalkeepers, are not considered. "
           "A player is not in an offside position if level with the second-last opponent.")


class Words(unittest.TestCase):
    def test_drops_stop_words_and_short_words(self):
        self.assertEqual(words("The ball is IN the goal of a team"), {"ball", "goal", "team"})


class Segments(unittest.TestCase):
    def test_splits_sentences_and_lines(self):
        self.assertEqual(segments("One rule. Two rule!\n• a bullet\nLast: item"),
                         ["One rule.", "Two rule!", "• a bullet", "Last:", "item"])


class Claims(unittest.TestCase):
    def test_claim_is_text_since_previous_citation(self):
        out = claims("The ball is out of play when it crosses the goal line [1]. "
                     "A dropped ball restarts play after the referee stops it [2].")
        self.assertIn("crosses the goal line", out[1][0])
        self.assertIn("dropped ball restarts play", out[2][0])
        self.assertNotIn("crosses", out[2][0])

    def test_back_to_back_markers_share_the_claim_before_them(self):
        out = claims("A penalty kick is awarded for a direct free kick offence inside the penalty area [1] [2].")
        self.assertIn("penalty kick is awarded", out[2][0])

    def test_paragraphs_do_not_leak(self):
        out = claims("Throw-in rules apply to the thrower standing outside [1].\n\nShort [2].")
        self.assertNotIn("Throw-in", out[2][0])

    def test_a_number_cited_twice_keeps_both_claims(self):
        out = claims("The goalkeeper may handle the ball in the penalty area [1]. "
                     "Outside the area the goalkeeper has no special handling rights [1].")
        self.assertEqual(len(out[1]), 2)


class Marked(unittest.TestCase):
    def test_marks_the_matching_line(self):
        lines = segments(OFFSIDE)
        hl = marked(lines, ["any part of the head, body or feet is in the opponents' half"])
        self.assertEqual(hl, [0])

    def test_marks_nothing_without_a_clear_match(self):
        self.assertEqual(marked(segments(OFFSIDE), ["The corner kick is taken from the corner arc"]), [])

    def test_no_claims_marks_nothing(self):
        self.assertEqual(marked(segments(OFFSIDE), []), [])

    def test_never_more_than_the_maximum(self):
        lines = ["red card offence serious foul play violent conduct"] * 10
        self.assertEqual(len(marked(lines, ["serious foul play violent conduct red card offence"])), MAX_MARKED)


class Views(unittest.TestCase):
    def test_short_view_contains_the_marked_line(self):
        short, full, _, _ = views(OFFSIDE, ["head, body or feet is in the opponents' half offside position"])
        self.assertTrue(any(m for _, m in short))
        self.assertEqual(len(full), len(segments(OFFSIDE)))

    def test_long_passage_is_cut_in_the_short_view(self):
        text = " ".join(f"Sentence number {i} about substitutes and the technical area rules." for i in range(60))
        short, _, cut_top, cut_end = views(text, [])
        self.assertFalse(cut_top)
        self.assertTrue(cut_end)
        self.assertLess(sum(len(s) for s, _ in short), SHORT_CHARS + 200)

    def test_cut_top_when_the_mark_is_deep(self):
        filler = " ".join(f"Filler sentence {i} on the field markings and flagposts." for i in range(8))
        text = filler + " The kick-off restarts play after a goal is scored by either team."
        short, _, cut_top, _ = views(text, ["kick-off restarts play after a goal is scored"])
        self.assertTrue(cut_top)
        self.assertTrue(short[1][1])   # one line of context, then the marked line


if __name__ == "__main__":
    unittest.main()
