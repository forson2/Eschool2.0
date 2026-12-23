"""Courses for the app: the same courses and numbers the old courses page shows, read from the course files."""
import json
import os
import subprocess

import pytest

from app.courses.jsdata import CourseFileError, parse_course_file
from app.legacy import oldapp
from app.legacy.flaskshim import app as old_app
from tests.conftest import auth_header

KE = os.path.join(old_app.static_folder, "courses", "KE")


def test_kenya_learner_gets_kenyas_courses_in_the_old_order(client, register):
    h = auth_header(register(country="KE").json())
    r = client.get("/api/v1/courses", headers=h)
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["ready"] and d["country"] == "KE" and d["country_name"]
    ids = [c["id"] for c in d["courses"]]
    assert ids == oldapp._course_ids("KE")          # the dashboard / search / page order
    assert ids[:4] == ["math", "csl", "english", "kiswahili"]
    math = d["courses"][0]
    assert math["subject"] == "Mathematics" and math["grade"] == "Grade 10"
    assert "description" not in math["modules"][0] and math["modules"][0]["questions"] > 0
    # the page's own numbers: lessons = modules, exercises = questions, quizzes = tested modules (+1 course quiz)
    full = client.get("/api/v1/courses/math", headers=h).json()
    mods = full["modules"]
    assert math["stats"]["lessons"] == len(mods)
    assert math["stats"]["exercises"] == sum(len(m.get("mcQuestions") or []) or int(m.get("exercises") or 0) for m in mods)
    assert math["stats"]["quizzes"] == sum(1 for m in mods if m.get("mcQuestions")) + (1 if full["quiz_questions"] else 0)
    assert mods[0]["description"].strip().startswith("<") and full["quiz_questions"][0]["options"]


def test_other_countries_see_the_old_states(client, register):
    for country, ready, coming in [("US", False, True), ("NG", False, False), ("", False, False)]:
        h = auth_header(register(email=f"x{country or 'none'}@example.com", country=country or None).json())
        d = client.get("/api/v1/courses", headers=h).json()
        assert (d["ready"], d["coming"], d["courses"]) == (ready, coming, []), country
        assert client.get("/api/v1/courses/math", headers=h).status_code == 404


def test_grade_comes_from_the_learners_details(client, register):
    h = auth_header(register(country="KE").json())
    client.post("/api/profile/details", json={"grade_level": "Grade 10"}, headers=h)
    assert client.get("/api/v1/courses", headers=h).json()["grade"] == "Grade 10"


def test_course_files_are_served_at_their_old_address(client):
    r = client.get("/static/courses/KE/math.js")
    assert r.status_code == 200 and "ESCHOOL_COURSES" in r.text
    assert client.get("/static/courses/KE/../../../app/main.py").status_code == 404


def test_reader_matches_javascript_for_every_course_file(tmp_path):
    node = subprocess.run(["which", "node"], capture_output=True, text=True).stdout.strip()
    if not node:
        pytest.skip("node is not installed")
    script = tmp_path / "dump.js"
    script.write_text("const fs=require('fs'),vm=require('vm');const ctx={window:{}};vm.createContext(ctx);"
                      "vm.runInContext(fs.readFileSync(process.argv[2],'utf8'),ctx);"
                      "process.stdout.write(JSON.stringify(ctx.window.ESCHOOL_COURSES));")
    for name in sorted(os.listdir(KE)):
        path = os.path.join(KE, name)
        ref = json.loads(subprocess.run([node, str(script), path], capture_output=True, text=True, check=True).stdout)
        with open(path, encoding="utf-8") as fh:
            assert json.loads(json.dumps(parse_course_file(fh.read()))) == ref, name


def test_reader_refuses_code():
    with pytest.raises(CourseFileError):
        parse_course_file("(window.ESCHOOL_COURSES = window.ESCHOOL_COURSES || []).push({ id: alert(1) });")
    with pytest.raises(CourseFileError):
        parse_course_file("console.log('no courses here')")
    assert parse_course_file("(window.ESCHOOL_COURSES = window.ESCHOOL_COURSES || []).push("
                             "{ id:'a', n: -2, s: `x\ny`, t: 'a' + \"b\", l: [1,2,], },);") == \
        [{"id": "a", "n": -2, "s": "x\ny", "t": "ab", "l": [1, 2]}]


def test_old_courses_route_tells_the_website_which_case(client, register):
    h = auth_header(register(country="KE").json())
    r = client.get("/courses", headers=h)
    assert r.headers.get("x-eschool-template") == "Learner/courses.html"
    c = r.json()["context"]
    assert c["courses_ready"] and c["course_country"] == "KE"
    assert c["course_scripts"][0].startswith("/static/courses/KE/math.js?v=")
    assert len(c["course_scripts"]) == len(oldapp._course_ids("KE"))
    h2 = auth_header(register(email="us@example.com", country="US").json())
    c2 = client.get("/courses", headers=h2).json()["context"]
    assert not c2["courses_ready"] and c2["courses_coming"] and c2["course_scripts"] == []


# ---------------------------------------------------------------- the Daily Quiz Test

def test_daily_quiz_is_made_for_the_learner_and_kept_for_the_day(client, register):
    t = register(country="KE").json()
    h = auth_header(t)
    d = client.get("/api/v1/courses/daily-quiz", headers=h).json()
    assert d["planned"] is False and len(d["questions"]) == 5 and d["why"].startswith("Picked for you")
    q = d["questions"][0]
    assert q["options"][q["correct"]]
    # kept in the saved data, like the website does, so both show the same questions all day
    items = client.get("/api/storage", headers=h).json()["items"]
    kept = json.loads(items[f"dqToday_{t['user']['email']}"])
    assert kept["texts"] == [x["question"] for x in d["questions"]] and kept["date"] == d["day"]
    # the same questions on the next visit (looked up by their text, like the website does)
    again = client.get("/api/v1/courses/daily-quiz", headers=h).json()["questions"]
    assert [x["question"] for x in again] == [x["question"] for x in d["questions"]]


def test_daily_quiz_planned_by_eschool_comes_first(client, register, monkeypatch):
    plan = {"title": "Fractions Friday", "pass_pct": 80, "strategy": {"name": "Spacing", "tip": "Little and often."},
            "career": None, "countries": [], "questions": [{"question": "1/2 + 1/4 = ?", "options": ["3/4", "2/6"], "correct": 0, "course": "math"}]}
    monkeypatch.setattr(oldapp, "_planned_quiz_for", lambda conn, uid, day: json.loads(json.dumps(plan)))
    h = auth_header(register(country="KE").json())
    d = client.get("/api/v1/courses/daily-quiz", headers=h).json()
    assert d["planned"] and d["title"] == "Fractions Friday" and d["pass_pct"] == 80 and d["result"] is None
    assert d["questions"] == [{"question": "1/2 + 1/4 = ?", "options": ["3/4", "2/6"], "correct": 0}]
    r = client.post("/api/daily-quiz/submit", json={"answers": ["3/4"]}, headers=h).json()
    assert r["success"] and r["score"] == 1 and r["passed"]
    assert client.get("/api/v1/courses/daily-quiz", headers=h).json()["result"]["passed"]


def test_daily_quiz_pick_matches_the_website(tmp_path):
    from app.courses.daily import smart_daily
    node = subprocess.run(["which", "node"], capture_output=True, text=True).stdout.strip()
    if not node:
        pytest.skip("node is not installed")
    order = ["math.js", "csl.js", "english.js", "kiswahili.js"]
    files = order + sorted(n for n in os.listdir(KE) if n.endswith(".js") and n not in order)
    courses = [c for f in files for c in parse_course_file(open(os.path.join(KE, f), encoding="utf-8").read())]
    fns = os.path.join(os.path.dirname(__file__), "fixtures", "smart_daily.js")
    run = tmp_path / "run.js"
    run.write_text(f"""const fs=require('fs'),vm=require('vm'),path=require('path');const sc=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
const w={{}};const c0={{window:w}};vm.createContext(c0);{json.dumps(files)}.forEach(f=>vm.runInContext(fs.readFileSync(path.join({json.dumps(KE)},f),'utf8'),c0));
const st=Object.assign({{}},sc.items);const ctx={{courses:w.ESCHOOL_COURSES,myCourses:sc.my,MY_GRADE:sc.grade,DQ_EMAIL:sc.email,DQ_WHY:'',DAILY_QUIZ_SIZE:5,
getLocalDateKey:()=>sc.today,dqRead:(n,fb)=>{{try{{const v=JSON.parse(st['dq'+n+'_'+sc.email]||'null');return v==null?fb:v}}catch(e){{return fb}}}},
dqWrite:(n,v)=>{{st['dq'+n+'_'+sc.email]=JSON.stringify(v)}}}};vm.createContext(ctx);
vm.runInContext(fs.readFileSync({json.dumps(fns)},'utf8')+';out=buildSmartDaily();why=DQ_WHY;',ctx);
process.stdout.write(JSON.stringify({{texts:ctx.out.map(q=>q.question),why:ctx.why}}));""")
    q1 = courses[2]["modules"][0]["mcQuestions"][2]["question"]
    cases = [
        ("amina@example.com", "Grade 10", {}, []),
        ("x@y.com", "", {}, []),
        ("wanjirū@example.com", "Grade 7", {}, [{"courseId": "math", "completed": []}]),
        ("k@e.com", "Grade 10", {"dqMissed_k@e.com": json.dumps([{"q": q1, "d": "2026-12-20"}])},
         [{"courseId": "math", "completed": [0, 1, 2, 3]}, {"courseId": "english", "completed": [0]}]),
    ]
    for email, grade, items, my in cases:
        sc = tmp_path / "sc.json"
        sc.write_text(json.dumps({"email": email, "grade": grade, "items": items, "my": my, "today": "2026-12-23"}))
        js = json.loads(subprocess.run([node, str(run), str(sc)], capture_output=True, text=True, check=True).stdout)
        qs, why, _ = smart_daily(courses, {**items, f"myCoursesData_{email}": json.dumps(my)}, email, grade, "2026-12-23")
        assert {"texts": [q["question"] for q in qs], "why": why} == js, email


# ---------------------------------------------------------------- Activities

def test_activity_content_and_module_points(client, register):
    h = auth_header(register(country="KE").json())
    d = client.get("/api/v1/courses/activities/content?course=math&questions=10&topics=8", headers=h).json()
    assert len(d["questions"]) == 10 and len(d["topics"]) == 8
    assert all(q["course"] == "math" and q["options"][q["correct"]] for q in d["questions"])
    assert all(t["course"] == "math" and t["title"] for t in d["topics"])
    every = client.get("/api/v1/courses/activities/content?questions=400", headers=h).json()
    assert len({q["course"] for q in every["questions"]}) > 4
    p = client.get("/api/v1/courses/math/modules/0/points", headers=h).json()
    assert p["name"] == "Classification of Numbers" and p["points"] and p["points"][-1]["sub"]
    assert client.get("/api/v1/courses/math/modules/999/points", headers=h).status_code == 404


def test_activity_ep_once_a_day(client, register):
    h = auth_header(register(country="KE").json())
    first = client.post("/api/ep/activity", json={"activity": "lucky"}, headers=h).json()
    again = client.post("/api/ep/activity", json={"activity": "lucky"}, headers=h).json()
    assert first["success"] and first["ep"] > 0 and again["already"]
