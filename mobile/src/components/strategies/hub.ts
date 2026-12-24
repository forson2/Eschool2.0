import type { EschoolApi } from '@eschool/shared';
import type { ReactNode } from 'react';

import type { Me } from '@/lib/strategies';

export type Tab = 'me' | 'all' | 'tools' | 'opinions';

/** What the hub's tabs share: the plan, the window for quizzes and results, and the strategy actions. */
export type Hub = {
  api: EschoolApi;
  email: string;
  userId?: number;
  me: Me | null;
  refresh: () => Promise<void>;
  note: (text: string, bad?: boolean) => void;
  openTool: (title: string, sub: string, body: ReactNode) => void;
  closeTool: () => void;
  moduleName: (course: string, idx: number) => string;
  setTab: (t: Tab) => void;
  explainTopic: string;
  setExplainTopic: (t: string) => void;
  doAction: (sid: number, course?: string | null) => Promise<void>;
  startReview: (course: string, idx: number) => Promise<void>;
  practice: (courses: string[] | null, onlyModule?: number) => Promise<void>;
  startFlashcards: () => Promise<void>;
  cards: { front: string; back: string }[] | null;
  loadNotes: () => Promise<{ front: string; back: string }[]>;
  likes: { counts: Record<string, number>; liked: number[] };
  toggleLike: (sid: number) => Promise<void>;
};
