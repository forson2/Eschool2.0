import type { IconName } from '@/components/Icon';

/**
 * Where each part of the old website lives in the app. The Menu lists the old sidebar in its order;
 * parts not built in the app yet open a "coming soon" page (`soon`), with the website address to use meanwhile.
 */
export type Page = { key: string; label: string; icon: IconName; to: string; web: string; soon?: boolean; blurb?: string };

export const SIDEBAR: Page[] = [
  { key: 'dashboard', label: 'Dashboard', icon: 'family', to: '/', web: '/dashboard' },
  { key: 'courses', label: 'Explore Courses', icon: 'book', to: '/courses', web: '/courses' },
  { key: 'schedule', label: 'Schedule', icon: 'calendar', to: '/soon/schedule', web: '/schedule', soon: true, blurb: 'Your timetable, events, reminders and the goals your parents set.' },
  { key: 'career', label: 'Career growth', icon: 'briefcase', to: '/soon/career', web: '/careerD', soon: true, blurb: 'Your dream career, the subjects that lead there and career tools.' },
  { key: 'progress', label: 'Progress', icon: 'chart', to: '/progress', web: '/progres' },
  { key: 'resources', label: 'Resources', icon: 'layers', to: '/soon/resources', web: '/resourses', soon: true, blurb: 'Notes, past papers and files to learn from, shared by teachers and learners.' },
  { key: 'live', label: 'Live classes', icon: 'video', to: '/soon/live', web: '/live', soon: true, blurb: 'Join lessons live with your teacher and class.' },
  { key: 'strategies', label: 'Strategies', icon: 'bulb', to: '/soon/strategies', web: '/strategies', soon: true, blurb: 'Study tips and ways to learn better.' },
  { key: 'messages', label: 'Messages', icon: 'message', to: '/messages', web: '/messages' },
  { key: 'settings', label: 'Settings', icon: 'cog', to: '/settings', web: '/settings' },
  { key: 'support', label: 'Help & Support', icon: 'alert', to: '/soon/support', web: '/support', soon: true, blurb: 'Questions, problems and tickets to the Eschool team.' },
];

/** The dashboard's Quick Actions that open pages not built in the app yet. */
export const OTHER: Page[] = [
  { key: 'leaderboard', label: 'Leaderboard', icon: 'trophy', to: '/soon/leaderboard', web: '/leaderboard', soon: true, blurb: 'Monthly ranks by EP, with your friends and learners who share your dream career.' },
  { key: 'achievements', label: 'Achievements', icon: 'award', to: '/soon/achievements', web: '/achievements', soon: true, blurb: 'Every badge you can earn, and the ones you have.' },
  { key: 'points', label: 'Eschool Points', icon: 'coins', to: '/soon/points', web: '/points', soon: true, blurb: 'How you earn EP, what you earned and the rewards you can get.' },
  { key: 'teachers', label: 'Teachers', icon: 'users', to: '/soon/teachers', web: '/teachers', soon: true, blurb: 'Find teachers for private lessons and see their reviews.' },
  { key: 'plans', label: 'Plans', icon: 'crown', to: '/soon/plans', web: '/plans', soon: true, blurb: 'Eschool plans and what each one includes.' },
];

export const pageByKey = (key: string) => [...SIDEBAR, ...OTHER].find((p) => p.key === key);
