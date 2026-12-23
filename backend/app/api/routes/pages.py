"""What the website needs to build the old Learner pages: the values they were rendered with, and
the old after_request hooks that added things to every signed-in page."""
from fastapi import APIRouter, Request, Response
from starlette.concurrency import run_in_threadpool

from app.api.deps import CurrentUser
from app.legacy import flaskshim
from app.services.accounts import _session_of

router = APIRouter(tags=["pages"])


@router.post("/page-extras")
async def page_extras(user: CurrentUser, request: Request, path: str = "/dashboard") -> Response:
    """Runs the old after_request hooks on a page the website built, and gives the page back with
    what they added (saved browser data at the top of <head>; calls and time-zone scripts before </body>)."""
    from app.legacy import oldapp as old
    from app.legacy.routes import read_sticky
    html = (await request.body()).decode("utf-8")
    sess = _session_of(user, False)
    sess.update(read_sticky(request.headers.get("cookie", "")))
    req = flaskshim._Request(method="GET", path=path, query=b"", headers=[], body=b"", remote_addr=None, url=path)

    def run():
        r = flaskshim.Response(html, mimetype="text/html")
        r = old.add_storage_sync_to_pages(r)
        r = old.add_call_script_to_pages(r)
        return r.data
    return Response(await run_in_threadpool(flaskshim.run_in_request, req, sess, run), media_type="text/html; charset=utf-8")


@router.get("/learner-shell")
def learner_shell(user: CurrentUser) -> dict:
    """The values the old Learner pages were rendered with (its inject_user context + the dashboard's own)."""
    from app.legacy import oldapp as old
    sess = _session_of(user, False)
    req = flaskshim._Request(method="GET", path="/dashboard", query=b"", headers=[], body=b"", remote_addr=None, url="/dashboard")

    def run():
        avatar_url = old.get_avatar_url(user.id, user.avatar_filename)
        quote = old.get_daily_quote()
        student = (user.role_key or "student") == "student"
        return {
            "user_id": user.id, "firstname": user.firstname or "", "lastname": user.lastname or "",
            "email": user.email, "role": user.role_key, "avatar_url": avatar_url,
            "country_name": old.PROFILE_COUNTRIES.get((user.country or "").upper(), ""),
            "course_ids": old._course_ids(old._clean_country(user.country)) if student else None,
            "quote_text": quote["text"], "quote_author": quote["author"],
        }
    return flaskshim.run_in_request(req, sess, run)
