import os
import requests
import json
from dotenv import load_dotenv
from typing import List, Dict, cast
from openai import OpenAI

# Load environment variables from .env if present
try:
    from dotenv import load_dotenv
    load_dotenv()
except ImportError:
    pass

ATTACHMENT_RESPONSES_DIR = "attachment_llm_responses"
VECTOR_DB_PATH = os.getenv("VECTOR_DB_PATH", "vectors.json")
AZURE_OPENAI_EMBEDDING_ENDPOINT = os.getenv("AZURE_OPENAI_EMBEDDING_ENDPOINT")
AZURE_OPENAI_API_KEY = os.getenv("AZURE_OPENAI_API_KEY")

if not AZURE_OPENAI_EMBEDDING_ENDPOINT:
    raise ValueError("AZURE_OPENAI_EMBEDDING_ENDPOINT environment variable is not set. Please check your .env or .env.local file.")
if not AZURE_OPENAI_API_KEY:
    raise ValueError("AZURE_OPENAI_API_KEY environment variable is not set. Please check your .env or .env.local file.")

AZURE_OPENAI_EMBEDDING_ENDPOINT = str(AZURE_OPENAI_EMBEDDING_ENDPOINT)

def get_azure_embedding(text: str) -> List[float]:
    headers = {
        "Content-Type": "application/json",
        "api-key": AZURE_OPENAI_API_KEY,
    }
    data = {"input": text}
    url = cast(str, AZURE_OPENAI_EMBEDDING_ENDPOINT)
    response = requests.post(url, headers=headers, data=json.dumps(data))
    response.raise_for_status()
    return response.json()["data"][0]["embedding"]

def embed_and_store():
    # Load existing DB if exists
    if os.path.exists(VECTOR_DB_PATH):
        with open(VECTOR_DB_PATH, "r", encoding="utf-8") as f:
            db = json.load(f)
    else:
        db = []
    existing_keys = set()
    for v in db:
        if v.get("metadata") and v["metadata"].get("key"):
            existing_keys.add(v["metadata"]["key"])

    new_entries = []
    for fname in os.listdir(ATTACHMENT_RESPONSES_DIR):
        if fname.endswith(".txt") and fname not in existing_keys:
            with open(os.path.join(ATTACHMENT_RESPONSES_DIR, fname), "r", encoding="utf-8") as f:
                text = f.read()
            embedding = get_azure_embedding(text)
            new_entries.append({
                "values": embedding,
                "metadata": {
                    "source": "attachment",
                    "id": fname,
                    "key": fname,
                    "text": text
                }
            })
    if new_entries:
        db.extend(new_entries)
        with open(VECTOR_DB_PATH, "w", encoding="utf-8") as f:
            json.dump(db, f, ensure_ascii=False, indent=2)
        print(f"Embedded and stored {len(new_entries)} new attachment summaries into {VECTOR_DB_PATH}")
    else:
        print("No new attachment summaries to embed.")

if __name__ == "__main__":
    embed_and_store() 