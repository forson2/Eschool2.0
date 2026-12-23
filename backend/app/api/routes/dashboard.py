"""Home screen for each role. For now it just returns a greeting and which
sections that role has; each part of the port fills these in with real data."""
from datetime import datetime
from zoneinfo import ZoneInfo

from fastapi import APIRouter

from app.api.deps import CurrentUser
from app.models import Role

router = APIRouter(prefix="/dashboard", tags=["dashboard"])

# The sections each role had in the old app (sidebar menus), in the same order.
SECTIONS: dict[str, list[dict]] = {
    Role.student: [
        {"key": "courses", "label": "Courses"}, {"key": "schedule", "label": "Schedule"},
        {"key": "live", "label": "Live classes"}, {"key": "resources", "label": "Resources"},
        {"key": "teachers", "label": "Teachers"}, {"key": "messages", "label": "Messages"},
        {"key": "progress", "label": "Progress"}, {"key": "goals", "label": "Goals"},
        {"key": "points", "label": "Points"}, {"key": "achievements", "label": "Achievements"},
        {"key": "leaderboard", "label": "Leaderboard"}, {"key": "career", "label": "Career"},
        {"key": "strategies", "label": "Study strategies"}, {"key": "plans", "label": "Plans"},
        {"key": "support", "label": "Support"}, {"key": "settings", "label": "Settings"},
    ],
    Role.parent: [
        {"key": "children", "label": "My children"}, {"key": "progress", "label": "Progress"},
        {"key": "goals", "label": "Goals"}, {"key": "controls", "label": "Controls"},
        {"key": "teachers", "label": "Teachers"}, {"key": "messages", "label": "Messages"},
        {"key": "link", "label": "Link a child"}, {"key": "support", "label": "Support"},
        {"key": "settings", "label": "Settings"},
    ],
    Role.teacher: [
        {"key": "schedule", "label": "Schedule"}, {"key": "live", "label": "Live classes"},
        {"key": "upload", "label": "Upload resources"}, {"key": "progress", "label": "Learner progress"},
        {"key": "messages", "label": "Messages"}, {"key": "parents", "label": "Parents"},
        {"key": "rankings", "label": "Rankings"}, {"key": "profile", "label": "Profile"},
        {"key": "support", "label": "Support"}, {"key": "settings", "label": "Settings"},
    ],
    Role.admin: [
        {"key": "users", "label": "Users"}, {"key": "payments", "label": "Payments"},
        {"key": "resources", "label": "Resources"}, {"key": "live", "label": "Live classes"},
        {"key": "messages", "label": "Messages"}, {"key": "announcements", "label": "Announcements"},
        {"key": "reviews", "label": "Reviews"}, {"key": "support", "label": "Support"},
        {"key": "planner", "label": "Planner"}, {"key": "activity", "label": "Activity"},
        {"key": "settings", "label": "Settings"},
    ],
}


def _greeting(tz: str | None) -> str:
    try:
        hour = datetime.now(ZoneInfo(tz)).hour if tz else datetime.now(ZoneInfo("Africa/Nairobi")).hour
    except Exception:
        hour = datetime.now(ZoneInfo("Africa/Nairobi")).hour
    return "Good morning" if hour < 12 else "Good afternoon" if hour < 17 else "Good evening"


@router.get("")
def my_dashboard(user: CurrentUser) -> dict:
    return {
        "greeting": f"{_greeting(user.timezone)}, {user.firstname}",
        "role": user.role_key,
        "sections": SECTIONS[user.role_key],
    }
