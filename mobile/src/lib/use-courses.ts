import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '@eschool/shared';

import { getCourse, getCourses, getDailyQuiz, stateFrom, type Course, type CourseList, type DailyQuiz, type SavedState } from '@/lib/courses';
import { useSession } from '@/lib/session';

/** Full courses (with every lesson) are big, so each is fetched once per app run. */
const fullCourses = new Map<string, Promise<Course>>();
let lastList: CourseList | null = null;

const messageOf = (e: unknown, what: string) => (e instanceof ApiError && e.status !== 0 ? e.message : `Couldn’t load ${what}. Check your connection and try again.`);

/**
 * The learner's course list and their saved progress, loaded when the screen opens and again whenever it
 * comes back into view (so a module finished in a lesson, or on the website, shows at once).
 */
export function useCourseList() {
  const { api, user } = useSession();
  const [list, setList] = useState<CourseList | null>(lastList);
  const [state, setState] = useState<SavedState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const first = useRef(true);

  const fetchAll = useCallback(async () => {
    const [l, storage] = await Promise.all([getCourses(api), api.old<{ items: Record<string, string | null> }>('/api/storage')]);
    lastList = l;
    return { l, s: stateFrom(storage.items || {}, user?.email ?? '', user?.id ?? 0, l.courses) };
  }, [api, user?.email, user?.id]);

  const load = useCallback(
    () =>
      fetchAll()
        .then(({ l, s }) => {
          setList(l);
          setState(s);
          setError(null);
        })
        .catch((e) => setError(messageOf(e, 'your courses'))),
    [fetchAll],
  );

  useEffect(() => {
    fetchAll()
      .then(({ l, s }) => {
        setList(l);
        setState(s);
        setError(null);
      })
      .catch((e) => setError(messageOf(e, 'your courses')));
  }, [fetchAll]);

  useFocusEffect(
    useCallback(() => {
      if (first.current) {
        first.current = false;
        return;
      }
      load();
    }, [load]),
  );

  return { list, state, error, reload: load, setState };
}

/** One course in full, plus the saved progress. */
export function useCourse(id: string) {
  const { api, user } = useSession();
  const [course, setCourse] = useState<Course | null>(null);
  const [state, setState] = useState<SavedState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const first = useRef(true);

  const fetchAll = useCallback(async () => {
    let p = fullCourses.get(id);
    if (!p) {
      p = getCourse(api, id);
      fullCourses.set(id, p);
      p.catch(() => fullCourses.delete(id));   // try again next time
    }
    // the whole list is needed too: saved progress is cleaned against every course (never only this one,
    // which would drop the others' finished modules on the next save)
    const [c, storage, l] = await Promise.all([
      p, api.old<{ items: Record<string, string | null> }>('/api/storage'), lastList ? Promise.resolve(lastList) : getCourses(api),
    ]);
    lastList = l;
    return { c, s: stateFrom(storage.items || {}, user?.email ?? '', user?.id ?? 0, l.courses) };
  }, [api, id, user?.email, user?.id]);

  const load = useCallback(
    () =>
      fetchAll()
        .then(({ c, s }) => {
          setCourse(c);
          setState(s);
          setError(null);
        })
        .catch((e) => setError(messageOf(e, 'this course'))),
    [fetchAll],
  );

  useEffect(() => {
    fetchAll()
      .then(({ c, s }) => {
        setCourse(c);
        setState(s);
        setError(null);
      })
      .catch((e) => setError(messageOf(e, 'this course')));
  }, [fetchAll]);

  useFocusEffect(
    useCallback(() => {
      if (first.current) {
        first.current = false;
        return;
      }
      load();
    }, [load]),
  );

  return { course, state, error, reload: load, setState };
}

/** Today's Daily Quiz Test and the saved progress (for the streak and today's result). */
export function useDailyQuiz() {
  const { api, user } = useSession();
  const [quiz, setQuiz] = useState<DailyQuiz | null>(null);
  const [state, setState] = useState<SavedState | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchAll = useCallback(async () => {
    // the quiz first: making it may save the day's pick, which the saved data read next then includes
    const q = await getDailyQuiz(api);
    const [storage, l] = await Promise.all([
      api.old<{ items: Record<string, string | null> }>('/api/storage'), lastList ? Promise.resolve(lastList) : getCourses(api),
    ]);
    lastList = l;
    return { q, s: stateFrom(storage.items || {}, user?.email ?? '', user?.id ?? 0, l.courses) };
  }, [api, user?.email, user?.id]);

  const load = useCallback(
    () =>
      fetchAll()
        .then(({ q, s }) => {
          setQuiz(q);
          setState(s);
          setError(null);
        })
        .catch((e) => setError(messageOf(e, 'today’s Daily Quiz'))),
    [fetchAll],
  );

  useEffect(() => {
    fetchAll()
      .then(({ q, s }) => {
        setQuiz(q);
        setState(s);
        setError(null);
      })
      .catch((e) => setError(messageOf(e, 'today’s Daily Quiz')));
  }, [fetchAll]);

  return { quiz, state, error, reload: load, setState };
}
