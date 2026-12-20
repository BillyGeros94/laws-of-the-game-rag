# Ask the Laws

Describe something that happened on a football pitch and get the referee's answer from the Laws of the Game 2026/27, with the words it relies on quoted and the decision drawn on a pitch. When the Laws don't settle it, it says so.

**[Ask a question → ask-the-laws.pages.dev](https://ask-the-laws.pages.dev)**

![An answer with its call, the quoted Law, the drawing and the passages behind it](docs/answer.png)

A language model asked about football rules will answer confidently from memory, including from old editions. This system may only use passages it has just retrieved, and code checks what it wrote before any decision is shown.

## What happens to a question

```mermaid
flowchart LR
    Q[Question] --> S[Search<br/>by meaning and by words]
    S --> G[Grade<br/>which passages answer it?]
    G --> A[Answer<br/>from those passages only]
    A --> C[Call<br/>offside, penalty, red card…]
    C --> V{Proven?}
    V -->|yes| D[Call shown and drawn]
    V -->|no| N[Answer without a call]
```

1. **Search.** An embedding search finds passages that mean the same as the question, and a keyword search (BM25) finds those that share its words. Merged, the best 16 of 293 go on. Fan terms are translated first ("dive" to simulation, "booked" to caution) and typing errors corrected. A question far from anything in the Laws is refused here.
2. **Grade.** `gpt-oss-20b` scores each passage from 0 to 3 for whether it states the rule. At most six go on, so a simple question gets one or two and a question that needs two rules can get both.
3. **Answer.** `gpt-oss-120b` writes from those passages alone and cites each one. If they don't hold the answer it must use a fixed sentence: "The provided documents do not contain this."
4. **Call.** `qwen3.8-27b` reads the finished answer and names the decision, choosing from a fixed list.
5. **Check.** This part is code. The call must quote a passage that was really retrieved, word for word, from a Law that can make that decision. If any check fails, the call is dropped and the answer stands without it. Quotes in the answer are marked only where they are found in the source.

## How good is it?

Tested in December 2026 on 27 questions kept apart while the system was built, each with its expected call and the words of the Law behind it:

| | Result |
|---|---:|
| Handled correctly | **21 of 27 (78%)** |
| Match situations given the right call | 17 of 23 |
| Match situations shown a wrong call | 1 of 23 |
| Questions the Laws can't answer, refused | 4 of 4 |

Of the six misses, three were given no call, two were given one outcome where it depends, and one was given a wrong call. **The design aims to fail that way:** an answer without a verdict is less harmful than a confident wrong one.

It is a small set, so one question moves the score by almost four points. The system has been improved since, and the next test will use new questions.

An earlier version answered 19.5 of 21 questions correctly on the set it was developed with ([results](data/eval/results_graded.csv)). That figure flatters it, which is why the one above comes from unseen questions.

## Decisions that shaped it

- **Passages follow the Laws, not a word count.** Each one stays inside a Law, section and sub-heading, and long lists are split into small groups that keep their opening line ("A player is cautioned if they:"). Search uses the short passage, while the answer is written from the whole section around it.
- **The struck-through pages are left out.** The book lists every change with the deleted words crossed out. Text extraction loses the line and keeps the words ("a maximum of six eight may be used"), so old rules would have become sources.
- **Grading made the difference in retrieval.** On the development questions, search alone found the right passage for 18 of 21, with or without keywords. With the grader it was 19 or 20, depending on the run.
- **The grader can't refuse on its own.** It sometimes scores every passage 0, including the right one. When that happens the best search results still go to the answering model.
- **Naming the call is a separate step.** Asking the answering model for a verdict as well would have meant changing a prompt that already worked. A second model reads the answer instead, and code checks it.
- **Python and JavaScript must agree.** The index and the evaluation are in Python and the live system runs in JavaScript. Tests compare the two on search results, prompts and corrected spelling.

## Limits

- It judges the situation as described. Many decisions depend on details or on the referee's opinion, and then it says so.
- It knows the Laws of the Game 2026/27, IFAB circulars 32 to 34 and two trial protocols. Competition rules, suspensions and match news are outside it.
- About 30 pages have diagrams, such as the handball ones, and only their words are read.
- The pitch drawings show a typical case of the call, not the exact situation.
- English only.
- The language models run on a free quota, so at busy times it asks you to try again.

It is an independent project, not affiliated with The IFAB. For a real match decision, check the Laws.

## Run it

Python 3.13, and a free API key from [Groq](https://console.groq.com) for the language models. The built index is in the repository.

```bash
python -m venv .venv
source .venv/bin/activate            # Windows (Git Bash): source .venv/Scripts/activate
pip install -r requirements.txt
export GROQ_API_KEY="your-key"       # never commit it

python src/rag.py "How many substitutes are allowed in a match?"
python src/eval.py --retrieval-only --mode dense   # or hybrid, or grade
pip install pytest && python -m pytest tests    # needs no model and no key
```

To rebuild the index, download the documents listed in [SOURCES.md](data/SOURCES.md) into `data/raw/`, then run:

```bash
python src/parse.py && python src/clean.py && python src/chunk.py && python src/ingest.py
python tools/export_index.py         # the index as files for the site
python tools/build_pages.py          # the Laws pages
```

The site runs on Cloudflare Pages. It needs a Workers AI binding `AI` for the embeddings, a KV binding `ANSWERS` for saved answers, and the secrets `GROQ_API_KEY` and `TURNSTILE_SECRET`.

## What is where

| Folder | Contents |
|---|---|
| `src/` | The Python pipeline, from PDF to index to answer, and the evaluation |
| `functions/` | The live system: search, grading, answering, the call and its checks |
| `web/` | The site, with a page for each of the 17 Laws |
| `data/eval/` | The questions and the graded results |
| `tests/` | Unit tests, and the Python against JavaScript comparison |
| `index/`, `data/processed/` | The search index and the passages it holds |

## Licence

The code is under the [MIT License](LICENSE). The Laws of the Game, the circulars and the protocols belong to The IFAB and are not covered by it: see [SOURCES.md](data/SOURCES.md). Questions are sent to Groq to be answered and answers are saved for 180 days, so don't enter anything personal.
