# from fastapi import APIRouter
# from pydantic import BaseModel
# from config import settings
# import msal
# import httpx

# router = APIRouter()
# GRAPH = "https://graph.microsoft.com/v1.0"

# class AvailabilityRequest(BaseModel):
#     email: str
#     date: str

# def get_token():
#     app = msal.ConfidentialClientApplication(
#         settings.microsoft_client_id,
#         authority=f"https://login.microsoftonline.com/{settings.microsoft_tenant_id}",
#         client_credential=settings.microsoft_client_secret,
#     )

#     token = app.acquire_token_for_client(scopes=["https://graph.microsoft.com/.default"])

#     print("TOKEN RESPONSE:", token)  # DEBUG

#     if "access_token" not in token:
#         raise Exception(f"Failed to acquire token: {token}")

#     return token["access_token"]


# @router.post("/check")
# async def check_availability(req: AvailabilityRequest):
#     email = req.email
#     date = req.date

#     token = get_token()
#     headers = {"Authorization": f"Bearer {token}"}

#     url = f"{GRAPH}/users/{email}/calendar/getSchedule"

#     payload = {
#         "schedules": [email],
#         "startTime": { "dateTime": f"{date}T09:00:00", "timeZone": "UTC" },
#         "endTime":   { "dateTime": f"{date}T17:00:00", "timeZone": "UTC" },
#         "availabilityViewInterval": 60
#     }

#     async with httpx.AsyncClient() as client:
#         response = await client.post(url, headers=headers, json=payload)

#     return response.json()

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from oauth import load_tokens
from config import settings
from googleapiclient.discovery import build
from google.oauth2.credentials import Credentials
from typing import List, Dict, Any
from datetime import datetime, timedelta
from googleapiclient.errors import HttpError
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

router = APIRouter()

class AvailabilityRequest(BaseModel):
    user_email: str              # owner calendar (who authenticated)
    attendees: List[str]         # list of attendee calendars to inspect
    date: str                    # YYYY-MM-DD (single day scope)
    meeting_duration_minutes: int = 30  # desired meeting slot length
    work_start: str = "09:00"    # HH:MM local work window start
    work_end: str = "21:00"      # HH:MM local work window end (updated from 18:00 to 21:00)

def _creds_for_user(user_email: str) -> Credentials:
    creds = load_tokens(user_email)
    if not creds:
        raise HTTPException(status_code=401, detail="No tokens for user, please authenticate.")
    return creds

# Utility helpers
UTC_SUFFIX = "Z"

def _parse_dt(s: str) -> datetime:
    # Google returns RFC3339 with Z; replace Z with +00:00 for fromisoformat
    if s.endswith("Z"):
        s = s.replace("Z", "+00:00")
    return datetime.fromisoformat(s)

def _build_day_window(date: str, hhmm: str) -> datetime:
    return datetime.fromisoformat(f"{date}T{hhmm}:00")  # naive local; will convert to UTC later if needed

def _to_utc(dt: datetime) -> str:
    # Robust conversion: try zoneinfo, fallback to fixed offset (Asia/Kolkata UTC+05:30)
    try:
        local_tz = ZoneInfo(settings.app_timezone)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=local_tz)
        utc_dt = dt.astimezone(ZoneInfo("UTC"))
        return utc_dt.isoformat(timespec='seconds').replace("+00:00", "Z")
    except ZoneInfoNotFoundError:
        # Fallback fixed offset (no DST in Asia/Kolkata)
        offset = timedelta(hours=5, minutes=30)
        if dt.tzinfo is not None:
            # normalize to naive local first
            dt = dt.replace(tzinfo=None)
        utc_dt = dt - offset
        return utc_dt.isoformat(timespec='seconds') + "Z"

def _merge_intervals(intervals: List[Dict[str, str]]) -> List[Dict[str, str]]:
    if not intervals:
        return []
    # sort by start
    sorted_ints = sorted(intervals, key=lambda x: x['start'])
    merged = []
    cur_start = sorted_ints[0]['start']
    cur_end = sorted_ints[0]['end']
    for it in sorted_ints[1:]:
        if it['start'] <= cur_end:  # overlap
            if it['end'] > cur_end:
                cur_end = it['end']
        else:
            merged.append({'start': cur_start, 'end': cur_end})
            cur_start, cur_end = it['start'], it['end']
    merged.append({'start': cur_start, 'end': cur_end})
    return merged

def _invert_to_free(busy: List[Dict[str, str]], window_start: str, window_end: str) -> List[Dict[str, str]]:
    ws = _parse_dt(window_start)
    we = _parse_dt(window_end)
    if not busy:
        return [{'start': window_start, 'end': window_end}]
    free = []
    cursor = ws
    for b in busy:
        bs = _parse_dt(b['start'])
        be = _parse_dt(b['end'])
        if bs > cursor:
            free.append({'start': cursor.isoformat().replace("+00:00", "Z"), 'end': bs.isoformat().replace("+00:00", "Z")})
        if be > cursor:
            cursor = be
    if cursor < we:
        free.append({'start': cursor.isoformat().replace("+00:00", "Z"), 'end': we.isoformat().replace("+00:00", "Z")})
    return free

def _interval_length_minutes(interval: Dict[str, str]) -> int:
    return int((_parse_dt(interval['end']) - _parse_dt(interval['start'])).total_seconds() // 60)

def _filter_by_duration(intervals: List[Dict[str, str]], min_minutes: int) -> List[Dict[str, str]]:
    return [i for i in intervals if _interval_length_minutes(i) >= min_minutes]

def _intersect_interval_lists(lists: List[List[Dict[str, str]]]) -> List[Dict[str, str]]:
    if not lists:
        return []
    # pairwise intersection
    def intersect_two(a: List[Dict[str, str]], b: List[Dict[str, str]]) -> List[Dict[str, str]]:
        res = []
        for ia in a:
            sa = _parse_dt(ia['start']); ea = _parse_dt(ia['end'])
            for ib in b:
                sb = _parse_dt(ib['start']); eb = _parse_dt(ib['end'])
                start = max(sa, sb); end = min(ea, eb)
                if start < end:
                    res.append({'start': start.isoformat().replace("+00:00", "Z"), 'end': end.isoformat().replace("+00:00", "Z")})
        return res
    current = lists[0]
    for other in lists[1:]:
        current = intersect_two(current, other)
        if not current:
            break
    return current

@router.post("/check")
def check_freebusy(req: AvailabilityRequest):
    if not req.attendees:
        raise HTTPException(status_code=400, detail="attendees list empty")
    creds = _creds_for_user(req.user_email)
    service = build("calendar", "v3", credentials=creds, cache_discovery=False)

    # Build UTC window covering local work hours (Asia/Kolkata)
    work_start_local = _build_day_window(req.date, req.work_start)  # naive local
    work_end_local = _build_day_window(req.date, req.work_end)
    if work_end_local <= work_start_local:
        raise HTTPException(status_code=400, detail="work_end must be after work_start")

    time_min = _to_utc(work_start_local)
    time_max = _to_utc(work_end_local)

    body = {
        "timeMin": time_min,
        "timeMax": time_max,
        "timeZone": settings.app_timezone,
        "items": [{"id": email} for email in req.attendees]
    }

    try:
        fb_raw = service.freebusy().query(body=body).execute()
    except HttpError as e:
        detail = getattr(e, 'reason', 'Calendar freebusy failed')
        raise HTTPException(status_code=e.resp.status if hasattr(e, 'resp') else 500, detail=f"freebusy error: {detail}")

    calendars = fb_raw.get("calendars", {})

    enriched_attendees = []
    free_lists = []
    for email, data in calendars.items():
        busy_raw = data.get("busy", [])
        # limit busy intervals to window & merge
        busy_trimmed = []
        for b in busy_raw:
            bs = max(_parse_dt(b['start']), _parse_dt(time_min))
            be = min(_parse_dt(b['end']), _parse_dt(time_max))
            if bs < be:
                busy_trimmed.append({'start': bs.isoformat().replace("+00:00", "Z"), 'end': be.isoformat().replace("+00:00", "Z")})
        busy_merged = _merge_intervals(busy_trimmed)
        free_intervals = _invert_to_free(busy_merged, time_min, time_max)
        free_lists.append(free_intervals)
        total_busy = sum(_interval_length_minutes(i) for i in busy_merged)
        total_free = sum(_interval_length_minutes(i) for i in free_intervals)
        enriched_attendees.append({
            "email": email,
            "busy": busy_merged,
            "free": free_intervals,
            "summary": {
                "totalBusyMinutes": total_busy,
                "totalFreeMinutes": total_free,
                "busyPercent": round((total_busy / (total_busy + total_free) * 100) if (total_busy + total_free) else 0, 2)
            }
        })

    common_free_raw = _intersect_interval_lists(free_lists) if free_lists else []
    common_free = _filter_by_duration(common_free_raw, req.meeting_duration_minutes)

    return {
        "date": req.date,
        "workWindow": {"start": time_min, "end": time_max, "timezone": settings.app_timezone},
        "meetingDurationMinutes": req.meeting_duration_minutes,
        "attendees": enriched_attendees,
        "common_free": common_free,
        "raw": fb_raw  # include original for debugging
    }
