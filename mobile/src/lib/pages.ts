import type { IconName } from '@/components/Icon';

/**
 * Where each part of the old website lives in the app. The Menu lists the old sidebar in its order;
 * parts not built in the app yet open a "coming soon" page (`soon`), with the website address to use meanwhile.
 */
export type Page = {
  key: string; label: string; icon: IconName; to: string; web: string; soon?: boolean; blurb?: string;
  /** the admin sidebar's group heading, and which of /api/admin/badges' numbers shows beside it */
  group?: string; badge?: 'payments' | 'live' | 'reviews' | 'messages' | 'support';
};

export const SIDEBAR: Page[] = [
  { key: 'dashboard', label: 'Dashboard', icon: 'family', to: '/', web: '/dashboard' },
  { key: 'courses', label: 'Explore Courses', icon: 'book', to: '/courses', web: '/courses' },
  { key: 'schedule', label: 'Schedule', icon: 'calendar', to: '/schedule', web: '/schedule', blurb: 'Your timetable, events, reminders and the goals your parents set.' },
  { key: 'career', label: 'Career growth', icon: 'briefcase', to: '/career', web: '/careerD', blurb: 'Your dream career, the subjects that lead there and career tools.' },
  { key: 'progress', label: 'Progress', icon: 'chart', to: '/progress', web: '/progres' },
  { key: 'resources', label: 'Resources', icon: 'book', to: '/resources', web: '/resourses', blurb: 'Videos, notes, past papers and more, prepared by Eschool.' },
  { key: 'live', label: 'Live classes', icon: 'video', to: '/live', web: '/live', blurb: 'Watch your teachers’ live classes, ask in the chat and raise your hand.' },
  { key: 'strategies', label: 'Strategies', icon: 'bulb', to: '/strategies', web: '/strategies', blurb: 'Learn how to study, then do it, with tools that use your own courses.' },
  { key: 'messages', label: 'Messages', icon: 'message', to: '/messages', web: '/messages' },
  { key: 'settings', label: 'Settings', icon: 'cog', to: '/settings', web: '/settings' },
  { key: 'support', label: 'Help & Support', icon: 'message', to: '/help', web: '/support', blurb: 'Find a quick answer, or send a message to the Eschool team.' },
];

/** The dashboard's Quick Actions that open pages not built in the app yet. */
export const OTHER: Page[] = [
  { key: 'leaderboard', label: 'Leaderboard', icon: 'trophy', to: '/leaderboard', web: '/leaderboard', blurb: 'Monthly ranks by EP, with your friends and learners who share your dream career.' },
  { key: 'achievements', label: 'Achievements', icon: 'award', to: '/achievements', web: '/achievements', blurb: 'Every badge you can earn, and the ones you have.' },
  { key: 'points', label: 'Eschool Points', icon: 'coins', to: '/points', web: '/points', blurb: 'How you earn EP, what you earned and the rewards you can get.' },
  { key: 'teachers', label: 'Teachers', icon: 'users', to: '/teachers', web: '/teachers', blurb: 'Find teachers for private lessons and see their reviews.' },
  { key: 'plans', label: 'Plans', icon: 'crown', to: '/plans', web: '/plans', blurb: 'Eschool plans and what each one includes.' },
];

/** A parent's sidebar on the old website, in its order. */
export const PARENT_SIDEBAR: Page[] = [
  { key: 'dashboard', label: 'Dashboard', icon: 'family', to: '/', web: '/parent-dashboard' },
  { key: 'children', label: 'My children', icon: 'users', to: '/children', web: '/parent-children' },
  { key: 'parent-teachers', label: 'Teachers', icon: 'briefcase', to: '/parent/teachers', web: '/parent-teacher' },
  { key: 'parent-link', label: 'Link a child', icon: 'userPlus', to: '/parent/link', web: '/parent-link' },
  { key: 'parent-progress', label: 'Learner progress', icon: 'chart', to: '/parent/progress', web: '/parent-progress' },
  { key: 'parent-controls', label: 'Manage learner', icon: 'sliders', to: '/parent/controls', web: '/parent-controls' },
  { key: 'messages', label: 'Messages', icon: 'message', to: '/messages', web: '/parent-message' },
  { key: 'goals', label: 'Goals & rewards', icon: 'trophy', to: '/goals', web: '/parent-goals' },
  { key: 'parent-settings', label: 'Settings', icon: 'cog', to: '/parent/settings', web: '/parent-settings' },
  { key: 'parent-support', label: 'Help & Support', icon: 'message', to: '/parent/support', web: '/parent-support' },
];

/** A teacher's sidebar on the old website, in its order. */
export const TEACHER_SIDEBAR: Page[] = [
  { key: 'dashboard', label: 'Dashboard', icon: 'family', to: '/', web: '/teacher-dashboard' },
  { key: 'teacher-rankings', label: 'Rankings', icon: 'trophy', to: '/teacher/rankings', web: '/teacher-rankings',
    blurb: 'Where you rank among Eschool teachers, your Legends and how to climb.' },
  { key: 'teacher-profile', label: 'Profile', icon: 'user', to: '/teacher/profile', web: '/teacher-profile',
    blurb: 'Your public teacher profile: badges, rankings and reviews, as families see them.' },
  { key: 'teacher-requests', label: 'Lesson requests', icon: 'mail', to: '/requests', web: '/teacher-parent' },
  { key: 'teacher-schedule', label: 'Schedule', icon: 'calendar', to: '/schedule', web: '/teacher-schedule',
    blurb: 'Your classes, lessons and events, shared with your learners.' },
  { key: 'teacher-live', label: 'Create Live', icon: 'video', to: '/teacher/live', web: '/teacher-live',
    blurb: 'Plan a live class and teach it from the studio, with chat and raised hands.' },
  { key: 'messages', label: 'Messages', icon: 'message', to: '/messages', web: '/teacher-messages' },
  { key: 'teacher-progress', label: 'Progress', icon: 'chart', to: '/teacher/progress', web: '/teacher-progress',
    blurb: 'How your learners are doing, and your own teaching over time.' },
  { key: 'teacher-settings', label: 'Settings', icon: 'cog', to: '/teacher/settings', web: '/teacher-settings',
    blurb: 'Your account, teaching profile, fee, earnings and payouts.' },
  { key: 'teacher-support', label: 'Help & Support', icon: 'message', to: '/help', web: '/teacher-support',
    blurb: 'Find a quick answer, or send a message to the Eschool team.' },
];

/** The admin sidebar on the old website (ADMIN_NAV), in its groups and order. */
export const ADMIN_SIDEBAR: Page[] = [
  { key: 'admin-dashboard', label: 'Overview', icon: 'grid', to: '/', web: '/admin-dashboard', group: 'Overview' },
  { key: 'admin-users', label: 'Users', icon: 'users', to: '/people', web: '/admin-users', group: 'People' },
  { key: 'admin-payments', label: 'Payments', icon: 'coins', to: '/admin/payments', web: '/admin-payments', group: 'Money', badge: 'payments' },
  { key: 'admin-resources', label: 'Resources', icon: 'book', to: '/admin/resources', web: '/admin_resources', group: 'Content' },
  { key: 'admin-live', label: 'Live classes', icon: 'video', to: '/admin/live', web: '/admin-live', group: 'Content', badge: 'live' },
  { key: 'admin-planner', label: 'Learning planner', icon: 'calendar', to: '/admin/planner', web: '/admin-planner', group: 'Content' },
  { key: 'admin-reviews', label: 'Reviews & community', icon: 'star', to: '/admin/reviews', web: '/admin-reviews', group: 'Content', badge: 'reviews' },
  { key: 'messages', label: 'Messages', icon: 'mail', to: '/messages', web: '/admin_messages', group: 'Help desk', badge: 'messages' },
  { key: 'admin-support', label: 'Support', icon: 'headphones', to: '/admin/support', web: '/admin_support', group: 'Help desk', badge: 'support' },
  { key: 'admin-announcements', label: 'Announcements', icon: 'megaphone', to: '/admin/announcements', web: '/admin-announcements', group: 'Help desk' },
  { key: 'admin-activity', label: 'Activity log', icon: 'clock', to: '/admin/activity', web: '/admin-activity', group: 'Account' },
  { key: 'admin-settings', label: 'Settings', icon: 'cog', to: '/admin/settings', web: '/admin-settings', group: 'Account' },
];

/** The sidebar for an account's role (the Menu lists it). */
export const sidebarFor = (role?: string | null) =>
  role === 'parent' ? PARENT_SIDEBAR : role === 'teacher' ? TEACHER_SIDEBAR : role === 'admin' ? ADMIN_SIDEBAR : SIDEBAR;

export const pageByKey = (key: string) => [...SIDEBAR, ...OTHER, ...PARENT_SIDEBAR, ...TEACHER_SIDEBAR, ...ADMIN_SIDEBAR].find((p) => p.key === key);

/** The learner page an app screen is (its website address and name), e.g. "/courses" or "/" for the Dashboard. */
export const pageByPath = (path: string) => [...SIDEBAR, ...OTHER].find((p) => p.to === path);
