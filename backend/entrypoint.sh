#!/bin/sh
set -e

DATA_DIR="${DATA_DIR:-/app/data}"

# Seed databases on first boot only
if [ ! -f "${DATA_DIR}/ecommerce.db" ]; then
  echo "[entrypoint] First boot — seeding databases…"
  python setup_db.py
  echo "[entrypoint] Databases ready."
else
  echo "[entrypoint] Databases already exist, skipping seed."
fi

# Warm up ChromaDB so the PersistentClient loads the (already downloaded)
# ONNX model into memory before the first user request arrives.
echo "[entrypoint] Warming up ChromaDB collections…"
python - <<'PYWARM'
import os, sys
DATA_DIR = os.environ.get("DATA_DIR", "/app/data")
CHROMA_PATH = os.path.join(DATA_DIR, "chroma_db")
try:
    import chromadb
    client = chromadb.PersistentClient(path=CHROMA_PATH)
    for name in ("store_policies", "past_incidents"):
        try:
            col = client.get_collection(name)
            col.query(query_texts=["warm-up"], n_results=1)
            print(f"[entrypoint]   {name}: warm-up OK")
        except Exception as e:
            print(f"[entrypoint]   {name}: skipped ({e})")
except Exception as e:
    print(f"[entrypoint] ChromaDB warm-up error (non-fatal): {e}", file=sys.stderr)
PYWARM
echo "[entrypoint] Ready."

exec uvicorn main:app --host 0.0.0.0 --port 8000
