"""Resource files, at the old address (/uploads/<id>/<file>), with the old rules (backen.py serve_file):

- only real upload folders (numbers) and no hidden files;
- pictures are open to everyone (cards and covers use them);
- videos, sound and documents need a signed-in account: a Bearer token, or a signed link from
  /api/v1/files/sign (a phone's video player or document viewer can't send the token itself);
- pages and scripts (html, js, css...) are always downloaded, never opened, so an uploaded page can't run code.

Videos and sound can be played from any point (Range requests), as before.
The old app's /static/uploads/<id>/... address gave the same files out without these checks, so it is closed.
"""
from __future__ import annotations

import hashlib
import hmac
import mimetypes
import os
import time
from urllib.parse import quote

import jwt
from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse

from app.api.deps import CurrentUser
from app.core.security import decode_access_token
from app.legacy import flaskshim
from app.legacy.flaskshim import UPLOAD_FOLDER

router = APIRouter(tags=["files"])
signer = APIRouter(prefix="/files", tags=["files"])

IMAGE = {"png", "jpg", "jpeg", "gif", "bmp", "webp", "svg", "tiff", "ico"}
INLINE = {"pdf", "txt", "md", "json", "csv",
          "mp4", "avi", "mov", "mkv", "webm", "m4v", "mpg", "mpeg", "wmv", "flv",
          "mp3", "wav", "aac", "flac", "m4a", "wma", "ogg"} | IMAGE - {"svg"}
LINK_HOURS = 6


def _key() -> bytes:
    return hashlib.sha256(("files:" + flaskshim.app.secret_key).encode()).digest()


def _sig(path: str, exp: int) -> str:
    return hmac.new(_key(), f"{path}|{exp}".encode(), hashlib.sha256).hexdigest()


def _signed_in(request: Request) -> bool:
    auth = request.headers.get("authorization", "")
    if auth.lower().startswith("bearer "):
        try:
            decode_access_token(auth[7:].strip())
            return True
        except jwt.PyJWTError:
            return False
    return False


def _good_link(path: str, exp: str | None, sig: str | None) -> bool:
    if not exp or not sig or not exp.isdigit() or int(exp) < time.time():
        return False
    return hmac.compare_digest(_sig(path, int(exp)), sig)


@router.get("/uploads/{user_id}/{filename}")
def serve_file(user_id: str, filename: str, request: Request, exp: str | None = None, sig: str | None = None):
    if not user_id.isdigit() or filename.startswith(".") or "/" in filename or "\\" in filename:
        return JSONResponse({"success": False, "message": "File not found"}, 404)
    path = os.path.join(UPLOAD_FOLDER, user_id, filename)
    if not os.path.isfile(path):
        return JSONResponse({"success": False, "message": "File not found"}, 404)
    ext = filename.lower().rsplit(".", 1)[-1] if "." in filename else ""
    if ext not in IMAGE and not (_signed_in(request) or _good_link(f"/uploads/{user_id}/{filename}", exp, sig)):
        return JSONResponse({"success": False, "message": "Please sign in to Eschool to watch or read this."}, 401)
    kind = mimetypes.guess_type(filename)[0] or "application/octet-stream"
    headers = {"X-Content-Type-Options": "nosniff", "Cache-Control": "private, max-age=3600"}
    if ext in INLINE:
        return FileResponse(path, media_type=kind, headers=headers, content_disposition_type="inline")
    return FileResponse(path, media_type="application/octet-stream", filename=filename, headers=headers)


@signer.get("/sign")
def sign_link(path: str, user: CurrentUser):
    """A link to one resource file that works without the token for a few hours (for the phone's players)."""
    parts = path.split("?", 1)[0].split("/")
    if len(parts) != 4 or parts[0] or parts[1] != "uploads" or not parts[2].isdigit() or not parts[3] or parts[3].startswith("."):
        raise HTTPException(400, "Not a resource file.")
    clean = f"/uploads/{parts[2]}/{parts[3]}"
    exp = int(time.time()) + LINK_HOURS * 3600
    return {"url": f"/uploads/{parts[2]}/{quote(parts[3])}?exp={exp}&sig={_sig(clean, exp)}", "expires": exp}


async def block_static_resource_files(request: Request, call_next):
    """The old app's rule: /static/uploads/<number>/... is never served (only avatars live there openly)."""
    p = request.url.path
    if p.startswith("/static/uploads/"):
        first = p[len("/static/uploads/"):].split("/", 1)[0]
        if first.isdigit():
            return JSONResponse({"success": False, "message": "File not found"}, 404)
    return await call_next(request)
