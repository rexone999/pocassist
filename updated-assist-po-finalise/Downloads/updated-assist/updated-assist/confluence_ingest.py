import os
import pickle
import requests
import json
from dotenv import load_dotenv
load_dotenv()

CONFLUENCE_BASE_URL = os.getenv("CONFLUENCE_BASE_URL")
CONFLUENCE_USER_EMAIL = os.getenv("CONFLUENCE_USER_EMAIL")
CONFLUENCE_API_TOKEN = os.getenv("CONFLUENCE_API_TOKEN")
VECTOR_DB_PATH = os.getenv("VECTOR_DB_PATH", "vector_db.pkl")
AZURE_OPENAI_EMBEDDING_ENDPOINT = os.getenv("AZURE_OPENAI_EMBEDDING_ENDPOINT")
AZURE_OPENAI_API_KEY = os.getenv("AZURE_OPENAI_API_KEY")

def fetch_confluence_pages(space_key):
    url = f"{CONFLUENCE_BASE_URL}/rest/api/content"
    params = {"spaceKey": space_key, "expand": "body.storage", "limit": 100}
    auth = (CONFLUENCE_USER_EMAIL, CONFLUENCE_API_TOKEN)
    resp = requests.get(url, params=params, auth=auth)
    resp.raise_for_status()
    pages = resp.json().get("results", [])
    return [
        {
            "id": page["id"],
            "title": page["title"],
            "content": page["body"]["storage"]["value"],
        }
        for page in pages
    ]

def get_azure_embedding(text):
    headers = {
        "Content-Type": "application/json",
        "api-key": AZURE_OPENAI_API_KEY,
    }
    data = {"input": text}
    response = requests.post(AZURE_OPENAI_EMBEDDING_ENDPOINT, headers=headers, data=json.dumps(data))
    response.raise_for_status()
    return response.json()["data"][0]["embedding"]

def embed_and_store(pages):
    texts = [f"{p['title']} {p['content']}" for p in pages]
    vectors = [get_azure_embedding(t) for t in texts]
    data = []
    for p, t, v in zip(pages, texts, vectors):
        print(f"Ingesting page: {p['title']}")
        data.append({"source": "confluence", "id": p["id"], "title": p["title"], "text": t, "vector": v})
    # Load existing DB if exists
    if os.path.exists(VECTOR_DB_PATH):
        with open(VECTOR_DB_PATH, "rb") as f:
            db = pickle.load(f)
    else:
        db = []
    db.extend(data)
    with open(VECTOR_DB_PATH, "wb") as f:
        pickle.dump(db, f)
    print(f"Ingested {len(pages)} Confluence pages into {VECTOR_DB_PATH}")

if __name__ == "__main__":
    space_key = input("Enter Confluence space key: ").strip()
    pages = fetch_confluence_pages(space_key)
    embed_and_store(pages)
