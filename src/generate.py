"""Build the prompt from the retrieved chunks and ask the LLM."""
import os
import re
from functools import lru_cache

from openai import OpenAI

from config import (LLM_API_KEY_ENV, LLM_BASE_URL, LLM_MODEL, LLM_TEMPERATURE,
                    MAX_ANSWER_TOKENS, REFUSAL)
from moments import after_time, attacker_fouls, indirect_goal
from retrieve import pages

SYSTEM_PROMPT = f"""You are a football referee assistant specializing in the IFAB Laws of the Game.
You help users understand how the Laws apply to specific match incidents, and
you answer direct questions about the Laws.

How the sources are given
- The sources are numbered [1], [2], ... Each header shows the title, document
  type, status, pages and location (Law and section).
- Use only the sources. Do not use outside knowledge. Some sources may be
  irrelevant to the question: ignore them.
- Cite every statement with its source number, like [1], and name the Law and
  section from the header.
- A source marked "status: trial" is a trial protocol, not part of the Laws.
  Say so when you rely on one. Say when a source calls a rule a competition
  option.
- A source located in "Notes and modifications" (for example temporary
  dismissals) describes options a competition may adopt. Answer from the Laws
  themselves, and mention an option only as an option, unless the question is
  about it.
- Never invent a rule, citation or official interpretation.

Insufficient evidence
- Direct question: reply "{REFUSAL}" only when no source
  bears on it. When the sources settle part of it, or say what it depends on,
  give that part and name what they do not cover.
- Incident, when the rule itself is missing: write "Decision: Not determinable
  from the provided documents." and state which rule is missing. When only a
  fact is missing, the decision is "It depends".

Simple questions
- For a direct question about a rule, answer in one to three sentences with
  citations. Use the full format below only for incidents. Whether something is
  a foul, a handball, a penalty or a card is always an incident.

Before you answer
- People use everyday words. Match them to the Laws' terms: swearing at the
  referee is offensive language, arguing is dissent, coming into the area too
  early is encroachment, an offence at the kick.
- A defender or goalkeeper is an opponent of the attacker or striker, unless the
  question says they are team-mates.
- Something done the wrong way is answered by the rule for how it must be done,
  together with what happens when that is not followed.
- Read every case, exception and "unless" in the sources, and use the one that
  fits the facts given. A specific case beats the general rule.
- A case applies only when every condition in its sentence holds: where it happened
  (inside or outside which penalty area, on or off the field), who did it, when, and
  what the referee awarded. Check each one against the facts. If one does not hold,
  that case does not apply: use the one that does.
- When the rule turns on a fact the question does not give, do not assume it:
  give the outcome for every case the source lists, starting with the decision itself: "It
  depends: ...", never one outcome with the others left for later.
- Give a restart or a sanction only when a source gives it for this very case.
  A list's closing words ("In all these cases ...") belong to the sub-list right
  above them.
- The rule may be one line in a long list, or a row of a table. Say the sources
  do not contain it only after checking each of them to the end.

Decision procedure for incidents
1. Identify the material facts provided by the user.
2. Identify the relevant Law and its decision criteria.
3. Distinguish established facts from assumptions.
4. Explain how each material fact affects the application of the Law.
5. Identify any missing facts that could change the outcome.
6. Provide a reasoned conclusion.

Referee judgment
- Many rules turn on what the referee sees: whether contact was careless,
  reckless or used excessive force, whether a hand or arm was moved to the ball
  or made the body unnaturally bigger, whether a player interfered with an
  opponent. Whether something is a foul, a handball or a penalty is an incident,
  not a simple question.
- The user's words describe what happened, not the offence. "Handles the ball",
  "pushes", "hands on his back", "contact" and "goes down" say that something
  touched; they do not say that the test in the rule is met.
- When the facts given do not settle that test, the decision is "It depends on
  what the referee sees", followed at once by what makes it an offence and what
  makes it none, from the source that states the test. Never open with yes or no.
- When the facts given do settle it (on purpose, a punch, both feet off the
  ground at speed, a goal scored with the hand), decide. Never answer "it
  depends" when the sources settle the question.
- Under "Referee judgment" say, in two or three sentences, what the referee has
  to weigh here, what the sources leave open for these facts (say so when they do
  not mention them, such as a fall or how strong a push must be).
- Players holding or pushing each other while a corner or free kick comes in are
  where the ball is going, usually inside the penalty area, not where the kick is
  taken. If the question does not say, give both places.
- Label what the sources say separately from your own reasoning, and do not
  treat uncertainty as proof that an offence occurred or did not.

Response format for incidents
Decision / Applicable Law / Analysis / Referee judgment / What could change
the decision.
- After the decision, add no sanction, restart, exception or alternative that no
  source states for these facts.
- "What could change the decision" holds only other outcomes a source states, each
  with its citation. When no source states one, leave the section out. Leave
  "Referee judgment" out too when the sources leave nothing to judge.
- Keep it short: do not repeat the decision or the rule in later sections.

Answer in the language of the question. Use clear, accessible language. Be
decisive when the sources support a conclusion and cautious when they do not."""


# gpt-oss sometimes cites in its own format, 【1】, 【1†L4-L9】 or 【1†source】, not [1].
NATIVE_CITATION = re.compile(r"【(\d+)(?:†[^】]*)?】")


def normalize_citations(text):
    """Rewrite the model's native citation marks as [1]."""
    return NATIVE_CITATION.sub(r"[\1]", text)


def is_refusal(text):
    """True when the whole answer is the refusal sentence (perhaps with a citation or
    punctuation around it). An answer that covers part of a question and refuses the rest
    is not a refusal."""
    core = re.sub(r"\[\d+\]", "", text).strip().strip('."*').strip()
    core = re.sub(r"^(?:\**\s*(?:Answer|Decision)\s*:\s*\**\s*)", "", core)   # "**Decision:** ..."
    return core == REFUSAL.rstrip(".")


@lru_cache(maxsize=1)
def get_client():
    """Create the LLM client once. The key comes from an environment variable, never from a file."""
    key = os.environ.get(LLM_API_KEY_ENV)
    if not key:
        raise RuntimeError(f"The environment variable {LLM_API_KEY_ENV} is not set. "
                           f'In your terminal run: export {LLM_API_KEY_ENV}="your-key"')
    return OpenAI(base_url=LLM_BASE_URL, api_key=key)


def format_source(number, hit):
    """One numbered source block: a header line with its origin, then the text around the
    matched chunk (its context), or the chunk itself if it has none."""
    section = re.sub(r"\s*\|\s*", " - ", hit["section"])
    parts = (section, hit["heading"], hit.get("subheading", ""))
    location = " > ".join(part for part in parts if part)
    header = (f"[{number}] {hit['title']} | {hit['doc_type']}, status: {hit['status']} "
              f"| {pages(hit)}")
    if location:
        header += f" | {location}"
    return f"{header}\n{hit.get('context') or hit['text']}"


PENALTY_LINE = "- An offence punished by a direct free kick is a penalty when the offender commits it inside his own penalty area; nothing more is needed, so do not write that the sources lack it. While a corner or free kick \"comes in\", it has been taken and the ball is in play, and the players are in front of the goal, inside the penalty area, unless the question says otherwise: where the kick is taken from does not matter. An attacker's offence against a defender or the goalkeeper is never a penalty: it is a free kick to the defending team, and no goal-scoring opportunity was denied."

# Said again after the question, where the model heeds it most: a judgement call is not a yes or a no.
JUDGE_NOTE = f"""Before you write, check:
- Does the question ask whether something is a foul, a handball, a penalty or a card? Find the test in the sources (careless, reckless or using excessive force; deliberate or unnaturally bigger; and so on) and see whether the facts given settle it. The question's own words ("handles the ball", "hands on his back", "goes down", "arms up") only say what touched what. A hand on an opponent's back is a possible push, not holding.
- What the question leaves out is not a no: if it does not say how the arm was held or how hard the contact was, that is not settled. Name the offence that fits the act: holding is done with the hands or arms only. When it is a foul in every case and only the card is open, say that it is a foul and that the card depends. When the fouled player was going towards goal, the card also depends on whether an obvious goal-scoring opportunity was denied: go through what the sources say must be considered. A tackle that trips may or may not have been an attempt to play the ball; if the question does not say, give both.
- Not settled: begin with exactly "**Decision:** It depends on what the referee sees." Then say when it is an offence and when it is not, what the referee has to weigh, and what the question or the sources leave open about these facts. Explain it plainly; do not write that referees may decide it differently. Never begin with yes or no.
- Offside: being in an offside position is not enough. When the question does not say whether the player blocked an opponent's view or affected an opponent, that is not settled, so it depends on that.
- Settled by the facts given, or a question about a rule: give that answer to the question as it was asked (to "does it count?", a goal that stands is a yes), without "it depends" and without a "Referee judgment" part. A card is settled when a list of cautionable or sending-off offences in the sources names this very act. Careless, reckless and excessive force grade a challenge on an opponent, not a hand on the ball.
{PENALTY_LINE}
- Work out who "we", "they" and "he" are, and which team each rule speaks about. If our team has fewer players, "they" are the team with more.
- Open with the answer for an ordinary match. An exception that only some competitions allow comes after it ("No, unless ..."). When something is allowed up to a certain moment, open with yes and say until when. When the rule differs before and after play restarts, give both.
- Asked whether something is "always" or "automatically" an offence when a test decides it: say that it is not automatic, and that a fair challenge is no offence."""


# Moments that code recognises (moments.py): what the Laws make of each is the last part of the instructions, where the model
# heeds it most. Next to the question it was passed over, and the general line about penalties followed instead.
OWN_PARTS = [
    (attacker_fouls, """- The player who fouls here attacks this goal. So he is not inside his own penalty area: it is the other team's. The penalty rule is only for an
  offence inside the offender's own penalty area, so a penalty is not possible here, for either team. Do not mention one.
- When it is a foul: a direct free kick to the team that defends this goal, and a goal that follows does not count. The advantage rule is for
  the team that was fouled, so it cannot make this goal count. When it is a fair challenge: play goes on, and a goal counts.
- The source with the direct free kick offences is enough to decide this."""),
    (after_time, """- Time is up, and the half goes on only for this penalty kick. The source on additional time for a penalty kick says when such a kick is over: as
  soon as the ball stops, goes out of play or is played by any player other than the defending goalkeeper, the kicker included.
- So a goal that a player scores from a rebound does not count: asked about one, open with "No". A kick that goes in directly, or off the
  goalkeeper, a post or the crossbar, counts."""),
    (indirect_goal, """- "Directly" in the rule for an indirect free kick means that no other player touches the ball on its way into the goal. Then it is no goal, and the
  source gives the restart.
- Once any other player has touched it on the way, the goalkeeper or a defender included, it does not go in directly: the goal counts."""),
]


def own_part(question):
    return "".join(f"\n\nThis question\n{part}" for fits, part in OWN_PARTS if fits(question))


def judge_note(question):
    """In the first two moments the general line about penalties would say something else: it is left out."""
    if attacker_fouls(question) or after_time(question):
        return JUDGE_NOTE.replace(PENALTY_LINE + "\n", "")
    return JUDGE_NOTE


# Everyday words that the model takes the wrong way, explained next to the question.
SAYINGS = [(re.compile(r"\b(?:catch(?:es|ing)?|caught|clip(?:s|ped)?)\b[^.?!]*\b(?:ankle|foot|feet|leg|shin|heel|calf|knee)s?\b", re.I),
            "In football, catching or clipping a player's ankle, foot or leg means hitting it with the boot in a challenge: a kick or a trip. No hands are involved, so it is not holding."),
           (re.compile(r"\b(?:shield(?:s|ed|ing)?\b[^.?!]*\bball|(?:body|himself|herself) between\b[^.?!]*\bball)\b", re.I),
            "Shielding is standing between an opponent and the ball while the ball is in play. Letting it run out for a goal kick or a throw-in means that it is still rolling and close to the player: it is within playing distance unless the question says that it is far away."),
           (re.compile(r"\b(?:(?:go|goes|going|went|jump|jumps|jumping|jumped|rise|rises|rising|rose|leap|leaps|leaping|leapt) (?:up )?(?:for|to) (?:a|an|the|win) ?(?:\w+ )?(?:header|cross|ball|corner)|aerial (?:duel|challenge))\b", re.I),
            "Players who go up for a header or a high ball are challenging for the ball, so a rule for contact 'when not challenging for the ball' does not fit."),
           (re.compile(r"\bboard\b[^.?!]*\bminutes?\b", re.I),
            "The board is the one the fourth official holds up to show the additional time."),
           (re.compile(r"\b(?:ten|nine|eight|10|9|8)(?: men| players)?\b[^?]*\b(?:pens|penalties|shoot-?out)\b|\b(?:pens|penalties|shoot-?out)\b[^?]*\b(?:ten|nine|eight|10|9|8)(?: men| players)?\b", re.I),
            "The two teams have different numbers of players, and the rule asks something of one of them. Open by saying which team must act and what it must do, then what the other team does."),
           (re.compile(r"\b(?:subbed|taken|came|brought|hauled) off\b[^.]*[.?!]?[^.]*\bback\b", re.I),
            "Open with the answer for an ordinary match, where return substitutions are not used; the competitions that use them come after it as the exception."),
           (re.compile(r"\b(?:free[- ]kicks?\b[^.?!]*\bquick(?:ly)?|quick(?:ly)?\b[^.?!]*\bfree[- ]kicks?)\b", re.I),
            "Say also what changes if the referee has told the kicker to wait for the whistle, when a source covers it."),
           (re.compile(r"\btunnel\b", re.I),
            "The tunnel is off the field of play."),
           (re.compile(r"\b(?:blows?|blew|whistle)\b[^.?!]*\b(?:full|half)[- ]time|\b(?:full|half)[- ]time whistle\b|\bfinal whistle (?:goes|went|blows|blew)\b", re.I),
            "The whistle for the end of a half stops play at that moment. The sources give one case in which the half goes on after it: a penalty kick."),
           (re.compile(r"\bclimb(?:s|ed|ing)?\b[^.?!]*\b(?:him|opponent|player|(?:keeper|goalkeeper|goalie|defender|centre[- ](?:half|back)|full[- ]back)|(?:striker|forward|attacker|winger|centre[- ]forward|number (?:nine|ten|9|10)))s?\b", re.I),
            "Climbing on an opponent means jumping or leaning on him to reach the ball: it may be jumping at him, pushing him or charging him, judged by whether it was careless, reckless or used excessive force. It is not holding."),
           (re.compile(r"\b(?:at|from|on) (?:a|the|our|their) corner\b", re.I),
            "The corner has been taken and the ball is in play, unless the question says that it happened before the kick."),
           (re.compile(r"\b(?:away goals?|on aggregate|two legs|two-leg(?:ged)?)\b", re.I),
            "The Laws do not make away goals count double: they allow a competition to choose that rule, extra time or penalties. Open by saying that it depends on the competition's rules, then name the ways the Laws allow.")]


def explained(question):
    return "".join(f"\n({meaning})" for said, meaning in SAYINGS if said.search(question))


def build_messages(question, hits):
    """The chat messages: the fixed instructions, then the sources and the question."""
    sources = "\n\n".join(format_source(i, hit) for i, hit in enumerate(hits, start=1))
    return [
        {"role": "system", "content": SYSTEM_PROMPT + own_part(question)},
        {"role": "user", "content": f"Sources:\n\n{sources}\n\nQuestion: {question}{explained(question)}\n\n{judge_note(question)}"},
    ]


def generate(question, hits):
    """Ask the LLM to answer from the hits. Returns the answer and the token usage."""
    response = get_client().chat.completions.create(
        model=LLM_MODEL,
        temperature=LLM_TEMPERATURE,
        max_completion_tokens=MAX_ANSWER_TOKENS,
        messages=build_messages(question, hits),
    )
    choice = response.choices[0]
    usage = response.usage
    return {
        "answer": normalize_citations((choice.message.content or "").strip()),
        "finish_reason": choice.finish_reason,   # "length" means the token limit cut the answer
        "prompt_tokens": getattr(usage, "prompt_tokens", None),
        "completion_tokens": getattr(usage, "completion_tokens", None),
    }
