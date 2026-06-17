"""Shared configuration: paths, LLM client, ChromaDB client."""
import os
from typing import Optional, Any
from dotenv import load_dotenv

load_dotenv()

# ── LangSmith tracing ──────────────────────────────────────────────────────────
if os.getenv("LANGCHAIN_API_KEY"):
    os.environ.setdefault("LANGCHAIN_TRACING_V2", "true")
    os.environ.setdefault("LANGCHAIN_PROJECT", os.getenv("LANGCHAIN_PROJECT", "opsbrain"))
    os.environ.setdefault("LANGCHAIN_ENDPOINT", "https://api.smith.langchain.com")

from langchain_openai import AzureChatOpenAI
import chromadb

_HERE     = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR  = os.environ.get("DATA_DIR", _HERE)
DB_PATH   = os.path.join(DATA_DIR, "ecommerce.db")
CHROMA_PATH = os.path.join(DATA_DIR, "chroma_db")
CHECKPOINT_PATH = os.path.join(DATA_DIR, "checkpoints.db")

# Cache ChromaDB client at module level
_chroma_client: Optional[Any] = None


def _get_chroma() -> chromadb.PersistentClient:
    global _chroma_client
    if _chroma_client is None:
        _chroma_client = chromadb.PersistentClient(path=CHROMA_PATH)
    return _chroma_client


llm = AzureChatOpenAI(
    azure_endpoint=os.getenv("DIAL_ENDPOINT"),
    api_key=os.getenv("DIAL_API_KEY"),
    azure_deployment=os.getenv("DIAL_DEPLOYMENT"),
    api_version=os.getenv("DIAL_API_VERSION"),
    temperature=0,
)
