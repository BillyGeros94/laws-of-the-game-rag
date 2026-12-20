"""Export the Chroma index as static files for the Cloudflare back end.

Writes, in the order Chroma returns the chunks (the order the Python search uses):
  functions/_data/chunks.json   every chunk: id, text, context and its metadata
  functions/_data/vectors.bin   the chunk vectors, float32 little-endian, one row per chunk
  functions/_data/index.json    count, dimension, model, query prefix, and checksums

Run from the repository root after src/ingest.py: python tools/export_index.py
"""
import hashlib
import json
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, "src")
from config import MODEL_NAME, QUERY_PREFIX  # noqa: E402
from retrieve import get_collection  # noqa: E402

OUT = Path("functions/_data")
FIELDS = ("title", "doc_type", "status", "date", "filename", "section", "heading", "subheading",
          "page_start", "page_end", "context")


def main():
    stored = get_collection().get(include=["documents", "metadatas", "embeddings"])
    vectors = np.asarray(stored["embeddings"], dtype="<f4")
    norms = np.linalg.norm(vectors, axis=1)
    if not np.allclose(norms, 1, atol=1e-3):
        raise SystemExit("Vectors are expected to have unit length.")

    chunks = []
    for cid, text, meta in zip(stored["ids"], stored["documents"], stored["metadatas"]):
        chunk = {"id": cid, "text": text}
        chunk.update({f: meta.get(f, "") for f in FIELDS})
        chunks.append(chunk)

    OUT.mkdir(parents=True, exist_ok=True)
    chunks_bytes = json.dumps(chunks, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    vector_bytes = vectors.tobytes()
    (OUT / "chunks.json").write_bytes(chunks_bytes)
    (OUT / "vectors.bin").write_bytes(vector_bytes)
    info = {
        "count": len(chunks),
        "dim": int(vectors.shape[1]),
        "model": MODEL_NAME,
        "query_prefix": QUERY_PREFIX,
        "chunks_sha256": hashlib.sha256(chunks_bytes).hexdigest(),
        "vectors_sha256": hashlib.sha256(vector_bytes).hexdigest(),
    }
    (OUT / "index.json").write_bytes(json.dumps(info, indent=2).encode("utf-8") + b"\n")
    print(f"{len(chunks)} chunks, {vectors.shape[1]} dimensions | "
          f"chunks.json {len(chunks_bytes) // 1024} KB, vectors.bin {len(vector_bytes) // 1024} KB")


if __name__ == "__main__":
    main()
