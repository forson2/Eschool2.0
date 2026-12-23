import { useCallback, useEffect, useMemo, useState } from 'react';

import { useSession } from '@/lib/session';
import { loadDetails, saveDetails, type Details } from '@/lib/settings';

type Key = keyof Details;

/** The fields that count towards "profile complete" (the website's list). */
export const completeKeys = (learner: boolean): Key[] =>
  learner
    ? ['firstname', 'lastname', 'date_of_birth', 'bio', 'dream_career', 'career_area', 'fav_subjects', 'learning_goal', 'school', 'grade_level', 'country']
    : ['firstname', 'lastname', 'bio', 'school', 'country'];

/**
 * Your details as saved, a draft you edit, and which fields changed. Saving sends only the changed fields,
 * like the website does, and shows the server's message under each field it didn't accept.
 */
export function useDetails() {
  const { api, reloadUser } = useSession();
  const [saved, setSaved] = useState<Details | null>(null);
  const [draft, setDraft] = useState<Details | null>(null);
  const [subjects, setSubjects] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<Key, string>>>({});

  const fetchDetails = useCallback(async () => {
    try {
      const d = await loadDetails(api);
      setSaved(d.details);
      setDraft(d.details);
      setSubjects(d.subjects);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Your details could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    let alive = true;
    loadDetails(api)
      .then((d) => alive && (setSaved(d.details), setDraft(d.details), setSubjects(d.subjects), setError(null)))
      .catch((e) => alive && setError(e instanceof Error ? e.message : 'Your details could not be loaded.'))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [api]);

  const load = useCallback(async () => {
    setLoading(true);
    await fetchDetails();
  }, [fetchDetails]);

  const changed = useMemo(() => {
    if (!saved || !draft) return {} as Partial<Details>;
    const out: Partial<Record<Key, unknown>> = {};
    for (const k of Object.keys(draft) as Key[]) if ((draft[k] ?? '') !== (saved[k] ?? '')) out[k] = draft[k];
    return out as Partial<Details>;
  }, [saved, draft]);
  const dirty = Object.keys(changed).length > 0;

  const set = useCallback(<K extends Key>(key: K, value: Details[K]) => {
    setDraft((d) => (d ? { ...d, [key]: value } : d));
    setErrors((e) => (e[key] ? { ...e, [key]: undefined } : e));
  }, []);

  /** Returns null when saved, or the message to show. */
  const save = useCallback(async (): Promise<string | null> => {
    if (!dirty) return null;
    setSaving(true);
    const r = await saveDetails(api, changed);
    setSaving(false);
    if (!r.ok) {
      setErrors(r.errors as Partial<Record<Key, string>>);
      return Object.values(r.errors)[0] ?? r.message;
    }
    setErrors({});
    await load();
    if ('firstname' in changed || 'lastname' in changed || 'country' in changed) await reloadUser().catch(() => {});
    return null;
  }, [api, changed, dirty, load, reloadUser]);

  const discard = useCallback(() => {
    setDraft(saved);
    setErrors({});
  }, [saved]);

  return { saved, draft, subjects, error, loading, saving, errors, dirty, set, save, discard, reload: load };
}
