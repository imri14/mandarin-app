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
  /** A dialogue that was chosen from a list, by its place in dialogues.json. */
  dialogue: number | null;
  /** A conversation that was chosen from a list, by its id. */
  conversation: string | null;
  /** Homework that was chosen from a list, by its id. */
  homework: string | null;
  /** The last screen with tabs, to go back to after an exercise. */
  last: string;
  /** Whether today already counted when that screen was open, to celebrate the moment it starts to. */
  counted: boolean;
} = { session: null, finished: null, dialogue: null, conversation: null, homework: null, last: 'today', counted: false };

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
