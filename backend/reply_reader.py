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
#         client_credential=settings.microsoft_client_secret
#     )
#     token = app.acquire_token_for_client(scopes=["https://graph.microsoft.com/.default"])
#     return token["access_token"]


# @router.get("/latest")
# async def read_latest_reply():
#     token = get_token()
#     url = f"{GRAPH}/me/messages?$top=1&$orderby=receivedDateTime desc"

#     headers = {"Authorization": f"Bearer {token}"}
#     async with httpx.AsyncClient() as client:
#         res = await client.get(url, headers=headers)

#     msg = res.json()["value"][0]
#     reply_from = msg["from"]["emailAddress"]["address"]
#     reply_body = msg["body"]["content"]

#     return {
#         "from": reply_from,
#         "body": reply_body
#     }


from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from oauth import load_tokens
from googleapiclient.discovery import build
from google.oauth2.credentials import Credentials
import base64
import re
from config import settings
import google.generativeai as genai
from datetime import datetime, timedelta
from collections import Counter, defaultdict
import email
from email.utils import parseaddr

router = APIRouter()
genai_api_key = settings.google_gemini_api_key
if genai_api_key:
    genai.configure(api_key=genai_api_key)

class ReadRequest(BaseModel):
    user_email: str
    query: str = ""  # optional Gmail search query, e.g. 'from:john subject:Meeting'

class InterpretRequest(BaseModel):
    body_text: str

class AggregateQuery(BaseModel):
    user_email: str
    attendees: str  # comma separated emails to aggregate replies from
    limit: int = 5  # max messages per attendee

class ThreadAggregateQuery(BaseModel):
    user_email: str
    thread_id: str

# Enhanced intent keyword sets
POSITIVE_WORDS = r"yes|yeah|yep|yup|sure|ok|okay|works|confirmed|accept|accepted|acceptance|let's proceed|sounds good|fine|great|perfect|available|that works|works for me|good for me|free now|i am free|i am available"
NEGATIVE_WORDS = r"no|not|can't|cannot|won't|unavailable|reject|decline|doesn't work|sorry|busy|not free|not available|can't make|won't work"
RESCHEDULE_WORDS = r"reschedule|another time|different time|push back|move (?:it|the meeting)|postpone|later|earlier|shift"
PROPOSE_WORDS = r"how about|could we do|what about|maybe at|instead at|let's do|prefer|rather|we can do|can we do"
TENTATIVE_WORDS = r"maybe|probably|might|likely|unsure|tentative|not sure|if possible"

TIME_PATTERNS = [
    r"\b([01]?\d|2[0-3]):[0-5]\d\b",  # HH:MM 24h
    r"\b([1-9]|1[0-2]) ?(am|pm)\b",      # H am/pm
]
DATE_WORDS = {
    "today": 0,
    "tomorrow": 1,
    "day after tomorrow": 2,
}
WEEKDAY_NAMES = ["monday","tuesday","wednesday","thursday","friday","saturday","sunday"]

INDIA_OFFSET = timedelta(hours=5, minutes=30)

def _creds_for_user(user_email: str) -> Credentials:
    creds = load_tokens(user_email)
    if not creds:
        raise HTTPException(status_code=401, detail="Authenticate first.")
    return creds

@router.get("/latest")
def latest_message(user_email: str):
    creds = _creds_for_user(user_email)
    service = build("gmail", "v1", credentials=creds, cache_discovery=False)

    # list messages
    res = service.users().messages().list(userId="me", q="", maxResults=1).execute()
    msgs = res.get("messages", [])
    if not msgs:
        return {"message": None}
    msg_id = msgs[0]["id"]
    msg = service.users().messages().get(userId="me", id=msg_id, format="full").execute()
    # extract body (simplified)
    parts = msg.get("payload", {}).get("parts", [])
    body = ""
    if parts:
        for p in parts:
            if p.get("mimeType") == "text/plain":
                data = p.get("body", {}).get("data")
                if data:
                    body = base64.urlsafe_b64decode(data).decode()
                    break
    else:
        data = msg.get("payload", {}).get("body", {}).get("data")
        if data:
            body = base64.urlsafe_b64decode(data).decode()

    return {"id": msg_id, "snippet": msg.get("snippet"), "body": body}

@router.post("/interpret")
def interpret_reply(request: InterpretRequest):
    body_text = request.body_text
    # If Gemini key present, use it for structured extraction
    if genai_api_key:
        try:
            prompt = f"""Extract intent from this reply. Output ONLY JSON with fields:
{{"intent":"yes|no|maybe","proposed_times":["ISO8601 strings optional"], "notes": "short"}}
Reply: \"{body_text}\""""
            model = genai.GenerativeModel("gemini-2.5-flash")
            res = model.generate_content(prompt)
            return {"result": res.text}
        except Exception as e:
            print(f"Gemini API failed: {e}. Falling back to simple detection.")
    text = body_text.lower()
    if re.search(r'\b(yes|sure|works|ok|okay|accept|accepted|confirmed)\b', text):
        intent = "yes"
    elif re.search(r"\b(no|not|cannot|can't|sorry|decline|reject|busy)\b", text):
        intent = "no"
    else:
        intent = "maybe"
    return {"result": {"intent": intent}}

def classify_intent(text: str) -> str:
    t = text.lower()
    # quick direct matches
    pos = bool(re.search(POSITIVE_WORDS, t))
    neg = bool(re.search(NEGATIVE_WORDS, t))
    res = bool(re.search(RESCHEDULE_WORDS, t))
    prop = bool(re.search(PROPOSE_WORDS, t))
    tent = bool(re.search(TENTATIVE_WORDS, t))
    if pos and not neg and not res:
        return "confirm"
    if neg and not pos and not res:
        return "decline"
    if res:
        return "reschedule"
    if prop:
        return "propose_new_time"
    if tent:
        return "tentative"
    # If both positive and negative appear, inspect first sentence only
    sentences = re.split(r'[.!?]\s+', t)
    if sentences:
        first = sentences[0]
        if re.search(POSITIVE_WORDS, first) and not re.search(NEGATIVE_WORDS, first):
            return "confirm"
        if re.search(NEGATIVE_WORDS, first) and not re.search(POSITIVE_WORDS, first):
            return "decline"
    return "unclear"

def extract_times(text: str, base_date: datetime) -> list:
    out = []
    # direct times
    for pat in TIME_PATTERNS:
        for m in re.finditer(pat, text.lower()):
            token = m.group(0)
            if ":" in token:  # HH:MM
                h, mn = token.split(":")
                dt = base_date.replace(hour=int(h), minute=int(mn), second=0, microsecond=0)
            else:  # H am/pm
                parts = token.split()
                h = int(parts[0])
                ampm = parts[1]
                if ampm == "pm" and h != 12: h += 12
                if ampm == "am" and h == 12: h = 0
                dt = base_date.replace(hour=h, minute=0, second=0, microsecond=0)
            # convert to UTC ISO
            utc_dt = dt - INDIA_OFFSET
            out.append(utc_dt.isoformat(timespec='minutes') + 'Z')
    # relative date words
    lt = text.lower()
    for word, add in DATE_WORDS.items():
        if word in lt:
            target = base_date + timedelta(days=add)
            out.append((target - INDIA_OFFSET).replace(hour=9, minute=0, second=0, microsecond=0).isoformat(timespec='minutes') + 'Z')
    # weekday references
    today_weekday = base_date.weekday()
    for w in WEEKDAY_NAMES:
        if w in lt:
            idx = WEEKDAY_NAMES.index(w)
            delta_days = (idx - today_weekday) % 7
            target = base_date + timedelta(days=delta_days)
            out.append((target - INDIA_OFFSET).replace(hour=9, minute=0, second=0, microsecond=0).isoformat(timespec='minutes') + 'Z')
    return list(dict.fromkeys(out))  # unique preserve order

# Extract plain text body from Gmail message payload

def _extract_body(msg):
    payload = msg.get("payload", {})
    parts = payload.get("parts", [])
    if parts:
        for p in parts:
            if p.get("mimeType") == "text/plain":
                data = p.get("body", {}).get("data")
                if data:
                    try:
                        return base64.urlsafe_b64decode(data).decode(errors='ignore')
                    except Exception:
                        pass
    data = payload.get("body", {}).get("data")
    if data:
        try:
            return base64.urlsafe_b64decode(data).decode(errors='ignore')
        except Exception:
            return ""
    return ""

@router.get("/aggregate")
def aggregate_replies(user_email: str, attendees: str, limit: int = 5):
    creds = _creds_for_user(user_email)
    service = build("gmail", "v1", credentials=creds, cache_discovery=False)
    emails = [e.strip() for e in attendees.split(',') if e.strip()]
    if not emails:
        raise HTTPException(status_code=400, detail="attendees required")

    today_local = datetime.now()  # naive local assumed IST
    collected = []
    for em in emails:
        try:
            q = f"from:{em}"  # simple query per attendee
            res = service.users().messages().list(userId="me", q=q, maxResults=limit).execute()
            msgs = res.get("messages", [])
            for m in msgs:
                full = service.users().messages().get(userId="me", id=m['id'], format="full").execute()
                body = _extract_body(full)
                intent = classify_intent(body)
                proposed_times = extract_times(body, today_local)
                collected.append({
                    "id": m['id'],
                    "from": em,
                    "snippet": full.get("snippet"),
                    "intent": intent,
                    "proposed_times": proposed_times,
                })
        except Exception as e:
            collected.append({"from": em, "error": str(e)})

    # Aggregate stats
    intent_counts = Counter([c.get("intent") for c in collected if c.get("intent")])
    proposed_times_all = [t for c in collected for t in c.get("proposed_times", [])]
    proposed_counts = Counter(proposed_times_all)
    recommendation = None
    if proposed_counts:
        # choose most frequent proposed time
        recommendation = proposed_counts.most_common(1)[0][0]

    return {
        "attendees": emails,
        "messagesAnalyzed": len(collected),
        "intentCounts": intent_counts,
        "proposedTimeCounts": proposed_counts,
        "recommendedTime": recommendation,
        "details": collected
    }

def _header_value(headers, name: str):
    for h in headers:
        if h.get('name','').lower() == name.lower():
            return h.get('value')
    return None

QUOTED_CUTOFF_PATTERNS = [
    re.compile(r"^on .+wrote:?$", re.IGNORECASE),
    re.compile(r"^from:\s*", re.IGNORECASE),
    re.compile(r"^sent:\s*", re.IGNORECASE),
    re.compile(r"^date:\s*", re.IGNORECASE),
]

def _strip_quoted(text: str) -> str:
    if not text:
        return text
    lines = text.splitlines()
    clean = []
    for ln in lines:
        s = ln.strip()
        if s.startswith('>'):
            break
        if any(pat.match(s) for pat in QUOTED_CUTOFF_PATTERNS):
            break
        clean.append(ln)
    primary = '\n'.join(clean).strip()
    return primary if primary else text.strip()

@router.get("/aggregate-thread")
def aggregate_thread(user_email: str, thread_id: str):
    creds = _creds_for_user(user_email)
    service = build("gmail", "v1", credentials=creds, cache_discovery=False)
    thread = service.users().threads().get(userId="me", id=thread_id, format="full").execute()
    msgs = thread.get('messages', [])
    if not msgs:
        return {"threadId": thread_id, "messagesAnalyzed": 0, "intentCounts": {}, "details": []}

    # Identify proposal (original sent by user)
    proposal = None
    for m in msgs:
        lbls = m.get('labelIds', [])
        headers = m.get('payload', {}).get('headers', [])
        frm = _header_value(headers, 'From') or ''
        _, frm_addr = parseaddr(frm)
        if 'SENT' in lbls and (frm_addr or '').lower() == user_email.lower():
            if proposal is None or int(m.get('internalDate', '0')) < int(proposal.get('internalDate', '0')):
                proposal = m
    if proposal is None:
        # fallback earliest authored by user
        authored = [m for m in msgs if (_header_value(m.get('payload', {}).get('headers', []), 'From') or '').lower().find(user_email.lower()) != -1]
        proposal = min(authored, key=lambda x: int(x.get('internalDate','0'))) if authored else msgs[0]

    proposal_ts = int(proposal.get('internalDate','0'))
    prop_headers = proposal.get('payload', {}).get('headers', [])
    to_raw = (_header_value(prop_headers, 'To') or '') + ',' + (_header_value(prop_headers, 'Cc') or '')
    recipients = set()
    for chunk in to_raw.split(','):
        _, addr = parseaddr(chunk.strip())
        if addr:
            recipients.add(addr.lower())

    today_local = datetime.now()
    collected = []
    for m in msgs:
        if m['id'] == proposal['id']:
            continue
        lbls = set(m.get('labelIds', []))
        if 'DRAFT' in lbls or 'SENT' in lbls:  # skip our subsequent sends / drafts
            continue
        ts = int(m.get('internalDate','0'))
        if ts <= proposal_ts:
            continue
        full = service.users().messages().get(userId="me", id=m['id'], format='full').execute()
        headers = full.get('payload', {}).get('headers', [])
        frm_header = _header_value(headers, 'From') or ''
        name, frm_addr = parseaddr(frm_header)
        addr_lower = (frm_addr or '').lower()
        if recipients and addr_lower not in recipients:
            continue
        body_full = _extract_body(full)
        body_primary = _strip_quoted(body_full)
        intent = classify_intent(body_primary)
        proposed_times = extract_times(body_primary, today_local)
        collected.append({
            'id': m['id'],
            'from': f"{name} <{frm_addr}>" if name else frm_addr,
            'intent': intent,
            'proposed_times': proposed_times,
            'snippet': full.get('snippet')
        })

    intent_counts = Counter([c['intent'] for c in collected])
    return {
        'threadId': thread_id,
        'messagesAnalyzed': len(collected),
        'intentCounts': intent_counts,
        'details': collected
    }

@router.get("/thread-replies")
def thread_replies(user_email: str, thread_id: str):
    """Return all reply messages (bodies + metadata) in a thread after the original proposal sent by the user."""
    creds = _creds_for_user(user_email)
    service = build("gmail", "v1", credentials=creds, cache_discovery=False)
    thread = service.users().threads().get(userId="me", id=thread_id, format="full").execute()
    msgs = thread.get('messages', [])
    if not msgs:
        return {"threadId": thread_id, "replies": []}

    # Identify proposal (earliest SENT authored by user)
    proposal = None
    for m in msgs:
        lbls = m.get('labelIds', [])
        headers = m.get('payload', {}).get('headers', [])
        frm = _header_value(headers, 'From') or ''
        _, frm_addr = parseaddr(frm)
        if 'SENT' in lbls and (frm_addr or '').lower() == user_email.lower():
            if proposal is None or int(m.get('internalDate', '0')) < int(proposal.get('internalDate', '0')):
                proposal = m
    if proposal is None:
        authored = [m for m in msgs if (_header_value(m.get('payload', {}).get('headers', []), 'From') or '').lower().find(user_email.lower()) != -1]
        proposal = min(authored, key=lambda x: int(x.get('internalDate','0'))) if authored else msgs[0]

    proposal_ts = int(proposal.get('internalDate','0'))
    prop_headers = proposal.get('payload', {}).get('headers', [])
    to_raw = (_header_value(prop_headers, 'To') or '') + ',' + (_header_value(prop_headers, 'Cc') or '')
    recipients = set()
    for chunk in to_raw.split(','):
        _, addr = parseaddr(chunk.strip())
        if addr:
            recipients.add(addr.lower())

    today_local = datetime.now()
    replies = []
    for m in msgs:
        if m['id'] == proposal['id']:
            continue
        lbls = set(m.get('labelIds', []))
        if 'DRAFT' in lbls or 'SENT' in lbls:  # skip our drafts / further sends
            continue
        ts = int(m.get('internalDate','0'))
        if ts <= proposal_ts:
            continue
        full = service.users().messages().get(userId="me", id=m['id'], format='full').execute()
        headers = full.get('payload', {}).get('headers', [])
        frm_header = _header_value(headers, 'From') or ''
        name, frm_addr = parseaddr(frm_header)
        addr_lower = (frm_addr or '').lower()
        if recipients and addr_lower not in recipients:
            continue
        body_full = _extract_body(full)
        body_primary = _strip_quoted(body_full)
        intent = classify_intent(body_primary)
        proposed_times = extract_times(body_primary, today_local)
        sent_dt_local = (datetime.utcfromtimestamp(ts/1000) + INDIA_OFFSET).isoformat(timespec='minutes')
        subject = _header_value(headers, 'Subject') or ''
        replies.append({
            'id': m['id'],
            'from': f"{name} <{frm_addr}>" if name else frm_addr,
            'sentAt': sent_dt_local,
            'subject': subject,
            'intent': intent,
            'proposed_times': proposed_times,
            'snippet': full.get('snippet'),
            'body': body_primary
        })

    # sort chronologically just in case
    replies.sort(key=lambda r: r['sentAt'])

    proposal_sent_local = (datetime.utcfromtimestamp(proposal_ts/1000) + INDIA_OFFSET).isoformat(timespec='minutes')
    return {
        'threadId': thread_id,
        'proposalMessageId': proposal['id'],
        'proposalSentAt': proposal_sent_local,
        'recipients': sorted(list(recipients)),
        'replyCount': len(replies),
        'replies': replies
    }
