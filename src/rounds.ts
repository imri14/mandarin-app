import { homeworkToday } from './lib/homework';
import type { Pick } from './lib/scheduler';
import { state } from './lib/store';
import type { Part } from './lib/types';
import type { Result } from './screens/summary';

/** What is left of a round that was stopped in the middle. */
export interface Rest {
  queue: { pick: Pick; retry: number }[];
  total: number;
  finished: number;
  results: Result[];
  /** Ids of the words that were new. */
  taught: string[];
}

/** Kept for one day, next to the saved progress and not in it. Only homework goes on where it was on another day. */
const KEY = 'mandarin-app-rounds';
type Rounds = Record<string, Rest>;
/** Homework has its id with it, because other homework may have taken its place. */
const nameOf = (part: Part, today: string): string => (part === 'homework' ? `homework ${homeworkToday(state, today)?.id}` : part);

function read(today: string): Rounds {
  try {
    const { day, rounds = {} } = JSON.parse(localStorage.getItem(KEY) ?? '{}') as { day?: string; rounds?: Rounds };
    if (day === today) return rounds;
    const homework = nameOf('homework', today);
    return rounds[homework] ? { [homework]: rounds[homework] } : {};
  } catch {
    return {};
  }
}
function write(today: string, rounds: Rounds): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ day: today, rounds }));
  } catch {
    // Without space the round starts again next time. The answers themselves are saved elsewhere.
  }
}

export const restOf = (part: Part, today: string): Rest | undefined => read(today)[nameOf(part, today)];
export const keepRest = (part: Part, today: string, rest: Rest): void => write(today, { ...read(today), [nameOf(part, today)]: rest });
export function dropRest(part: Part, today: string): void {
  const { [nameOf(part, today)]: _, ...others } = read(today);
  write(today, others);
}
