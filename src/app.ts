import type { Pick } from './lib/scheduler';

/** What the quiz screen should run next. Set just before going to #quiz. */
export interface Session {
  title: string;
  picks: Pick[];
}
export const app: { session: Session | null } = { session: null };

export function go(screen: string): void {
  if (location.hash === `#${screen}`) dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = screen;
}

export function startSession(title: string, picks: Pick[]): void {
  if (!picks.length) return;
  app.session = { title, picks };
  go('quiz');
}
