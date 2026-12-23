from fastapi import APIRouter
from sqlalchemy import text

from app.api.deps import DB
from app.services.countries import countries

router = APIRouter(tags=["meta"])


@router.get("/health")
def health(db: DB) -> dict:
    db.execute(text("select 1"))
    return {"status": "ok"}


@router.get("/meta/countries")
def country_list() -> list[dict]:
    """All countries for the sign-up list, A to Z, "Other country" last."""
    items = sorted(((c, n) for c, n in countries().items() if c != "OT"), key=lambda x: x[1])
    items.append(("OT", countries()["OT"]))
    return [{"code": c, "name": n} for c, n in items]
