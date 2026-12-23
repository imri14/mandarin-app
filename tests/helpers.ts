import { emptyState } from '../src/lib/store';
import type { State } from '../src/lib/types';
import { addWords, lessonNamed } from '../src/lib/words';
import { parseVocab } from '../src/lib/parseVocab';

export const NOW = new Date(2026, 11, 23, 9);
export const TODAY = '2026-12-23';

export function stateWith(lines: string, lesson = 'Lesson 1', state: State = emptyState(), now = NOW): State {
  addWords(state, lessonNamed(state, lesson, now).id, parseVocab(lines).words, now);
  return state;
}

/** Repeatable random numbers. */
export function seeded(seed = 1): () => number {
  let x = seed;
  return () => {
    x = (x * 16807) % 2147483647;
    return x / 2147483647;
  };
}
