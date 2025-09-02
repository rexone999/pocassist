import os
import requests
import json
from dotenv import load_dotenv
from typing import Tuple
load_dotenv()

JIRA_BASE_URL = os.getenv("JIRA_BASE_URL")
JIRA_EMAIL = os.getenv("JIRA_EMAIL")
JIRA_API_TOKEN = os.getenv("JIRA_API_TOKEN")
VECTOR_DB_PATH = os.getenv("VECTOR_DB_PATH", "vectors.json")
AZURE_OPENAI_EMBEDDING_ENDPOINT = os.getenv("AZURE_OPENAI_EMBEDDING_ENDPOINT")
AZURE_OPENAI_API_KEY = os.getenv("AZURE_OPENAI_API_KEY")

if not JIRA_BASE_URL:
    raise ValueError("JIRA_BASE_URL environment variable is not set. Please check your .env or .env.local file.")
if not JIRA_EMAIL:
    raise ValueError("JIRA_EMAIL environment variable is not set. Please check your .env or .env.local file.")
if not JIRA_API_TOKEN:
    raise ValueError("JIRA_API_TOKEN environment variable is not set. Please check your .env or .env.local file.")
if not AZURE_OPENAI_EMBEDDING_ENDPOINT:
    raise ValueError("AZURE_OPENAI_EMBEDDING_ENDPOINT environment variable is not set. Please check your .env or .env.local file.")
if not AZURE_OPENAI_API_KEY:
    raise ValueError("AZURE_OPENAI_API_KEY environment variable is not set. Please check your .env or .env.local file.")

# Type assertions for linter
JIRA_BASE_URL = str(JIRA_BASE_URL)
JIRA_EMAIL = str(JIRA_EMAIL)
JIRA_API_TOKEN = str(JIRA_API_TOKEN)
AZURE_OPENAI_EMBEDDING_ENDPOINT = str(AZURE_OPENAI_EMBEDDING_ENDPOINT)

def fetch_jira_issues(project_key):
    url = f"{JIRA_BASE_URL}/rest/api/3/search"
    headers = {"Accept": "application/json"}
    auth: Tuple[str, str] = (JIRA_EMAIL, JIRA_API_TOKEN)
    params = {"jql": f"project={project_key}", "maxResults": 100}
    resp = requests.get(url, headers=headers, params=params, auth=auth)
    resp.raise_for_status()
    issues = resp.json().get("issues", [])
    return [
        {
            "id": issue["id"],
            "key": issue["key"],
            "summary": issue["fields"].get("summary", ""),
            "description": issue["fields"].get("description", ""),
        }
        for issue in issues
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

def embed_and_store(issues):
    texts = [f"{i['summary']} {i['description']}" for i in issues]
    vectors = [get_azure_embedding(t) for t in texts]
    data = []
    for i, t, v in zip(issues, texts, vectors):
        print(f"Ingesting Jira issue: {i['key']} - {i['summary']}")
        data.append({
            "values": v,
            "metadata": {
                "source": "jira",
                "id": i["id"],
                "key": i["key"],
                "text": t
            }
        })
    # Load existing DB if exists
    if os.path.exists(VECTOR_DB_PATH):
        with open(VECTOR_DB_PATH, "r", encoding="utf-8") as f:
            db = json.load(f)
    else:
        db = []
    db.extend(data)
    with open(VECTOR_DB_PATH, "w", encoding="utf-8") as f:
        json.dump(db, f, ensure_ascii=False, indent=2)
    print(f"Ingested {len(issues)} Jira issues into {VECTOR_DB_PATH}")

if __name__ == "__main__":
    print("Jira ingestion script started.")
    project_key = input("Enter Jira project key: ").strip()
    issues = fetch_jira_issues(project_key)
    embed_and_store(issues)
