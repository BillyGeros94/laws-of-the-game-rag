// Moments that code recognises in a question, and only where its words leave no doubt. For each, the rule is always read
// (search.js) and the instructions end with a part of their own (rag.js); the first one also checks the decision shown (calls.js).

// A foul by an attacker on the goalkeeper or on a defender, in the words people use, and only where they leave no doubt.
const KEEPER = "(?:(?:goal)?keeper|goalie)";
const BACK = "(?:defender|cent(?:re|er)[- ]?(?:half|back)|(?:full|left|right)[- ]?back)";
const FRONT = "(?:striker|forward|attacker|winger|number (?:nine|ten|9|10))";
const HITS = "(?:climb(?:s|ed|ing)?|push(?:es|ed|ing)?|shov(?:es?|ed|ing)|bump(?:s|ed|ing)?|barg(?:es?|ed|ing)|pull(?:s|ed|ing)?|hold(?:s|ing)?|held|foul(?:s|ed|ing)?|elbow(?:s|ed|ing)?|land(?:s|ed|ing)? on|lean(?:s|ed|ing|t)?|charg(?:es?|ed|ing)|jump(?:s|ed|ing)? into|nudg(?:es?|ed|ing)|trip(?:s|ped|ping)?(?! over)|kick(?:s|ed|ing)?|block(?:s|ed|ing)?|drag(?:s|ged|ging)?|knock(?:s|ed|ing)?|clatter(?:s|ed|ing)?|bundl(?:es?|ed|ing)|back(?:s|ed|ing)? into|st(?:ands?|ood|anding) on|stamp(?:s|ed|ing)? on|wip(?:es?|ed|ing) out|t(?:akes?|aking|ook) out|imped(?:es?|ed|ing))";
// Only small words may stand between the act and the player: "knocks the ball past the defender" is no foul.
const SMALL = "(?: (?:in|into|on|onto|all|over|down|out|back|against|the|our|their|a|an|his|her|another|last|other|opposing)){0,4}";
const HIT = "(?:climbed on|pushed|shoved|bumped|barged|pulled|held|fouled|elbowed|charged|nudged|tripped|kicked|blocked|dragged|knocked|clattered|bundled|impeded|wiped out|flattened|taken out)";
const PASSIVE = "(?:is|was|are|were|gets?|got|being|been)";
const BOX = "(?:penalty |six[- ]yard |18[- ]yard )?(?:box|area)";
// The same words with the sides the other way round, or another rule: nothing is said then.
const NOT_THEN = new RegExp([
  `\\b(?:off|on)side\\b|\\b(?:view|vision|sight)\\b`,   // another rule
  `\\bup for (?:a|the|our|their)\\b[^.?!]*\\bcorner|\\bother end\\b`,   // the keeper or a defender is up at the other goal
  `\\bour (?:corner|free[- ]kick)|\\bwe (?:have|had|win|won|get|got|take|took) (?:a|the) (?:corner|free[- ]kick)`,   // our defenders attack, their striker defends
  `\\bown (?:${BOX}|goal|half|player|defender|team|man|${KEEPER}|cent(?:re|er))\\b|\\bteam-?mates?\\b`,   // in his own box, or his own team
  `\\bour ${FRONT}\\b[^?!]*\\bour ${BOX}\\b|\\btheir ${FRONT}\\b[^?!]*\\btheir ${BOX}\\b`,   // a striker who helps out in his own box
  `\\bour ${KEEPER}\\b[^?!]*\\btheir ${BOX}\\b|\\btheir ${KEEPER}\\b[^?!]*\\bour ${BOX}\\b`,   // a keeper in the other box
  `\\bback defending\\b|\\bback to defend\\b|\\btrack(?:s|ed|ing)? back\\b|\\bhelp(?:s|ed|ing)? (?:out )?(?:in|at) (?:the )?(?:back|defen[cs]e)\\b`,   // the same, said another way
  `\\b(?:both|each other|same time|retaliat\\w*)\\b|\\b(?:${BACK}|${KEEPER}|who|he)\\b[^.?!]*\\b${HITS}${SMALL} (?:him|shirt|${FRONT})\\b`,   // the defender or the keeper fouls him too
  `\\b(?:fans?|spectators?|supporters?|stewards?|coach|manager|subs?|substitutes?)\\b`,   // no opponent on the field did it
].join("|"), "i");
const ATTACKER_FOULS = new RegExp([
  `\\b${FRONT}s?\\b(?:(?!\\b(?:${PASSIVE}|by|${BACK}|${KEEPER})\\b)[^.?!,])*\\b${HITS}${SMALL} (?:${KEEPER}|${BACK})\\b(?!'s (?:clearance|pass|shot|cross|header|throw))(?![^.?!]*\\bby\\b)`,   // the striker shoves the defender
  `\\b${KEEPER}\\b(?!')(?:(?!\\b(?:${FRONT}|${BACK}|player|man|lad|he|they|we|it|ball)\\b)[^.?!])*\\b${PASSIVE}(?: \\w+ly)? ${HIT}\\b(?![^.?!]*\\bby (?:a|the|his|one of his) (?:\\w+ )?${BACK}\\b)`,   // the keeper gets pulled down
  `\\b${BACK}\\b(?!')(?:(?!\\b(?:${FRONT}|${KEEPER}|player|man|lad|he|they|we|it|ball)\\b)[^.?!])*\\b${PASSIVE}(?: \\w+ly)? ${HIT}\\b[^.?!]*\\bby\\b[^.?!]*\\b${FRONT}\\b`,   // the defender is held by the striker
  `(?:^|\\b(?!${PASSIVE}\\b)[\\w']+,? )${HITS}${SMALL} ${KEEPER}\\b(?![^.?!]*\\bby\\b)`,   // he backs into their keeper
].join("|"), "i");
export const attackerFouls = (question) => ATTACKER_FOULS.test(question) && !NOT_THEN.test(question);

// A penalty kick taken after time is up: the half goes on for the kick alone. Not a shoot-out.
const PENALTY = "\\b(?:penalt(?:y|ies)|pens?|spot[- ]kicks?)\\b";
const TIME_UP = "\\b(?:time (?:is|was|has|had)? ?(?:already )?(?:up|over|run out|expired)|time's (?:up|over)|last (?:kick|thing|touch|action)|(?:half|match|game) (?:is|was) (?:only )?extended|extend(?:s|ed)? (?:the )?(?:half|time|match|game)|after (?:the )?(?:90 minutes|(?:full|half)[- ]time|final whistle))\\b";
const AFTER_TIME = new RegExp(`^(?![\\s\\S]*\\bshoot-?out\\b)(?=[\\s\\S]*${PENALTY})(?=[\\s\\S]*${TIME_UP})`, "i");
export const afterTime = (question) => AFTER_TIME.test(question);

// An indirect free kick that ends in the goal: whether someone touched the ball on the way decides it.
export const indirectGoal = (question) => /^(?=[\s\S]*\bindirect\b)(?=[\s\S]*\b(?:goal|net|scor(?:e|es|ed|ing)|goes in|went in)\b)/i.test(question);
