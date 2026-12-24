import type { IconName } from '@/components/Icon';

/**
 * Where each part of the old website lives in the app. The Menu lists the old sidebar in its order;
 * parts not built in the app yet open a "coming soon" page (`soon`), with the website address to use meanwhile.
 */
export type Page = { key: string; label: string; icon: IconName; to: string; web: string; soon?: boolean; blurb?: string };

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
  { key: 'parent-teachers', label: 'Teachers', icon: 'briefcase', to: '/soon/parent-teachers', web: '/parent-teacher', soon: true, blurb: 'Find teachers for your children and book private lessons.' },
  { key: 'parent-link', label: 'Link a child', icon: 'userPlus', to: '/parent/link', web: '/parent-link' },
  { key: 'parent-progress', label: 'Learner progress', icon: 'chart', to: '/parent/progress', web: '/parent-progress' },
  { key: 'parent-controls', label: 'Manage learner', icon: 'sliders', to: '/soon/parent-controls', web: '/parent-controls', soon: true, blurb: 'Screen time, quiet hours, who your child can talk to, and pausing Eschool.' },
  { key: 'messages', label: 'Messages', icon: 'message', to: '/messages', web: '/parent-message' },
  { key: 'goals', label: 'Goals & rewards', icon: 'trophy', to: '/goals', web: '/parent-goals' },
  { key: 'parent-settings', label: 'Settings', icon: 'cog', to: '/soon/parent-settings', web: '/parent-settings', soon: true, blurb: 'Your profile, notifications, security and account.' },
  { key: 'parent-support', label: 'Help & Support', icon: 'message', to: '/soon/parent-support', web: '/parent-support', soon: true, blurb: 'Find a quick answer, or send a message to the Eschool team.' },
];

/** The sidebar for an account's role (the Menu lists it). */
export const sidebarFor = (role?: string | null) => (role === 'parent' ? PARENT_SIDEBAR : SIDEBAR);

export const pageByKey = (key: string) => [...SIDEBAR, ...OTHER, ...PARENT_SIDEBAR].find((p) => p.key === key);
