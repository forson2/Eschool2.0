import { createContext, use, useMemo, useState, type ReactNode } from 'react';

/**
 * Where the opening animation is: "splash" (blue screen with the logo), "leaving" (folding into the hero
 * or fading out), "done". Screens start their own entrance once it's leaving, so the two flow together.
 */
export type IntroPhase = 'splash' | 'leaving' | 'done';

const IntroContext = createContext<{ phase: IntroPhase; setPhase: (p: IntroPhase) => void }>({
  phase: 'done',
  setPhase: () => {},
});

export function IntroProvider({ children }: { children: ReactNode }) {
  const [phase, setPhase] = useState<IntroPhase>('splash');
  const value = useMemo(() => ({ phase, setPhase }), [phase]);
  return <IntroContext value={value}>{children}</IntroContext>;
}

export function useIntro() {
  return use(IntroContext);
}
