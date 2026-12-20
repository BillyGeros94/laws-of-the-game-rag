"""Does Cloudflare Workers AI embed questions the way the Python model does?

For every parity case (tests/parity/fixtures.json) the query text the search embeds is sent
to Workers AI (@cf/baai/bge-small-en-v1.5) with each pooling method; the vectors are
normalised and compared with the Python ones by cosine similarity. The best method's vectors
are written to tests/parity/workers_ai_vectors.json for the JavaScript search test.

Needs CF_ACCOUNT_ID and CF_API_TOKEN (a token with Workers AI read access) in the environment.
Run from the repository root: python tests/parity/workers_ai_parity.py
"""
import json
import os
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

import numpy as np

sys.path.insert(0, "src")
from config import QUERY_PREFIX  # noqa: E402

MODEL = "@cf/baai/bge-small-en-v1.5"
FIXTURES = Path("tests/parity/fixtures.json")
OUT = Path("tests/parity/workers_ai_vectors.json")
BATCH = 50
GATE = 0.999   # lowest acceptable cosine similarity to the Python vector


def embed(texts, pooling):
    account, token = os.environ["CF_ACCOUNT_ID"], os.environ["CF_API_TOKEN"]
    base = os.environ.get("CF_API_BASE", "https://api.cloudflare.com/client/v4")   # a test server for a dry run
    url = f"{base}/accounts/{account}/ai/run/{MODEL}"
    vectors = []
    for start in range(0, len(texts), BATCH):
        body = {"text": texts[start:start + BATCH]}
        if pooling:
            body["pooling"] = pooling
        req = urllib.request.Request(url, data=json.dumps(body).encode(), method="POST",
                                     headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"})
        for attempt in range(3):
            try:
                with urllib.request.urlopen(req, timeout=60) as r:
                    data = json.load(r)
                break
            except urllib.error.HTTPError as e:
                detail = e.read().decode("utf-8", "replace")[:300]
                if e.code in (429, 500, 502, 503) and attempt < 2:
                    time.sleep(5)
                    continue
                sys.exit(f"Workers AI answered {e.code}: {detail}")
        if not data.get("success", True):
            sys.exit(f"Workers AI error: {data.get('errors')}")
        result = data["result"]
        if start == 0:
            print(f"  pooling={pooling or 'default'}: shape {result.get('shape')}, keys {sorted(result)}")
        vectors.extend(result["data"])
    v = np.asarray(vectors, dtype=np.float64)
    return v / np.linalg.norm(v, axis=1, keepdims=True)


def main():
    cases = json.loads(FIXTURES.read_text(encoding="utf-8"))["cases"]
    hybrid_texts = [QUERY_PREFIX + c["corrected"] for c in cases]
    dense_texts = [QUERY_PREFIX + c["question"] for c in cases]
    python = np.asarray([c["vector_hybrid"] for c in cases], dtype=np.float64)

    results = {}
    for pooling in ("cls", "mean", None):
        try:
            v = embed(hybrid_texts, pooling)
        except SystemExit as e:
            print(f"  pooling={pooling}: {e}")
            continue
        cos = (v * python).sum(axis=1)
        results[pooling] = (cos, v)
        worst = int(np.argmin(cos))
        print(f"  pooling={pooling or 'default'}: cosine min {cos.min():.6f}, mean {cos.mean():.6f}, "
              f"below {GATE}: {(cos < GATE).sum()} of {len(cos)} | worst: {cases[worst]['question'][:50]!r}")

    if not results:
        sys.exit("No pooling method worked.")
    best = max(results, key=lambda k: results[k][0].min())
    cos, v = results[best]
    dense = embed(dense_texts, best)
    OUT.write_text(json.dumps({"pooling": best, "model": MODEL,
                               "hybrid": v.tolist(), "dense": dense.tolist()}), encoding="utf-8")
    verdict = "PASS" if cos.min() >= GATE else "FAIL"
    print(f"\nbest pooling: {best or 'default'} | lowest cosine {cos.min():.6f} | gate {GATE}: {verdict}")
    print(f'vectors written to {OUT}; now run: node --test "tests/parity/*.test.mjs"')


if __name__ == "__main__":
    main()
