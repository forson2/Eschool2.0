import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.api.routes import auth, courses, dashboard, files, meta, pages, welcome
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
    # https://eschool.local is the app's live studio page (it runs inside the app and sends the recording of a
    # live class straight to /api/live/<id>/recording with the teacher's token); no website lives there
    allow_origins=[*settings.cors_origin_list, "https://eschool.local"],
    allow_credentials=False,  # tokens go in the Authorization header, not cookies
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["Authorization", "Content-Type", "X-Requested-With", "X-Eschool-Context", "X-Eschool-Cookie"],
    expose_headers=["X-Eschool-Tokens", "X-Eschool-Session", "X-Eschool-Cookie"],  # so the app on the web can read them too
)

API_PREFIX = "/api/v1"
app.include_router(meta.router, prefix=API_PREFIX)
app.include_router(auth.router, prefix=API_PREFIX)
app.include_router(dashboard.router, prefix=API_PREFIX)
app.include_router(welcome.router, prefix=API_PREFIX)
app.include_router(pages.router, prefix=API_PREFIX)
app.include_router(courses.router, prefix=API_PREFIX)
app.include_router(files.signer, prefix=API_PREFIX)
# resource files at their old address, with the old checks (app/api/routes/files.py)
app.include_router(files.router)
app.middleware("http")(files.block_static_resource_files)

# the course files, at the old address the courses page loads them from (/static/courses/<country>/<file>.js)
from app.legacy.flaskshim import app as _old_app  # noqa: E402

app.mount("/static/courses", StaticFiles(directory=os.path.join(_old_app.static_folder, "courses")), name="courses")
# profile photos people upload, at the old address (/static/uploads/avatars/<id>/<file>)
from app.legacy.flaskshim import UPLOAD_FOLDER  # noqa: E402

app.mount("/static/uploads", StaticFiles(directory=UPLOAD_FOLDER), name="uploads")
# PDF.js 3.11.174 (from npm, unchanged): the app shows PDF resources with it, as the old page did from a CDN
app.mount("/static/pdfjs", StaticFiles(directory=os.path.join(os.path.dirname(__file__), "static", "pdfjs")), name="pdfjs")

# the old app's endpoints, at their old addresses (/api/notes, /notifications/read-all, ...)
app.include_router(build_router())
