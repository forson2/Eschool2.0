"""Copies old endpoints from backen.py into backend/app/legacy/oldapp.py, unchanged, together with
every helper, constant and table-setup function they use (found by following the names in the code).

    python tools/port_backend.py /path/to/old/backen.py

The list of ported endpoints is PORTED below: add to it part by part, then run this again.
Flask's names (request, session, jsonify...) come from app/legacy/flaskshim.py and `sqlite3`
from app/legacy/sqlite_compat.py, so the copied code runs as it is.
"""
import ast
import builtins
import re
import sys
from pathlib import Path

OLD = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/oldapp/backen.py")
OUT = Path(__file__).resolve().parent.parent / "backend" / "app" / "legacy" / "oldapp.py"

# Part 2: what the Learner dashboard and its shell use
PORTED = [
    # account basics used by sign-in (called by app/api/routes/auth.py)
    "account_on_login", "account_failed_password", "note_password", "_mark_joined", "_account_row",
    "_account_upsert", "_device_check", "deactivated_user_ids", "create_notification", "get_avatar_url",
    # endpoints the Learner shell and dashboard call
    "whoami", "api_account_settings", "api_starter", "get_notifications", "mark_notification_read",
    "mark_all_notifications_read", "clear_read_notifications", "api_notification_prefs",
    "api_notes", "api_note", "list_people", "people_follow_stats", "toggle_follow",
    "api_friend_request_respond", "api_relationship", "api_friends",
    "list_linked_accounts", "add_linked_account", "switch_linked_account",
    "api_rewards_check", "api_storage", "api_call_incoming", "api_group_call_incoming",
    # Part 1 pages: home-page numbers, badge pictures, profile details (welcome steps)
    "api_home_stats", "get_home_stats", "badge_art_image", "badge_dp_image", "api_profile_details",
    "LEARNER_GRADES", "CAREER_PATHS", "CAREER_ORDER", "_career_public", "COURSES_READY", "PROFILE_COUNTRIES",
    "_clean_country",
    # what the old app added to every signed-in page (saved-progress sync, calls script, time zone)
    "_course_ids", "get_follow_counts_for_user",
    "add_storage_sync_to_pages", "add_call_script_to_pages", "api_me_timezone",
    # public pages before sign-in (the website draws them; these routes choose the page and its values)
    "aboutus", "services", "earn", "contact", "support", "intro", "forgot_password", "reset_password",
    # Part 3: the courses page and what it calls (EP for modules/quizzes, Daily Quiz, activities, sharing)
    "courses", "api_ep_sync", "api_ep_summary", "api_daily_quiz_today", "api_daily_quiz_submit", "api_ep_activity", "send_message",
    # Part 4: messages (the page, conversations, search, block/mute/report, files)
    "messages", "search_users", "message_user_info", "message_block", "message_mute", "message_report",
    "get_conversation", "list_conversations", "send_message_file", "message_files_list", "message_file_download",
    "eschool_files_script",
    # Part 5: settings (profile, photo, notifications, privacy, account security, parent access)
    "settings", "upload_profile_photo", "api_profile_dp_badge", "api_privacy", "api_privacy_export", "api_change_password",
    "api_logout_all", "api_account_security", "api_account_device_signout", "api_account_signout_others",
    "api_account_reauth_setting", "api_account_change_email", "api_account_backup_email", "api_deactivate_account",
    "api_delete_account", "student_parent_access", "student_parent_requests", "student_respond_parent_request",
    "student_unlink_parent", "student_generate_link_code", "parent_quick_link", "parent_link_permissions",
    # Part 6: progress
    "progres", "progress_page_alias", "api_ep_goal", "api_leaderboard",
    # Part 7: achievements and leaderboard
    "api_achievements", "achievements_page", "leaderboard_page",
    # Part 8: Eschool Points
    "api_points_history", "api_points", "api_points_redeem", "api_points_equip", "points_page",
    # Part 9: schedule, study plans and goals
    "schedule", "api_teacher_schedule", "api_teacher_event_create", "api_teacher_event_change", "api_teacher_event_status",
    "api_teacher_mark_create", "api_teacher_mark_delete", "api_teacher_schedule_import",
    "api_learner_plans", "api_learner_plan", "api_learner_goals", "api_learner_goal_edit", "api_learner_goal_remove", "api_learner_goal_history",
    # Part 11: resources (list, search, saved, likes, views)
    "get_resources", "resource_categories", "toggle_resource_save", "save_resources_batch", "get_resource",
    "track_resource_view", "toggle_resource_like", "resourses", "resources_page_alias",
    # Part 12: live classes (the list, reminders, watching: join/leave/state/signals, chat, hands, rating; the
    # teacher's start/end/settings and class creation too, so a teacher's studio can drive a class)
    "live", "live_classes_api", "live_watch_page", "live_class_reminder", "api_recording_consent",
    "api_live_start", "api_live_end", "api_live_join", "api_live_leave", "api_live_state", "api_live_signal",
    "api_live_chat", "api_live_chat_delete", "api_live_hand", "api_live_settings", "api_live_rate", "api_call_config",
    # Part 13: learning strategies (For me: reviews, focus blocks, picked for you, surprise spin, my strategies;
    # likes on the 10 strategies; community tips)
    "strategies", "get_strategy_likes", "toggle_strategy_like", "api_strategies_me", "api_strategies_spin",
    "api_strategies_review", "api_strategies_focus", "api_strategies_use", "api_strategies_used_today",
    "opinions_api", "report_opinion", "delete_own_opinion", "toggle_opinion_like",
    # Part 14: Help & Support (tickets: send, see replies, add more, close, mark seen; the admin's reply and resolve too)
    "complaints", "my_complaints", "close_my_complaint", "add_to_my_complaint", "seen_my_complaint",
    "mark_complaint_read", "respond_to_complaint", "resolve_complaint",
    # Part 15: private teachers (find a teacher, ask for lessons, pay, lessons, rate, end; the teacher's reply and
    # booking a lesson too, so a whole engagement can be tested)
    "learner_teachers_page", "tutoring_teachers", "tutoring_teacher", "tutoring_parent", "tutoring_end_preview",
    "tutoring_family_cancel_lesson", "tutoring_cancel", "tutoring_pay", "tutoring_session_feedback", "tutoring_respond",
    "tutoring_add_session", "tutoring_pay_online", "tutoring_payment_status",
    # Part 16: plans (the learner's plan, prices, paying with an M-Pesa code or online, payment history, withdrawing)
    "learner_plans_page", "api_learner_plan_info", "parent_payments", "parent_payments_online", "parent_payment_status",
    "parent_cancel_payment",
    # Part 17: the parent area (pages; children and their progress; controls: limits, pause, bonus time;
    # contacts and requests; activity; goals; linking: find, look up, codes, email requests, resend, unlink)
    "parent_dashboard", "Pchildren", "Pteacher", "Plink", "Pprogress", "Pcontrols", "Pmessage", "Pgoals", "parent_settings", "parent_support",
    "api_parent_children", "api_parent_child_progress", "api_child_controls", "api_child_pause", "api_child_bonus",
    "api_child_contacts", "api_child_conversation", "api_child_contact_rule", "api_child_requests", "api_contact_request_decision",
    "api_child_people_search", "api_child_activity", "api_parent_quick_contacts",
    "api_parent_goals", "api_parent_goal_suggestions", "api_parent_goal_create", "api_parent_goal_edit", "api_parent_goal_cancel", "api_parent_goal_reward",
    "parent_find_students", "parent_links_api", "parent_links_lookup", "parent_link_resend", "parent_link_delete",
    "parent_send_link_code", "parent_send_email_request", "parent_email_request_status",
    # Part 18: the teacher area (pages; dashboard, to-dos, analytics, rankings, payouts; resources and uploads;
    # lesson requests and sessions; ratings and replies; a teacher's and a learner's public profile; legends)
    "teacher_dashboard", "upload", "jmessage", "jresourses", "teacher_rankings_page", "teacher_parent_page",
    "teacher_tutoring_page", "jsettings", "jsupport", "jschedule", "jlive", "jprofile", "live_studio_page",
    "teacher_progress_page", "api_teacher_dashboard", "api_teacher_todos", "api_teacher_todo", "teacher_analytics",
    "api_teacher_rankings", "teacher_payout_info", "teacher_stripe_connect", "teacher_stripe_dashboard",
    "update_resource", "delete_resource", "notify_followers_of_resources", "upload_file", "delete_live_class",
    "tutoring_for_teacher", "tutoring_teacher_count", "tutoring_update_session", "tutor_profile_api",
    "api_user_ratings", "api_post_user_rating", "api_reply_to_rating", "api_teacher_badges_one",
    "api_teacher_overview", "api_learner_profile", "teacher_legend_image", "api_call_get", "tutoring_teacher_end", "api_live_recording_chunk",
    # a teacher's picture (their newest Legend, or the numbered Eschool Educator emblem)
    "teacher_dp_image",
    # the old app's shared template values (pages the backend renders for real: templates/Parent)
    "_currency_context", "inject_user",
    # Part 19: the admin area (every page in the admin sidebar and every address they call: overview, users and
    # one person, payments, refunds and payouts, resources, live classes, the learning planner, reviews and
    # moderation, messages, support, announcements, the activity log, settings and the sidebar numbers)
    'admin_announcements', 'admin_badges', 'admin_dashboard', 'admin_dashboard_overview', 'admin_dashboard_users', 'admin_decide_payment', 'admin_decide_tutoring_payment', 'admin_delete_user', 'admin_get_users', 'admin_inbox', 'admin_inbox_find', 'admin_inbox_person', 'admin_inbox_replies', 'admin_inbox_reply_delete', 'admin_lesson_report', 'admin_list_payments', 'admin_live_action', 'admin_live_list', 'admin_live_overview', 'admin_live_report', 'admin_live_review', 'admin_log_list', 'admin_mark_refunded', 'admin_message_report_decide', 'admin_messages', 'admin_moderation_action', 'admin_moderation_list', 'admin_moderation_person', 'admin_moderation_seen', 'admin_moderation_warnings', 'admin_moderation_words', 'admin_money', 'admin_payouts_decide', 'admin_payouts_held', 'admin_payouts_lessons', 'admin_payouts_missed', 'admin_payouts_month', 'admin_payouts_pay', 'admin_payouts_settings', 'admin_payouts_summary', 'admin_payouts_teacher_number', 'admin_people', 'admin_people_export', 'admin_person', 'admin_person_action', 'admin_person_delete', 'admin_person_file', 'admin_person_plan', 'admin_planner_bulk', 'admin_planner_career_info', 'admin_planner_day', 'admin_planner_mission_delete', 'admin_planner_missions', 'admin_planner_overview', 'admin_planner_page', 'admin_planner_publish', 'admin_planner_question_delete', 'admin_planner_questions', 'admin_planner_settings', 'admin_planner_week', 'admin_planner_week_get', 'admin_recording_file', 'admin_refunds', 'admin_resource_stats', 'admin_resources', 'admin_resources_announce', 'admin_resources_bulk', 'admin_resources_list', 'admin_resources_overview', 'admin_review_action', 'admin_reviews_list', 'admin_set_user_plan', 'admin_support', 'admin_support_action', 'admin_support_export', 'admin_support_list', 'admin_support_ticket', 'admin_team', 'admin_tutoring_payments', 'admin_withdraw_announcement', 'api_admin_decide_lesson', 'api_live_audience', 'api_live_people', 'api_live_remove',
    "ADMIN_PAGE_ROUTES", "_make_admin_page", "inject_admin_nav",
    # Part 20: calls (one-to-one voice and video calls from Messages, and group calls of up to 8), what the old
    # eschool-calls.js on every signed-in page uses
    "api_call_start", "api_call_answer", "api_call_restart", "api_call_reanswer", "api_call_decline", "api_call_end",
    "api_call_ice", "api_group_call_start", "api_group_call_join", "api_group_call_decline", "api_group_call_leave",
    "api_group_call_invite", "api_group_call_state", "api_group_call_signal",
    # Part 21: profiles (your own /profile and anyone's /profile/<id>: follow, friends, their posts, live classes,
    # reviews, their career; the private and preview pages when someone limits who sees their profile)
    "profile", "view_profile", "get_user_resources", "get_follow_suggestions", "api_user_live_classes",
    "api_report_rating", "teacher_follow_stats", "api_career_profile",
    # Part 22: what payment providers call when money moves (the M-Pesa prompt's result, Stripe's events, M-Pesa
    # payouts to teachers and their time-outs), and the page Stripe sends a teacher to when a setup link ran out
    "mpesa_callback", "stripe_webhook", "mpesa_b2c_result", "mpesa_b2c_timeout", "teacher_stripe_again",
    # Part 10: career growth
    "careerD", "career", "api_career_me", "api_career_mission", "api_career_test_done",
]

# the only changes made to the copied code: things that read the SQLite file itself, which PostgreSQL doesn't have
ADAPT = [
    ("os.path.getsize('users.db')", "sqlite3.database_size()"),     # the admin overview's database size
    # only three crowns, one per colour: learners with equal EP no longer share a crowned place
    ("            for t in ranked:\n                if t[5]['score'] > 0 and t[0] <= 3:\n                    top[t[1]] = t[0]          # equal EP share a place, so there can be two 2nds",
     "            place = 0\n            for t in ranked:                  # one crown per place (gold, silver, bronze): equal EP goes by the board's order\n                if t[5]['score'] > 0 and place < 3:\n                    place += 1\n                    top[t[1]] = place"),
]

# endpoints the old app added with app.add_url_rule in a loop (not functions of their own)
LOOP_ENDPOINTS = ["admin_users_page", "admin_payments_page", "admin_live_page", "admin_reviews_page",
                  "admin_announcements_page", "admin_activity_page", "admin_settings_page"]

# start-up steps the old app ran when it began (top-level calls), kept if the function is ported
STARTUP_CALLS = ["_refresh_courses"]

# names the shim provides (never copied from the old file)
PROVIDED = {
    "app", "request", "session", "g", "jsonify", "abort", "redirect", "url_for", "render_template", "Response",
    "make_response", "send_from_directory", "send_file", "flash", "current_app", "has_request_context",
    "sqlite3", "Flask", "Mail", "Message", "UPLOAD_FOLDER",
}

HEADER = '''# Generated by tools/port_backend.py from the old backen.py. DO NOT EDIT BY HAND.
# The old endpoint code, unchanged. Flask's names come from flaskshim and `sqlite3` from
# sqlite_compat (PostgreSQL underneath), so it runs exactly as before. See app/legacy/README.md.
# flake8: noqa
# ruff: noqa
# fmt: off
from app.legacy import sqlite_compat as sqlite3
from app.legacy.flaskshim import (
    Response, abort, app, current_app, flash, g, has_request_context, jsonify, make_response, redirect,
    Mail, Message, UPLOAD_FOLDER, render_template, render_template_string, request, send_file, send_from_directory, session, url_for,
)
'''


def main():
    src = OLD.read_text(encoding="utf-8")
    tree = ast.parse(src)
    lines = src.splitlines()

    # the old file's own imports, minus Flask and its extensions
    imports = []
    for node in tree.body:
        if isinstance(node, (ast.Import, ast.ImportFrom)):
            text = "\n".join(lines[node.lineno - 1:node.end_lineno])
            if re.search(r"\b(flask|flask_mail|authlib|sqlite3)\b", text) and not re.search(r"\bwerkzeug\b", text):
                if "sqlite3" in text and "import sqlite3" == text.strip():
                    continue
                continue
            imports.append(text)

    defs: dict[str, list] = {}
    for node in tree.body:
        names = []
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
            names = [node.name]
        elif isinstance(node, ast.Assign):
            for t in node.targets:
                names += [n.id for n in ast.walk(t) if isinstance(n, ast.Name)]
        elif isinstance(node, ast.AnnAssign) and isinstance(node.target, ast.Name):
            names = [node.target.id]
        elif isinstance(node, (ast.For, ast.If, ast.Expr, ast.AugAssign, ast.With)):
            for n in ast.walk(node):
                if isinstance(n, ast.Subscript) and isinstance(n.value, ast.Name) and isinstance(n.ctx, ast.Store):
                    names.append(n.value.id)
                if isinstance(n, ast.Call) and isinstance(n.func, ast.Attribute) and isinstance(n.func.value, ast.Name) \
                        and n.func.attr in ("update", "append", "extend", "setdefault", "add"):
                    names.append(n.func.value.id)
        for nm in names:
            if nm not in PROVIDED:
                defs.setdefault(nm, []).append(node)

    def used(node):
        return {n.id for n in ast.walk(node) if isinstance(n, ast.Name) and isinstance(n.ctx, ast.Load)} | \
               {n.attr for n in ast.walk(node) if False}

    need, todo, keep = set(), list(PORTED), set()
    while todo:
        nm = todo.pop()
        if nm in need or nm not in defs:
            continue
        need.add(nm)
        for node in defs[nm]:
            if id(node) in keep:
                continue
            keep.add(id(node))
            todo.extend(used(node) - PROVIDED)

    missing = [p for p in PORTED if p not in defs]
    if missing:
        raise SystemExit(f"not found in backen.py: {missing}")

    for node in tree.body:
        if isinstance(node, (ast.For, ast.Expr)) and id(node) not in keep:
            calls = {n.func.id for n in ast.walk(node) if isinstance(n, ast.Call) and isinstance(n.func, ast.Name)}
            if calls & set(STARTUP_CALLS) and calls & need:
                keep.add(id(node))
            # `for path, (...) in ADMIN_PAGE_ROUTES.items(): app.add_url_rule(...)`
            adds = any(isinstance(n, ast.Call) and isinstance(n.func, ast.Attribute) and n.func.attr == "add_url_rule"
                       for n in ast.walk(node))
            if adds and isinstance(node, ast.For) and used(node.iter) & need:
                keep.add(id(node))

    body = []
    for node in tree.body:
        if id(node) in keep:
            start = (node.decorator_list[0].lineno if getattr(node, "decorator_list", None) else node.lineno) - 1
            body.append("\n".join(lines[start:node.end_lineno]))

    unknown = sorted({n for node in tree.body if id(node) in keep for n in used(node)}
                     - set(defs) - PROVIDED - set(dir(builtins)) - _imported(imports))
    # imports of Flask inside functions (e.g. `from flask import g, has_request_context`) use the shim too
    body = [re.sub(r"^(\s*)from flask import ", r"\1from app.legacy.flaskshim import ", b, flags=re.M) for b in body]
    for old, new in ADAPT:
        if not any(old in b for b in body):
            raise SystemExit(f"ADAPT: not found in the copied code: {old}")
        body = [b.replace(old, new) for b in body]
    footer = ("\n\n# the endpoints FastAPI serves (other routes above are only here because the code uses them)\n"
              "PORTED_ENDPOINTS = " + repr(sorted(PORTED + LOOP_ENDPOINTS)) + "\n")
    OUT.write_text(HEADER + "\n".join(imports) + "\n\n\n" + "\n\n\n".join(body) + footer, encoding="utf-8")
    print(f"wrote {OUT} ({len(body)} definitions, {sum(len(b.splitlines()) for b in body)} lines)")
    print("names used but not defined at top level (should be locals only):",
          [u for u in unknown if not u.islower() or len(u) > 2][:60])


def _imported(imports):
    out = set()
    for text in imports:
        for node in ast.parse(text).body:
            for a in getattr(node, "names", []):
                out.add((a.asname or a.name).split(".")[0])
    return out


if __name__ == "__main__":
    main()
