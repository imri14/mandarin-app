import { describe, expect, it } from 'vitest';
import { cardsNow, met, ON_TOP, SET, studied, studyNow, unsureNow, withoutCard } from '../src/lib/cards';
import { addDays } from '../src/lib/dates';
import { isFresh, newWords, updateProgress } from '../src/lib/scheduler';
import type { Progress, State } from '../src/lib/types';
import { levelOf } from '../src/lib/wordCheck';
import { unsureWords } from '../src/lib/weak';
import { stateWith, TODAY } from './helpers';

const words = (n: number): State => stateWith(Array.from({ length: n }, (_, i) => `${String.fromCodePoint(0x4e00 + i)} ma1,word ${i}`).join('\n'));
/** Goes through sets of cards until there is nothing new. */
function learnAll(state: State): number {
  let n = 0;
  for (let set = cardsNow(state, TODAY); set.length; set = cardsNow(state, TODAY)) {
    for (const w of set) met(state, w, TODAY);
    n += set.length;
  }
  return n;
}

describe('flashcards', () => {
  it('take the next new words of the day', () => {
    const state = words(40);
    expect(cardsNow(state, TODAY)).toEqual(newWords(state, TODAY).slice(0, SET));
  });

  it('count a word as met but not as known, and as a new word of the day', () => {
    const state = words(40);
    const room = newWords(state, TODAY).length;
    const [word] = cardsNow(state, TODAY);
    met(state, word!, TODAY);
    const progress = state.progress[word!.id];
    expect(isFresh(progress)).toBe(false);
    expect(levelOf(progress)).toBe('study');
    expect(progress!.dueDate).toBe(TODAY);
    expect(newWords(state, TODAY)).toHaveLength(room - 1);
    expect(newWords(state, TODAY)).not.toContain(word);
  });

  it('go a little past the limit of the day', () => {
    const state = words(80);
    const room = newWords(state, TODAY).length;
    expect(learnAll(state)).toBe(room + ON_TOP);
  });

  it('have nothing to show without words', () => {
    expect(cardsNow(words(0), TODAY)).toEqual([]);
    expect(studyNow(words(3), TODAY)).toEqual([]);
  });
});

describe('words that are not known for sure', () => {
  const before = addDays(TODAY, -3);
  const later = addDays(TODAY, 5);
  const progress = (box: number, more: Partial<Progress> = {}): Progress => ({ box, dueDate: later, lastSeen: before, run: 1, skills: { meaning: { right: 1, wrong: 0 } }, recentMistakes: [], ...more });
  /** 0 never met, 1 sure, 2 only known by its characters, 3 still being learned, 4 wrong lately, 5 kept for later, 6 never right. */
  const mixed = (): State => {
    const state = words(7);
    const missed = updateProgress(progress(3), 'wrong', { meaning: false }, { date: before, mode: 'meaning', skill: 'meaning', typed: '' }, before);
    const never = updateProgress(undefined, 'wrong', { meaning: false }, { date: before, mode: 'meaning', skill: 'meaning', typed: '' }, before);
    [undefined, progress(4, { recalled: true }), progress(4), progress(1), missed, progress(1), never].forEach((p, i) => {
      if (p) state.progress[state.words[i]!.id] = p;
    });
    state.words[5]!.later = true;
    return state;
  };

  it('are those that were met, by what is missing', () => {
    const state = mixed();
    const [, , almost, learning, missed] = state.words;
    expect(unsureNow(state, TODAY)).toEqual({ missed: [missed], learning: [learning], almost: [almost] });
    expect(studyNow(state, TODAY)).toEqual([missed, learning, almost]);
  });

  it('do not count as known by a card, and one that did not come is asked today', () => {
    const state = mixed();
    const [, , almost, learning] = state.words;
    const old = structuredClone(state.progress);
    studied(state, learning!, true, TODAY);
    studied(state, almost!, false, TODAY);
    expect(state.progress[learning!.id]).toEqual({ ...old[learning!.id], card: TODAY });
    expect(state.progress[almost!.id]).toEqual({ ...old[almost!.id], card: TODAY, dueDate: TODAY });
    expect(unsureWords(state)).toHaveLength(3);
  });

  it('all have their turn before one comes again', () => {
    const state = words(12);
    for (const w of state.words) state.progress[w.id] = progress(1);
    const seen: string[] = [];
    while (withoutCard(state, TODAY).length) {
      for (const w of studyNow(state, TODAY).filter((w) => state.progress[w.id]!.card !== TODAY)) {
        studied(state, w, true, TODAY);
        seen.push(w.id);
      }
    }
    expect(seen).toHaveLength(12);
    expect(new Set(seen).size).toBe(12);
    expect(studyNow(state, TODAY)).toHaveLength(SET);
    // The next day, one that did not come goes first.
    const last = state.words.find((w) => w.id === seen[7])!;
    studied(state, last, false, TODAY);
    expect(studyNow(state, addDays(TODAY, 1))[0]).toBe(last);
  });

  it('leave the list once they are written from memory', () => {
    const state = mixed();
    state.progress[state.words[2]!.id]!.recalled = true;
    expect(unsureWords(state)).not.toContain(state.words[2]);
  });
});
