import { afterEach, describe, expect, it, vi } from 'vitest';
import { stepsFor } from '../src/lib/goals';
import { choosePaper, chooseScreen, fromMemory, onScreen, PAGE, paperTakes, saveWritten, wordsToWrite } from '../src/lib/paper';
import { finishPart, newPlan, PART_MINUTES } from '../src/lib/plan';
import { parseState } from '../src/lib/store';
import type { Progress, State } from '../src/lib/types';
import { stateWith } from './helpers';

const MONDAY = '2026-12-28';
const KNOWN: Progress = { box: 4, dueDate: '2027-02-01', lastSeen: '2026-12-20', skills: { meaning: { right: 3, wrong: 0 } }, recentMistakes: [], run: 3, recalled: true };
const LINES = '我 wǒ,I\n你 nǐ,you\n书 shū,book\n茶 chá,tea\n今天 jīntiān,today\n明天 míngtiān,tomorrow\n学生 xuésheng,student\n老师 lǎoshī,teacher\n你好吗？ nǐ hǎo ma,how are you';
function learner(): State {
  const state = stateWith(LINES);
  state.plan = newPlan('2026-12-25');
  for (const w of state.words) state.progress[w.id] = structuredClone(KNOWN);
  return state;
}
const word = (state: State, hanzi: string) => state.words.find((w) => w.hanzi === hanzi)!;
const page = (state: State, day = MONDAY) => wordsToWrite(state, day).map((w) => w.hanzi);

describe('the words to write by hand', () => {
  it('starts with short words that are known, and leaves out sentences', () => {
    expect(page(learner())).toEqual(['我', '你', '书', '茶', '今天', '明天']);
  });
  it('never asks for a word that was not taught, or that is kept for later', () => {
    const state = learner();
    delete state.progress[word(state, '我').id];
    word(state, '你').later = true;
    expect(page(state)).toEqual(['书', '茶', '今天', '明天', '学生', '老师']);
  });
  it('brings back what could not be read, and later what could', () => {
    const state = learner();
    saveWritten(state, word(state, '书'), MONDAY, false);
    saveWritten(state, word(state, '我'), MONDAY, true);
    expect(page(state, '2026-12-29')).toEqual(['书', '你', '茶', '今天', '明天', '学生']);
    expect(fromMemory(state, word(state, '书'))).toBe(false);
    expect(page(state, '2026-12-30').slice(0, 2)).toEqual(['书', '我']);
    expect(fromMemory(state, word(state, '我'))).toBe(true);
  });
  it('always has something new, as long as there is any', () => {
    const state = learner();
    for (const hanzi of ['我', '你', '书', '茶', '今天', '明天']) saveWritten(state, word(state, hanzi), MONDAY, false);
    expect(page(state, '2026-12-29')).toEqual(['我', '你', '书', '茶', '学生', '老师']);
  });
  it('waits longer each time, but not after a look', () => {
    const state = learner();
    const mine = word(state, '我');
    saveWritten(state, mine, MONDAY, true);
    saveWritten(state, mine, '2026-12-30', true, true);
    expect(state.plan!.written![mine.id]!.run).toBe(1);
    saveWritten(state, mine, '2027-01-01', true);
    expect(state.plan!.written![mine.id]!.run).toBe(2);
    expect(page(state, '2027-01-05')).not.toContain('我');
    expect(page(state, '2027-01-06')).toContain('我');
  });
  it('has no two words with the same characters', () => {
    const state = stateWith('长 cháng,long\n长 zhǎng,to grow', 'Lesson 2', learner());
    for (const w of state.words) state.progress[w.id] = structuredClone(KNOWN);
    const all = page(state);
    expect(all.filter((hanzi) => hanzi === '长')).toHaveLength(1);
    expect(new Set(all).size).toBe(PAGE);
  });
  it('leaves out what looks like a line of the paper', () => {
    const state = stateWith('一 yī,one\n二 èr,two\n三 sān,three', 'Lesson 2', learner());
    for (const w of state.words) state.progress[w.id] = structuredClone(KNOWN);
    expect(page(state)).toEqual(['我', '你', '书', '茶', '三', '今天']);
  });
  it('is kept in a backup', () => {
    const state = learner();
    saveWritten(state, word(state, '我'), MONDAY, true);
    expect(parseState(JSON.stringify(state)).plan!.written).toEqual(state.plan!.written);
  });
});

describe('the step', () => {
  const parts = (state: State, day: string) => stepsFor(state, day, true, true).map((s) => s.part);
  it('takes turns with numbers and sentences, so that no day gets longer', () => {
    // A week without homework.
    const later = () => {
      const state = learner();
      state.plan!.unit = 1;
      return state;
    };
    for (const day of ['2026-12-25', '2026-12-26', '2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08', '2027-01-09']) {
      const taken = paperTakes(day)!;
      expect(parts(later(), day)).toContain('paper');
      expect(parts(later(), day)).not.toContain(taken);
      expect(PART_MINUTES.paper).toBe(PART_MINUTES[taken]);
    }
  });
  it('is there next to homework too', () => {
    expect(parts(learner(), MONDAY)).toEqual(expect.arrayContaining(['homework', 'paper']));
  });
  it('is not there on Sunday, or with too few words', () => {
    expect(parts(learner(), '2027-01-03')).not.toContain('paper');
    const beginner = learner();
    beginner.progress = {};
    expect(parts(beginner, MONDAY)).not.toContain('paper');
  });
  it('stays once it is done, also when the words are used up', () => {
    const state = learner();
    finishPart(state, 'paper', MONDAY);
    state.progress = {};
    expect(stepsFor(state, MONDAY, true, true).find((s) => s.part === 'paper')).toMatchObject({ have: 1, need: 1 });
  });
});

describe('paper or the screen', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('stays as it was chosen for the page, and only for the day for homework', () => {
    vi.stubGlobal('document', {});
    vi.stubGlobal('location', { protocol: 'https:' });
    const state = learner();
    const both = (day: string) => [onScreen(state, day, 'paper'), onScreen(state, day, 'homework')];
    expect(both(MONDAY)).toEqual([false, false]);
    chooseScreen(state, MONDAY, 'homework');
    expect(both(MONDAY)).toEqual([true, true]);
    expect(both('2026-12-29')).toEqual([false, false]);
    chooseScreen(state, MONDAY, 'paper');
    expect(both('2026-12-29')).toEqual([true, false]);
    expect(parseState(JSON.stringify(state)).finger).toBe(true);
    choosePaper(state, MONDAY);
    expect(both(MONDAY)).toEqual([false, false]);
  });
  it('is the screen where no photo can be taken', () => {
    vi.stubGlobal('document', {});
    vi.stubGlobal('location', { protocol: 'mandarin:' });
    expect(onScreen(learner(), MONDAY, 'paper')).toBe(true);
    vi.stubGlobal('phone', { camera: true });
    expect(onScreen(learner(), MONDAY, 'paper')).toBe(false);
  });
});
