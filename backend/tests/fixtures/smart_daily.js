// The Daily Quiz picking code from the old templates/Learner/courses.html, unchanged, to compare app/courses/daily.py with.
function daysBetweenDateKeys(dateKeyA, dateKeyB) {
        const [ay, am, ad] = dateKeyA.split('-').map(Number);
        const [by, bm, bd] = dateKeyB.split('-').map(Number);
        const utcA = Date.UTC(ay, am - 1, ad);
        const utcB = Date.UTC(by, bm - 1, bd);
        return Math.round((utcB - utcA) / 86400000);
    }
function hashString(str) {
        let h = 1779033703 ^ str.length;
        for (let i = 0; i < str.length; i++) {
            h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
            h = (h << 13) | (h >>> 19);
        }
        return h >>> 0;
    }
function seededRandom(seed) {
        let a = seed;
        return function () {
            a |= 0; a = (a + 0x6D2B79F5) | 0;
            let t = Math.imul(a ^ (a >>> 15), 1 | a);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }
function dqBank() {
        const out = [];
        courses.forEach(c => {
            const add = (q, mi, lesson) => { if (q && q.question && Array.isArray(q.options) && typeof q.correct === 'number' && q.options[q.correct] != null) out.push({ q, course: c.id, level: c.level || '', mi, lesson }); };
            (c.modules || []).forEach((m, mi) => (m.mcQuestions || []).forEach(q => add(q, mi, m.name)));
            (c.quizQuestions || []).forEach(q => add(q, -1, 'Course quiz'));
        });
        return out;
    }
function dqGrade() { try { const g = (String(MY_GRADE || '').match(/grade\s*(\d+)/i) || [])[1]; return g ? 'grade-' + g : ''; } catch (e) { return ''; } }
function buildSmartDaily() {
        const today = getLocalDateKey();
        const bank = dqBank();
        const byText = {}; bank.forEach(b => { byText[b.q.question] = b; });
        const kept = dqRead('Today', null);
        if (kept && kept.date === today && Array.isArray(kept.texts)) {
            const qs = kept.texts.map(t => byText[t]).filter(Boolean).map(b => b.q);
            if (qs.length) { DQ_WHY = kept.why || ''; return qs; }
        }
        const rand = seededRandom(hashString(today + DQ_EMAIL));
        const mix = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
        const seen = {}; Object.entries(dqRead('Seen', {})).forEach(([d, texts]) => { if (daysBetweenDateKeys(d, today) <= 7 && d !== today) (texts || []).forEach(t => { seen[t] = 1; }); });
        const picked = [], used = {};
        const take = (list, k) => { let n = 0; for (const b of mix(list)) { if (n >= k || picked.length >= DAILY_QUIZ_SIZE) break; if (!used[b.q.question] && !seen[b.q.question]) { used[b.q.question] = 1; picked.push(b); n++; } } return n; };
        // what this learner is taking, and how far they got in each course
        const mine = {}; (myCourses || []).forEach(e => { const done = (e.completed || []).map(Number).filter(n => n >= 0); mine[e.courseId] = done.length ? Math.max.apply(null, done) + 1 : 0; });
        const myIds = Object.keys(mine).filter(id => courses.some(c => c.id === id));
        const grade = dqGrade();
        const missed = dqRead('Missed', []).map(m => byText[m.q]).filter(Boolean);
        const nMiss = take(missed, 1);
        const studied = bank.filter(b => b.course in mine && b.mi >= 0 && b.mi < mine[b.course]);
        const nStudied = take(studied, 2);
        const current = bank.filter(b => b.course in mine && (b.mi === mine[b.course] || b.mi === -1));
        take(current, DAILY_QUIZ_SIZE);
        const sameGrade = bank.filter(b => (!grade || b.level === grade) && (myIds.length ? myIds.indexOf(b.course) > -1 : true));
        take(sameGrade, DAILY_QUIZ_SIZE);
        take(bank.filter(b => !grade || b.level === grade), DAILY_QUIZ_SIZE);
        if (picked.length < DAILY_QUIZ_SIZE) { Object.keys(seen).forEach(t => { delete seen[t]; }); take(bank, DAILY_QUIZ_SIZE); }
        const parts = [];
        if (nMiss) parts.push('1 you got wrong before');
        if (nStudied) parts.push(nStudied + ' from lessons you studied');
        const rest = picked.length - nMiss - nStudied;
        if (rest > 0) parts.push(rest + (myIds.length ? ' from your courses' : ' from your subjects'));
        DQ_WHY = parts.length ? 'Picked for you: ' + parts.join(', ') + '.' : '';
        const order = mix(picked);
        dqWrite('Today', { date: today, texts: order.map(b => b.q.question), why: DQ_WHY });
        return order.map(b => b.q);
    }