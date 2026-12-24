import type { Pick } from './lib/scheduler';
import type { Part } from './lib/types';

/** What the quiz screen should run next. Set just before going to #quiz. */
export interface Session {
  title: string;
  picks: Pick[];
  /** The part of the day that this finishes. Extra practice counts too, but for no goal. */
  part: Part;
}
export const app: {
  session: Session | null;
  /** The part that was just finished, for the screen that says what comes next. */
  finished: { part: Part; line?: string } | null;
  /** A dialogue that was chosen from a list, by its place in dialogues.json. */
  dialogue: number | null;
} = { session: null, finished: null, dialogue: null };

export function go(screen: string): void {
  if (location.hash === `#${screen}`) dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = screen;
}

export function startSession(title: string, picks: Pick[], part: Part = 'extra'): void {
  if (!picks.length) return;
  app.session = { title, picks, part };
  go('quiz');
}
