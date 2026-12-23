import { describe, expect, it } from 'vitest';
import { starterLessons } from '../src/lib/content';
import { updateProgress } from '../src/lib/scheduler';
import { emptyState, replaceState, state as stored } from '../src/lib/store';
import type { State, Word } from '../src/lib/types';
import { lessonNamed, newestLesson, seedStarterWords, wordKey } from '../src/lib/words';
import { NOW, stateWith, TODAY } from './helpers';

const { lesson: NAME, words: ADDED } = starterLessons.at(-1)!;
const NUMBER = NAME.split(':')[0]!;
const added = new Set(ADDED.map(wordKey));
const isAdded = (w: Word) => added.has(wordKey(w));
const lines = (from: number, to?: number) => ADDED.slice(from, to).map((w) => `${w.hanzi} ${w.pinyin},${w.english}`).join('\n');
const inLesson = (state: State, name: string) => {
  const id = state.lessons.find((l) => l.name === name)?.id;
  return state.words.filter((w) => id && w.lessonIds.includes(id)).map((w) => w.hanzi);
};

const all = (): State => {
  const state = emptyState();
  seedStarterWords(state, NOW);
  return state;
};

const practise = (state: State, words: Word[]) =>
  words.forEach((w) => (state.progress[w.id] = updateProgress(undefined, 'correct', { meaning: true }, null, TODAY)));

/** A phone as it was before the newest starter lesson came out, with some progress. */
function before(): State {
  const state = all();
  state.words = state.words.filter((w) => !isAdded(w));
  state.lessons = state.lessons.filter((l) => l.name !== NAME);
  state.seeded = state.seeded.filter((key) => !added.has(key));
  practise(state, state.words.filter((_, i) => i % 3 === 0));
  return state;
}
const LATER = new Date(NOW.getTime() + 60_000);

describe('a starter lesson that is added later', () => {
  it('reaches a phone that has the app, and changes nothing else', () => {
    const state = before();
    const old = structuredClone(state);
    seedStarterWords(state, LATER);
    expect(state.words.slice(0, old.words.length)).toEqual(old.words);
    expect(state.lessons.slice(0, old.lessons.length)).toEqual(old.lessons);
    expect(state.progress).toEqual(old.progress);
    expect(inLesson(state, NAME)).toEqual(ADDED.map((w) => w.hanzi));
    expect(newestLesson(state)?.name).toBe(NAME);
    const once = structuredClone(state);
    seedStarterWords(state, LATER);
    expect(state).toEqual(once);
  });

  it.each([NUMBER, NUMBER.toLowerCase(), ` ${NUMBER.replace(' ', '')} `, NAME, NAME.replace("'", '’')])('joins a lesson pasted in as "%s"', (name) => {
    const state = stateWith(lines(0, 9), name, before());
    practise(state, state.words.filter(isAdded).slice(0, 4));
    const old = structuredClone(state);
    seedStarterWords(state, LATER);
    expect(state.lessons).toEqual(old.lessons);
    expect(state.progress).toEqual(old.progress);
    expect(inLesson(state, name.trim())).toEqual(ADDED.map((w) => w.hanzi));
    expect(state.words).toHaveLength(all().words.length);
  });

  it.each([5, 9, ADDED.length])('lists no word twice when %d words are in a lesson with another name', (count) => {
    const state = stateWith(lines(0, count), 'Wednesday', before());
    practise(state, state.words.filter(isAdded));
    const old = structuredClone(state);
    seedStarterWords(state, LATER);
    expect(state.progress).toEqual(old.progress);
    expect(inLesson(state, 'Wednesday')).toEqual(ADDED.slice(0, count).map((w) => w.hanzi));
    expect(inLesson(state, NAME)).toEqual(ADDED.slice(count).map((w) => w.hanzi));
    expect(state.lessons.some((l) => l.name === NAME)).toBe(count < ADDED.length);
    expect(state.words.filter(isAdded).every((w) => w.lessonIds.length === 1)).toBe(true);
    expect(new Set(state.words.map(wordKey)).size).toBe(state.words.length);
  });

  it('comes with an older backup too', () => {
    const backup = before();
    replaceState(structuredClone(backup));
    expect(inLesson(stored, NAME)).toHaveLength(ADDED.length);
    expect(stored.progress).toEqual(backup.progress);
  });
});

describe('lesson names', () => {
  const nameFor = (typed: string, ...have: string[]) => {
    const state = emptyState();
    have.forEach((name) => state.lessons.push({ id: name, name, createdAt: NOW.toISOString() }));
    return lessonNamed(state, typed, NOW).name;
  };
  it('takes a number without its topic as the same lesson', () => {
    expect(nameFor('Lesson 5', "Lesson 5: I'm off today")).toBe("Lesson 5: I'm off today");
    expect(nameFor("Lesson 5: I'm off today", 'lesson 5')).toBe('lesson 5');
    expect(nameFor('Lesson 4, part 2', 'Lesson 4, part 1: times', 'Lesson 4, part 2: family')).toBe('Lesson 4, part 2: family');
  });
  it('keeps other lessons apart', () => {
    expect(nameFor('Lesson 5', "Lesson 50: at the bank", 'Lesson 4, part 1: times')).toBe('Lesson 5');
    expect(nameFor('Lesson 4', 'Lesson 4, part 1: times')).toBe('Lesson 4');
    expect(nameFor('Lesson 5: food', "Lesson 5: I'm off today")).toBe('Lesson 5: food');
    expect(nameFor('Food', 'Food: fruit')).toBe('Food');
  });
  it('prefers the same name', () => {
    expect(nameFor('Lesson 5', "Lesson 5: I'm off today", 'Lesson 5')).toBe('Lesson 5');
  });
});
