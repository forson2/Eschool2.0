import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.api.routes import auth, courses, dashboard, meta, pages, welcome
from app.core.config import get_settings
from app.legacy.routes import build_router

settings = get_settings()

app = FastAPI(
    title=settings.app_name,
    version="2.0.0",
    # the interactive docs are handy while building; switched off in production
    docs_url=None if settings.environment == "production" else "/docs",
    redoc_url=None,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=False,  # tokens go in the Authorization header, not cookies
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["Authorization", "Content-Type", "X-Requested-With"],
    expose_headers=["X-Eschool-Tokens", "X-Eschool-Session"],  # so the app on the web can read them too
)

API_PREFIX = "/api/v1"
app.include_router(meta.router, prefix=API_PREFIX)
app.include_router(auth.router, prefix=API_PREFIX)
app.include_router(dashboard.router, prefix=API_PREFIX)
app.include_router(welcome.router, prefix=API_PREFIX)
app.include_router(pages.router, prefix=API_PREFIX)
app.include_router(courses.router, prefix=API_PREFIX)

# the course files, at the old address the courses page loads them from (/static/courses/<country>/<file>.js)
from app.legacy.flaskshim import app as _old_app  # noqa: E402

app.mount("/static/courses", StaticFiles(directory=os.path.join(_old_app.static_folder, "courses")), name="courses")
# profile photos people upload, at the old address (/static/uploads/avatars/<id>/<file>)
from app.legacy.flaskshim import UPLOAD_FOLDER  # noqa: E402

app.mount("/static/uploads", StaticFiles(directory=UPLOAD_FOLDER), name="uploads")

# the old app's endpoints, at their old addresses (/api/notes, /notifications/read-all, ...)
app.include_router(build_router())
