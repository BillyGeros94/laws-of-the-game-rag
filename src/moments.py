"""Moments that code recognises in a question, and only where its words leave no doubt. For each, the rule is always read
(retrieve.py) and the instructions end with a part of their own (generate.py); in the web version the first one also checks
the decision shown (functions/_lib/calls.js)."""
import re

# A foul by an attacker on the goalkeeper or on a defender, in the words people use, and only where they leave no doubt.
KEEPER = r"(?:(?:goal)?keeper|goalie)"
BACK = r"(?:defender|cent(?:re|er)[- ]?(?:half|back)|(?:full|left|right)[- ]?back)"
FRONT = r"(?:striker|forward|attacker|winger|number (?:nine|ten|9|10))"
HITS = r"(?:climb(?:s|ed|ing)?|push(?:es|ed|ing)?|shov(?:es?|ed|ing)|bump(?:s|ed|ing)?|barg(?:es?|ed|ing)|pull(?:s|ed|ing)?|hold(?:s|ing)?|held|foul(?:s|ed|ing)?|elbow(?:s|ed|ing)?|land(?:s|ed|ing)? on|lean(?:s|ed|ing|t)?|charg(?:es?|ed|ing)|jump(?:s|ed|ing)? into|nudg(?:es?|ed|ing)|trip(?:s|ped|ping)?(?! over)|kick(?:s|ed|ing)?|block(?:s|ed|ing)?|drag(?:s|ged|ging)?|knock(?:s|ed|ing)?|clatter(?:s|ed|ing)?|bundl(?:es?|ed|ing)|back(?:s|ed|ing)? into|st(?:ands?|ood|anding) on|stamp(?:s|ed|ing)? on|wip(?:es?|ed|ing) out|t(?:akes?|aking|ook) out|imped(?:es?|ed|ing))"
# Only small words may stand between the act and the player: "knocks the ball past the defender" is no foul.
SMALL = r"(?: (?:in|into|on|onto|all|over|down|out|back|against|the|our|their|a|an|his|her|another|last|other|opposing)){0,4}"
HIT = r"(?:climbed on|pushed|shoved|bumped|barged|pulled|held|fouled|elbowed|charged|nudged|tripped|kicked|blocked|dragged|knocked|clattered|bundled|impeded|wiped out|flattened|taken out)"
PASSIVE = r"(?:is|was|are|were|gets?|got|being|been)"
BOX = r"(?:penalty |six[- ]yard |18[- ]yard )?(?:box|area)"
# The same words with the sides the other way round, or another rule: nothing is said then.
NOT_THEN = re.compile("|".join([
    rf"\b(?:off|on)side\b|\b(?:view|vision|sight)\b",   # another rule
    rf"\bup for (?:a|the|our|their)\b[^.?!]*\bcorner|\bother end\b",   # the keeper or a defender is up at the other goal
    rf"\bour (?:corner|free[- ]kick)|\bwe (?:have|had|win|won|get|got|take|took) (?:a|the) (?:corner|free[- ]kick)",   # our defenders attack, their striker defends
    rf"\bown (?:{BOX}|goal|half|player|defender|team|man|{KEEPER}|cent(?:re|er))\b|\bteam-?mates?\b",   # in his own box, or his own team
    rf"\bour {FRONT}\b[^?!]*\bour {BOX}\b|\btheir {FRONT}\b[^?!]*\btheir {BOX}\b",   # a striker who helps out in his own box
    rf"\bour {KEEPER}\b[^?!]*\btheir {BOX}\b|\btheir {KEEPER}\b[^?!]*\bour {BOX}\b",   # a keeper in the other box
    rf"\bback defending\b|\bback to defend\b|\btrack(?:s|ed|ing)? back\b|\bhelp(?:s|ed|ing)? (?:out )?(?:in|at) (?:the )?(?:back|defen[cs]e)\b",   # the same, said another way
    rf"\b(?:both|each other|same time|retaliat\w*)\b|\b(?:{BACK}|{KEEPER}|who|he)\b[^.?!]*\b{HITS}{SMALL} (?:him|shirt|{FRONT})\b",   # the defender or the keeper fouls him too
    rf"\b(?:fans?|spectators?|supporters?|stewards?|coach|manager|subs?|substitutes?)\b",   # no opponent on the field did it
]), re.I)
ATTACKER_FOULS = re.compile("|".join([
    rf"\b{FRONT}s?\b(?:(?!\b(?:{PASSIVE}|by|{BACK}|{KEEPER})\b)[^.?!,])*\b{HITS}{SMALL} (?:{KEEPER}|{BACK})\b(?!'s (?:clearance|pass|shot|cross|header|throw))(?![^.?!]*\bby\b)",   # the striker shoves the defender
    rf"\b{KEEPER}\b(?!')(?:(?!\b(?:{FRONT}|{BACK}|player|man|lad|he|they|we|it|ball)\b)[^.?!])*\b{PASSIVE}(?: \w+ly)? {HIT}\b(?![^.?!]*\bby (?:a|the|his|one of his) (?:\w+ )?{BACK}\b)",   # the keeper gets pulled down
    rf"\b{BACK}\b(?!')(?:(?!\b(?:{FRONT}|{KEEPER}|player|man|lad|he|they|we|it|ball)\b)[^.?!])*\b{PASSIVE}(?: \w+ly)? {HIT}\b[^.?!]*\bby\b[^.?!]*\b{FRONT}\b",   # the defender is held by the striker
    rf"(?:^|\b(?!{PASSIVE}\b)[\w']+,? ){HITS}{SMALL} {KEEPER}\b(?![^.?!]*\bby\b)",   # he backs into their keeper
]), re.I)


def attacker_fouls(question):
    return bool(ATTACKER_FOULS.search(question)) and not NOT_THEN.search(question)


# A penalty kick taken after time is up: the half goes on for the kick alone. Not a shoot-out.
PENALTY = r"\b(?:penalt(?:y|ies)|pens?|spot[- ]kicks?)\b"
TIME_UP = r"\b(?:time (?:is|was|has|had)? ?(?:already )?(?:up|over|run out|expired)|time's (?:up|over)|last (?:kick|thing|touch|action)|(?:half|match|game) (?:is|was) (?:only )?extended|extend(?:s|ed)? (?:the )?(?:half|time|match|game)|after (?:the )?(?:90 minutes|(?:full|half)[- ]time|final whistle))\b"
AFTER_TIME = re.compile(rf"^(?![\s\S]*\bshoot-?out\b)(?=[\s\S]*{PENALTY})(?=[\s\S]*{TIME_UP})", re.I)


def after_time(question):
    return bool(AFTER_TIME.search(question))


# An indirect free kick that ends in the goal: whether someone touched the ball on the way decides it.
INDIRECT_GOAL = re.compile(r"^(?=[\s\S]*\bindirect\b)(?=[\s\S]*\b(?:goal|net|scor(?:e|es|ed|ing)|goes in|went in)\b)", re.I)


def indirect_goal(question):
    return bool(INDIRECT_GOAL.search(question))
