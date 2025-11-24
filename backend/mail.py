# from fastapi import APIRouter
# from config import settings
# import msal
# import httpx

# router = APIRouter()
# GRAPH = "https://graph.microsoft.com/v1.0"

# def get_token():
#     app = msal.ConfidentialClientApplication(
#         settings.microsoft_client_id,
#         authority=f"https://login.microsoftonline.com/{settings.microsoft_tenant_id}",
#         client_credential=settings.microsoft_client_secret,
#     )
#     token = app.acquire_token_for_client(scopes=["https://graph.microsoft.com/.default"])
#     return token["access_token"]

# @router.post("/send")
# async def send_confirmation(to: str, time: str):
#     token = get_token()
#     url = f"{GRAPH}/me/sendMail"

#     mail = {
#         "message": {
#             "subject": "Meeting Confirmation Needed",
#             "body": {
#                 "contentType": "Text",
#                 "content": f"Can I schedule the meeting for {time}? Reply YES or NO."
#             },
#             "toRecipients": [{"emailAddress": {"address": to}}]
#         }
#     }

#     headers = {"Authorization": f"Bearer {token}"}

#     async with httpx.AsyncClient() as client:
#         await client.post(url, json=mail, headers=headers)

#     return {"status": "sent"}





from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from oauth import load_tokens
from googleapiclient.discovery import build
from email.mime.text import MIMEText
import base64
from google.oauth2.credentials import Credentials

router = APIRouter()

class SendRequest(BaseModel):
    user_email: str   # which signed-in user to send as
    to: str
    subject: str
    body: str

def _creds_for_user(user_email: str) -> Credentials:
    creds = load_tokens(user_email)
    if not creds:
        raise HTTPException(status_code=401, detail="Authenticate first.")
    return creds

@router.post("/send")
def send_mail(req: SendRequest):
    creds = _creds_for_user(req.user_email)
    service = build("gmail", "v1", credentials=creds, cache_discovery=False)
    message = MIMEText(req.body)
    message["to"] = req.to
    message["from"] = req.user_email
    message["subject"] = req.subject
    raw = base64.urlsafe_b64encode(message.as_bytes()).decode()
    sent = service.users().messages().send(userId="me", body={"raw": raw}).execute()
    return {"status": "sent", "id": sent.get("id"), "threadId": sent.get("threadId")}
