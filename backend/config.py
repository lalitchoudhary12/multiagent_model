# from pydantic_settings import BaseSettings

# class Settings(BaseSettings):
#     microsoft_client_id: str
#     microsoft_client_secret: str
#     microsoft_tenant_id: str

#     google_gemini_api_key: str

#     app_timezone: str = "Asia/Kolkata"

#     class Config:
#         env_file = ".env"

# settings = Settings()







from pydantic_settings import BaseSettings

class Settings(BaseSettings):
    google_client_id: str
    google_client_secret: str
    app_redirect_uri: str
    google_scopes: str
    google_gemini_api_key: str = ""
    app_timezone: str = "Asia/Kolkata"
    token_store_file: str = "tokens.json"

    class Config:
        env_file = ".env"

settings = Settings()
