"""Data for the new-learner welcome page (old welcome_page()), from the old code itself."""
from fastapi import APIRouter, HTTPException

from app.api.deps import CurrentUser
from app.services.accounts import run_old

router = APIRouter(tags=["welcome"])


@router.get("/welcome")
def welcome(user: CurrentUser) -> dict:
    from app.legacy import oldapp as old
    if user.role_key != "student":
        raise HTTPException(403, detail="Only learners have a welcome page.")

    def data():
        code = old._clean_country(user.country)
        return {
            "firstname": user.firstname,
            "grades": list(old.LEARNER_GRADES),
            "careers": [old._career_public(old.CAREER_PATHS[k]) for k in old.CAREER_ORDER],
            "badge_url": old.get_avatar_url(user.id, None),
            "country_name": old.PROFILE_COUNTRIES.get(code, ""),
            "courses_ready": code in old.COURSES_READY,
        }
    out, _ = run_old(data, user=user)
    return out
