/** Profiles (the old /profile and /profile/<id>): the values the old route chose, and the data each part reads. */

export type DpBadge = { key: string; title: string; description: string; tier_label: string; tier_color: string; color: string; icon: string };

/** What the old route gave Learner/profile.html or Teacher/teacher-profile.html (build_profile_context). */
export type ProfileCtx = {
  profile_user_id: number;
  firstname: string;
  lastname: string;
  username: string;
  avatar_url?: string | null;
  bio: string;
  dp: { badge: DpBadge | null; badges: number; earned: number } | null;
  is_own_profile: boolean;
  is_following: boolean;
  profile_role: 'student' | 'teacher' | 'parent' | 'admin' | string;
  hidden_parts: string[];
  friends_count: number;
  teachers_count: number;
  learners_count: number;
  posts_count: number;
  rel_state: 'self' | 'teacher' | 'friends' | 'sent' | 'received' | 'none' | 'parent' | 'not_allowed' | string;
  rel_request_id: number | null;
  friend_requests_count: number;
};

/** The old "is a parent", "private" and "preview" pages. */
export type ParentNote = { name: string };
export type PrivateNote = { name: string; first: string; mode: 'friends_limited' | 'only_me' | 'chosen'; vis: string | null };
export type Preview = { uid: number; name: string; first: string; badge: string | null; level: number; career: { name: string; icon: string; color: string } | null; state: string; vis: string };

export type Page =
  | { template: 'Profile/parent'; context: ParentNote }
  | { template: 'Profile/private'; context: PrivateNote }
  | { template: 'Profile/preview'; context: Preview }
  | { template: 'Learner/profile.html' | 'Teacher/teacher-profile.html'; context: ProfileCtx };

export type Achievement = {
  key: string; title: string; description: string; icon: string; color: string; tier_label: string; tier_color: string;
  unlocked: boolean; unlocked_at: string | null; percent: number; progress: number; target: number; badge: boolean;
};

/** GET /api/users/<id>/learner-profile: the server leaves out what the learner keeps private. */
export type LearnerData = {
  has_data: boolean;
  hidden: string[];
  rank: number | null;
  ranked_total: number;
  top_percent: number | null;
  updated: string;
  unlocked_count: number;
  achievements: Achievement[];
  stats: {
    level: number; ep: number; ep_month?: number; ep_week?: number; ep_to_next: number; level_progress: number;
    quiz_streak: number; best_quiz_streak: number; module_streak: number; best_module_streak: number;
    score_grade?: string | null; avg_score?: number | null; grade_note?: string; score_subjects?: number;
    total_score?: number | null; total_possible?: number;
    courses: { id: string; name: string; progress: number }[];
  };
};

export type CareerData = {
  own: boolean;
  career: null | {
    name: string; color: string; icon: string; area_label: string; training: string; years: string; chosen_at?: string | null;
    readiness: number | null;
    subjects: { name: string; course: string | null; need_letter: string; done_pct: number; score: number | null; target: number; letter: string | null; status: string }[];
    badge: { level: number; levels: { level: number; title: string; earned: boolean }[] };
  };
};

export type LbEntry = { id: number; name: string; initials: string; avatar_url: string | null; rank: number; ep_month: number; level: number; is_me: boolean; is_focus: boolean };

export type LiveClass = { id: number; title: string; description: string; scheduled_at: string; duration_minutes: number | null; state: string; peak_viewers: number; subject: string };

export type Review = { id: number; reviewer_name: string; stars: number; comment: string; created_at: string; reply?: string | null; mine?: boolean };
export type Ratings = {
  average: number; count: number; distribution: Record<string, number>; reviews: Review[];
  can_review: boolean; my_review: { stars: number; comment: string } | null;
};

export type FriendPerson = { id: number; name: string; initials: string; avatar_url: string | null; request_id?: number };
export type Friends = { is_me: boolean; friends: FriendPerson[]; incoming: FriendPerson[]; sent: FriendPerson[]; teachers: FriendPerson[] };

/** The old page's live/upcoming/ended rule (classStatus): live only while the teacher is broadcasting. */
export function classStatus(c: LiveClass, now = Date.now()): 'live' | 'upcoming' | 'ended' {
  if (c.state === 'live') return 'live';
  const start = Date.parse(c.scheduled_at);
  const mins = Number(c.duration_minutes) > 0 ? Number(c.duration_minutes) : 60;
  if (c.state === 'ended' || (!Number.isNaN(start) && now > start + mins * 60000)) return 'ended';
  return 'upcoming';
}

/** "1st", "2nd", "13th" (ordinalRank on the old page). */
export function ordinal(n: number): string {
  const v = n % 100;
  const s = v >= 11 && v <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th';
  return `${n}${s}`;
}

/** The private page's words for each case, as on the old site. */
export function privateWords(p: PrivateNote): { title: string; text: string; friends: boolean } {
  if (p.mode === 'friends_limited') {
    return {
      title: `${p.first} has limited their profile`,
      text: `${p.first} has chosen to keep their profile ${p.vis === 'teachers' ? 'for teachers and parents only' : 'to themselves'} for now, so even friends can't open it. Nothing has changed between you: you can still message each other and learn together in courses and live classes.`,
      friends: true,
    };
  }
  if (p.mode === 'only_me') {
    return {
      title: `${p.name}'s profile is private`,
      text: `${p.first} has chosen to keep their profile to themselves, so nobody else can open it right now. You can still learn together in courses and live classes.`,
      friends: false,
    };
  }
  return { title: `${p.name}'s profile is private`, text: `${p.name} has chosen who can see their profile. You can still learn together in courses and live classes.`, friends: false };
}
