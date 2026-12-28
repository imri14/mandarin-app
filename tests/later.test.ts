import { describe, expect, it } from 'vitest';
import { addDays } from '../src/lib/dates';
import { wordsToUse } from '../src/lib/goals';
import { addUnitWords, moveOn, newPlan, UNITS, unitWords, wordsToCheck } from '../src/lib/plan';
import { buildKnownSession, buildModeSession, buildSession, dueCount, isFresh, newWords, weakWords } from '../src/lib/scheduler';
import { emptyState, parseState } from '../src/lib/store';
import type { State, Word } from '../src/lib/types';
import { checkedProgress, shelfOf } from '../src/lib/wordCheck';
import { activeWords, seedStarterWords, setLater, wordKey } from '../src/lib/words';
import { NOW, seeded, stateWith, TODAY } from './helpers';

const MONDAY = '2026-12-28';
const at = (day: string) => new Date(`${day}T09:00:00`);
const find = (state: State, hanzi: string) => state.words.find((w) => w.hanzi === hanzi)!;
const phone = (): State => {
  const state = emptyState();
  seedStarterWords(state, NOW);
  state.plan = newPlan(TODAY);
  return state;
};
/** A phone as it was before any word could wait. */
function before(): State {
  const state = phone();
  state.seeded = state.seeded.filter((mark) => !mark.startsWith('later '));
  for (const w of state.words) delete w.later;
  return state;
}

describe('starter words that can wait', () => {
  it('are asked nowhere', () => {
    const state = phone();
    const waiting = state.words.filter((w) => w.later);
    expect(waiting.map((w) => w.hanzi)).toContain('酸奶');
    for (const w of state.words) state.progress[w.id] = checkedProgress(w.later ? 'study' : 'known', TODAY, seeded());
    const later = addDays(TODAY, 40);
    const random = seeded(3);
    const asked = [
      ...Array.from({ length: 20 }, () => [...buildSession(state, later, true, random), ...buildModeSession(state, 'fromEnglish', later, random), ...buildKnownSession(state, later, true, random)]).flat().map((p) => p.itemId),
      ...[...weakWords(state).map((x) => x.word), ...newWords(state, later), ...wordsToUse(state, later), ...wordsToCheck(state, later)].map((w) => w.id),
    ];
    expect(waiting.filter((w) => asked.includes(w.id))).toEqual([]);
    expect(dueCount(state, later)).toBe(activeWords(state).length);
    expect(wordsToCheck(phone(), TODAY)).toHaveLength(activeWords(state).length);
  });
  it('keep their progress when they are put off, and count as learned', () => {
    const state = before();
    for (const w of state.words) state.progress[w.id] = checkedProgress('known', TODAY, seeded());
    const old = structuredClone(state);
    seedStarterWords(state, NOW);
    expect(state.progress).toEqual(old.progress);
    expect(state.words.map(({ later, ...w }) => w)).toEqual(old.words);
    expect(state.words.filter((w) => w.later)).toHaveLength(phone().words.filter((w) => w.later).length);
    const met = (s: State) => s.words.filter((w) => !isFresh(s.progress[w.id])).length;
    expect(met(state)).toBe(met(old));
    expect(shelfOf(state, find(state, '酸奶'))).toBe('known');
    delete state.progress[find(state, '酸奶').id];
    expect(shelfOf(state, find(state, '酸奶'))).toBe('later');
    expect(parseState(JSON.stringify(state))).toEqual(state);
  });
  it('stay with the learner once they are taken back, or pasted in', () => {
    const state = before();
    seedStarterWords(state, NOW);
    setLater(state, find(state, '酸奶'), false);
    stateWith('披萨 pīsà,pizza', 'My words', state);
    for (let i = 0; i < 2; i++) seedStarterWords(state, NOW);
    expect([find(state, '酸奶'), find(state, '披萨')].map((w) => !!w.later)).toEqual([false, false]);
  });
});

describe('noodles and dumplings, which the tutor gave as homework', () => {
  it('come back on a phone where they waited, with their progress and the better English', () => {
    const state = phone();
    const words = ['面条儿', '饺子'].map((hanzi) => find(state, hanzi));
    // As the version before left them.
    for (const w of words) {
      w.later = true;
      state.seeded.push(`later ${wordKey(w)}`);
    }
    state.progress[words[0]!.id] = checkedProgress('known', TODAY, seeded());
    find(state, '做').meanings = ['to do'];
    find(state, '菜').meanings = ['dish', 'course'];
    const old = structuredClone(state.progress);
    seedStarterWords(state, NOW);
    addUnitWords(state, at(MONDAY));
    expect(words.map((w) => !!w.later)).toEqual([false, false]);
    expect(state.progress).toEqual(old);
    expect(find(state, '做').meanings).toEqual(['to do', 'to make']);
    expect(find(state, '菜').meanings).toEqual(['dish', 'course', 'vegetables']);
    // The learner can still put one off.
    setLater(state, words[1]!, true);
    addUnitWords(state, at(MONDAY));
    expect(words[1]!.later).toBe(true);
  });
});

describe('words of a week that can wait', () => {
  const begin = (state: State, unit: number) => moveOn(state, unit, addDays(MONDAY, 7 * unit), at(addDays(MONDAY, 7 * unit)));
  const names = (words: Word[]) => words.map((w) => w.hanzi);
  it('come with their lesson, but not as words to learn', () => {
    const state = phone();
    begin(state, 1);
    expect(names(state.words.filter((w) => w.later))).toContain('包子');
    expect(names(unitWords(state, UNITS[1]!))).not.toContain('包子');
    expect(names(newWords(state, '2027-01-04'))).not.toContain('包子');
  });
  it('come back when their own week begins, and only once', () => {
    const state = phone();
    begin(state, 1);
    expect(find(state, '那边').later).toBe(true);
    begin(state, 5);
    expect(find(state, '那边').later).toBeUndefined();
    setLater(state, find(state, '那边'), true);
    addUnitWords(state, at(addDays(MONDAY, 36)));
    expect(find(state, '那边').later).toBe(true);
  });
  it('are put off once on a phone that already had them', () => {
    const state = phone();
    begin(state, 1);
    // An older version taught them.
    for (const w of state.words) delete w.later;
    state.seeded = state.seeded.filter((mark) => !mark.startsWith('later '));
    begin(state, 1);
    expect(find(state, '包子').later).toBe(true);
    setLater(state, find(state, '包子'), false);
    begin(state, 1);
    expect(find(state, '包子').later).toBeUndefined();
    expect(state.words).toHaveLength(new Set(state.words.map(wordKey)).size);
  });
});

describe('the order of new words', () => {
  it('begins with those that the conversation needs first', () => {
    const state = phone();
    addUnitWords(state, at(MONDAY));
    const first = unitWords(state, UNITS[0]!).map((w) => w.hanzi);
    expect(first.slice(0, 4)).toEqual(['在', '星期', '周末', '都']);
    // Said in no conversation of this week.
    expect(first.indexOf('电脑')).toBeGreaterThan(first.indexOf('请再说一遍'));
  });
});
