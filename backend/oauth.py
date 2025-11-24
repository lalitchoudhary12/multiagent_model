import json
import os
from typing import Optional
from google_auth_oauthlib.flow import Flow
from google.oauth2.credentials import Credentials
from config import settings

# token store path
TOKEN_FILE = settings.token_store_file

def _ensure_token_store():
    if not os.path.exists(TOKEN_FILE):
        with open(TOKEN_FILE, "w") as f:
            json.dump({}, f)

def save_tokens(user_email: str, creds: Credentials):
    _ensure_token_store()
    with open(TOKEN_FILE, "r+") as f:
        data = json.load(f)
        data[user_email] = {
            "token": creds.token,
            "refresh_token": creds.refresh_token,
            "token_uri": creds.token_uri,
            "client_id": creds.client_id,
            "client_secret": creds.client_secret,
            "scopes": creds.scopes
        }
        f.seek(0)
        json.dump(data, f, indent=2)
        f.truncate()

def load_tokens(user_email: str) -> Optional[Credentials]:
    if not os.path.exists(TOKEN_FILE):
        return None
    with open(TOKEN_FILE, "r") as f:
        data = json.load(f)
    info = data.get(user_email)
    if not info:
        return None
    creds = Credentials(
        token=info.get("token"),
        refresh_token=info.get("refresh_token"),
        token_uri=info.get("token_uri"),
        client_id=info.get("client_id"),
        client_secret=info.get("client_secret"),
        scopes=info.get("scopes"),
    )
    return creds

def build_flow(state: str = None):
    scopes = settings.google_scopes.split()
    flow = Flow.from_client_config(
        {
            "web": {
                "client_id": settings.google_client_id,
                "client_secret": settings.google_client_secret,
                "auth_uri": "https://accounts.google.com/o/oauth2/auth",
                "token_uri": "https://oauth2.googleapis.com/token",
                "redirect_uris": [settings.app_redirect_uri]
            }
        },
        scopes=scopes,
        redirect_uri=settings.app_redirect_uri
    )
    return flow
