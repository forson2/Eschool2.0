import json
from functools import lru_cache
from pathlib import Path


@lru_cache
def countries() -> dict[str, str]:
    """Country code -> name, the same list the old sign-up page used."""
    return json.loads((Path(__file__).parent.parent / "data" / "countries.json").read_text(encoding="utf-8"))


def clean_country(value: str | None) -> str | None:
    """'KE' or 'Kenya' -> 'KE'. Unknown -> 'OT'. Nothing -> None."""
    v = (value or "").strip()
    if not v:
        return None
    table = countries()
    if v.upper() in table:
        return v.upper()
    by_name = {name.lower(): code for code, name in table.items()}
    by_name.update({"uk": "GB", "usa": "US", "united states of america": "US", "great britain": "GB"})
    return by_name.get(v.lower(), "OT")
