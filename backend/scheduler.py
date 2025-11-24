# from fastapi import APIRouter
# from config import settings
# import google.generativeai as genai
# import msal
# import httpx

# router = APIRouter()
# genai.configure(api_key=settings.google_gemini_api_key)

# GRAPH = "https://graph.microsoft.com/v1.0"

# def get_token():
#     app = msal.ConfidentialClientApplication(
#         settings.microsoft_client_id,
#         authority=f"https://login.microsoftonline.com/{settings.microsoft_tenant_id}",
#         client_credential=settings.microsoft_client_secret,
#     )
#     token = app.acquire_token_for_client(scopes=["https://graph.microsoft.com/.default"])
#     return token["access_token"]


# @router.post("/interpret")
# def interpret_reply(body: str):
#     prompt = f"""
#     Analyze user reply and return JSON only.
#     {{
#         "intent": "yes" | "no"
#     }}

#     Reply: "{body}"
#     """

#     model = genai.GenerativeModel("gemini-1.5-flash")
#     result = model.generate_content(prompt)

#     return {"result": result.text}


# @router.post("/create-event")
# async def create_event(email: str, start: str, end: str, subject: str="Auto-Scheduled Meeting"):
#     token = get_token()
#     url = f"{GRAPH}/me/events"

#     event = {
#         "subject": subject,
#         "start": {"dateTime": start, "timeZone": "Asia/Kolkata"},
#         "end":   {"dateTime": end,   "timeZone": "Asia/Kolkata"},
#         "attendees": [
#             {
#                 "emailAddress": {"address": email},
#                 "type": "required"
#             }
#         ]
#     }

#     headers = {"Authorization": f"Bearer {token}"}

#     async with httpx.AsyncClient() as client:
#         res = await client.post(url, json=event, headers=headers)

#     return {"event_created": res.json()}




















from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from oauth import load_tokens
from googleapiclient.discovery import build
from google.oauth2.credentials import Credentials
import datetime
from config import settings

router = APIRouter()

class ScheduleReq(BaseModel):
    user_email: str       # which user's calendar to create in
    attendees: list       # list of emails
    summary: str
    start: str            # ISO datetime with offset
    end: str

def _creds_for_user(user_email: str) -> Credentials:
    creds = load_tokens(user_email)
    if not creds:
        raise HTTPException(status_code=401, detail="Authenticate first.")
    return creds

@router.post("/create")
def create_event(req: ScheduleReq):
    creds = _creds_for_user(req.user_email)
    service = build("calendar", "v3", credentials=creds, cache_discovery=False)

    event = {
        "summary": req.summary,
        "start": {"dateTime": req.start, "timeZone": settings.app_timezone},
        "end": {"dateTime": req.end, "timeZone": settings.app_timezone},
        "attendees": [{"email": e} for e in req.attendees],
        "conferenceData": {
            "createRequest": {"requestId": f"meet-{int(datetime.datetime.utcnow().timestamp())}"}
        }
    }

    created = service.events().insert(calendarId="primary", body=event, conferenceDataVersion=1, sendUpdates="all").execute()
    return {"status": "created", "event": created}
