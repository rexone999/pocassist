# semantic_search.py
# Brute-force cosine similarity search for RAG (no FAISS, Python 3.12 compatible)

import os
import pickle
import numpy as np
import requests
import json
from dotenv import load_dotenv
load_dotenv()

VECTOR_DB_PATH = os.getenv("VECTOR_DB_PATH", "vector_db.pkl")
SIM_THRESHOLD = 0.3
AZURE_OPENAI_EMBEDDING_ENDPOINT = os.getenv("AZURE_OPENAI_EMBEDDING_ENDPOINT")
AZURE_OPENAI_API_KEY = os.getenv("AZURE_OPENAI_API_KEY")

def cosine_similarity(a, b):
    """Compute cosine similarity between two vectors."""
    return np.dot(a, b) / (np.linalg.norm(a) * np.linalg.norm(b))

def get_azure_embedding(text):
    if not AZURE_OPENAI_EMBEDDING_ENDPOINT:
        print("Error: AZURE_OPENAI_EMBEDDING_ENDPOINT is not set in the environment.")
        return None
    headers = {
        "Content-Type": "application/json",
        "api-key": AZURE_OPENAI_API_KEY,
    }
    data = {"input": text}
    response = requests.post(AZURE_OPENAI_EMBEDDING_ENDPOINT, headers=headers, data=json.dumps(data))
    response.raise_for_status()
    return response.json()["data"][0]["embedding"]

def search(prompt):
    if not os.path.exists(VECTOR_DB_PATH):
        print(f"No vector DB found at {VECTOR_DB_PATH}. Please run the ingestion script first.")
        return
    with open(VECTOR_DB_PATH, "rb") as f:
        db = pickle.load(f)
    prompt_vec = get_azure_embedding(prompt)
    if prompt_vec is None:
        print("Error: Could not get embedding for the prompt. Aborting search.")
        return
    results = []
    for entry in db:
        # Defensive: check for required keys and valid vector
        if "vector" not in entry or not isinstance(entry["vector"], (list, np.ndarray)):
            print(f"Warning: Skipping entry with missing or invalid 'vector': {entry.get('id', 'unknown')}")
            continue
        try:
            sim = cosine_similarity(prompt_vec, entry["vector"])
        except Exception as e:
            print(f"Warning: Error computing similarity for entry {entry.get('id', 'unknown')}: {e}")
            continue
        if sim >= SIM_THRESHOLD:
            results.append((sim, entry))
    results.sort(reverse=True, key=lambda x: x[0])
    if results:
        print(f"RAG: Found {len(results)} relevant entries (similarity >= {SIM_THRESHOLD}):")
        for sim, entry in results:
            print(f"  - Source: {entry.get('source', 'unknown')}, ID: {entry.get('id', 'unknown')}, Similarity: {sim:.2f}")
            print(f"    Text: {entry.get('text', '')[:200]}...\n")
    else:
        print(f"RAG: No relevant content found (similarity >= {SIM_THRESHOLD}).")

if __name__ == "__main__":
    print("Brute-force semantic search (no FAISS, Python 3.12 compatible)")
    prompt = input("Enter your prompt: ").strip()
    search(prompt)
