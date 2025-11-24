# from fastapi import FastAPI
# from fastapi.middleware.cors import CORSMiddleware
# import uvicorn

# from availability import router as availability_router
# from mail import router as mail_router
# from reply_reader import router as reply_router
# from scheduler import router as scheduler_router

# app = FastAPI()

# # --- FIX CORS COMPLETELY ---
# app.add_middleware(
#     CORSMiddleware,
#     allow_origins=["*"],            # allow ALL origins
#     allow_credentials=True,
#     allow_methods=["*"],
#     allow_headers=["*"],
# )

# # --- ROUTES ---
# app.include_router(availability_router, prefix="/api/availability")
# app.include_router(mail_router, prefix="/api/mail")
# app.include_router(reply_router, prefix="/api/reply")
# app.include_router(scheduler_router, prefix="/api/scheduler")

# if __name__ == "__main__":
#     uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)




from fastapi import FastAPI, Request
from fastapi.responses import RedirectResponse, JSONResponse
from fastapi.middleware.cors import CORSMiddleware
import uvicorn
from oauth import build_flow, save_tokens, load_tokens
from google.oauth2.credentials import Credentials
import googleapiclient.discovery
from config import settings
import urllib.parse
from availability import router as availability_router
from mail import router as mail_router
from reply_reader import router as reply_router
from scheduler import router as scheduler_router

app = FastAPI(title="Personal-Google-Auto-Scheduler")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Auth: generate consent URL
@app.get("/auth/url")
def auth_url():
    flow = build_flow()
    auth_url, state = flow.authorization_url(access_type="offline", include_granted_scopes="true", prompt="consent")
    return {"auth_url": auth_url}

# Auth callback: exchange code -> store tokens
@app.get("/auth/callback")
async def auth_callback(request: Request):
    params = dict(request.query_params)
    if "error" in params:
        return JSONResponse({"error": params.get("error")}, status_code=400)

    code = params.get("code")
    if not code:
        return JSONResponse({"error": "Missing code"}, status_code=400)

    flow = build_flow()
    flow.fetch_token(code=code)

    creds = flow.credentials  # google.oauth2.credentials.Credentials
    # get user's email
    oauth2 = googleapiclient.discovery.build("oauth2", "v2", credentials=creds, cache_discovery=False)
    userinfo = oauth2.userinfo().get().execute()
    user_email = userinfo.get("email")

    # Save tokens
    save_tokens(user_email, creds)
    # Redirect to a simple success page or return JSON
    return RedirectResponse(url=f"/auth/success?email={urllib.parse.quote(user_email)}")

@app.get("/auth/success")
def auth_success(email: str):
    return {"status": "ok", "email": email, "note": "You can close this tab and return to the app. Tokens saved on server."}



app.include_router(availability_router, prefix="/api/availability")
app.include_router(mail_router, prefix="/api/mail")
app.include_router(reply_router, prefix="/api/reply")
app.include_router(scheduler_router, prefix="/api/scheduler")

if __name__ == "__main__":
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
