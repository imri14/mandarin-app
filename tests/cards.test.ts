import { describe, expect, it } from 'vitest';
import { cardsNow, met, ON_TOP, SET } from '../src/lib/cards';
import { isFresh, newWords } from '../src/lib/scheduler';
import type { State } from '../src/lib/types';
import { levelOf } from '../src/lib/wordCheck';
import { seeded, stateWith, TODAY } from './helpers';

const words = (n: number): State => stateWith(Array.from({ length: n }, (_, i) => `${String.fromCodePoint(0x4e00 + i)} ma1,word ${i}`).join('\n'));
/** Goes through sets of cards until there is nothing new. */
function learnAll(state: State): number {
  let n = 0;
  for (let set = cardsNow(state, TODAY); set.fresh; set = cardsNow(state, TODAY)) {
    for (const w of set.words) met(state, w, TODAY);
    n += set.words.length;
  }
  return n;
}

describe('flashcards', () => {
  it('take the next new words of the day', () => {
    const state = words(40);
    expect(cardsNow(state, TODAY)).toEqual({ words: newWords(state, TODAY).slice(0, SET), fresh: true });
  });

  it('count a word as met but not as known, and as a new word of the day', () => {
    const state = words(40);
    const room = newWords(state, TODAY).length;
    const [word] = cardsNow(state, TODAY).words;
    met(state, word!, TODAY);
    const progress = state.progress[word!.id];
    expect(isFresh(progress)).toBe(false);
    expect(levelOf(progress)).toBe('study');
    expect(progress!.dueDate).toBe(TODAY);
    expect(newWords(state, TODAY)).toHaveLength(room - 1);
    expect(newWords(state, TODAY)).not.toContain(word);
  });

  it('go a little past the limit of the day, and then over the same words again', () => {
    const state = words(80);
    const room = newWords(state, TODAY).length;
    expect(learnAll(state)).toBe(room + ON_TOP);
    const before = structuredClone(state);
    const again = cardsNow(state, TODAY, seeded());
    expect(again.words).toHaveLength(SET);
    for (const w of again.words) met(state, w, TODAY);
    expect(state).toEqual(before);
  });

  it('have nothing to show without words', () => {
    expect(cardsNow(words(0), TODAY)).toEqual({ words: [], fresh: false });
  });
});
