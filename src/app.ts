import { hush } from './lib/speech';
import type { Colour } from './look';
import type { Pick } from './lib/scheduler';
import type { Part } from './lib/types';
import type { Rest } from './rounds';

/** What the quiz screen should run next. Set just before going to #quiz. */
export interface Session {
  picks: Pick[];
  /** The step of the day that this finishes. Extra practice counts too, but for no step. */
  part: Part;
  colour: Colour;
  /** The round goes on here if it was stopped earlier today. */
  rest?: Rest | undefined;
}
export const app: {
  session: Session | null;
  /** The step that was just finished, for the screen that says what comes next. */
  finished: { part: Part; line?: string } | null;
  /** What was begun on top of the day, once everything was done. */
  more: Part | null;
  /** Homework that was opened again, by its id. */
  homework: string | null;
  /** The last screen that was not an exercise, to go back to after one. */
  last: string;
  /** Whether today already counted when that screen was open, to celebrate the moment it starts to. */
  counted: boolean;
} = { session: null, finished: null, more: null, homework: null, last: 'today', counted: false };

export function go(screen: string): void {
  if (location.hash === `#${screen}`) dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = screen;
}
export function leave(): void {
  hush();
  go(app.last);
}

export function startSession(picks: Pick[], part: Part = 'extra', colour: Colour = 'blue', rest?: Rest): void {
  if (!picks.length && !rest) return;
  app.session = { picks, part, colour, rest };
  go('quiz');
}
