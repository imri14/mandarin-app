import { describe, expect, it } from 'vitest';
import { drillProgressId } from '../src/lib/drills';
import { buildFree, finishFree, freeText, freeToday, freeWords } from '../src/lib/free';
import { finishPart } from '../src/lib/plan';
import { makeQuestion } from '../src/lib/questions';
import { updateProgress } from '../src/lib/scheduler';
import { dayTime } from '../src/lib/time';
import { TONES_PROGRESS } from '../src/lib/tones';
import type { State } from '../src/lib/types';
import { expert, seeded, stateWith, TODAY } from './helpers';

const DAY = '2026-12-27';
function miss(state: State, hanzi: string, detail?: string): string {
  const { id } = state.words.find((w) => w.hanzi === hanzi)!;
  state.progress[id] = updateProgress(state.progress[id], 'wrong', { spelling: false }, { date: TODAY, mode: 'toPinyin', skill: 'spelling', typed: 'x', ...(detail ? { detail } : {}) }, TODAY);
  return id;
}
/** One round, with every answer right. */
function round(state: State, seed: number, listen = true): string[] {
  const free = freeToday(state, DAY, listen)!;
  const ids = free.words.map((w) => w.word.id);
  for (const id of ids) state.progress[id] = updateProgress(state.progress[id], 'correct', { spelling: true }, null, DAY);
  for (const pick of buildFree(state, free, DAY, listen, seeded(seed))) expect(makeQuestion(state, pick), JSON.stringify(pick)).not.toBeNull();
  finishFree(state, ids);
  finishPart(state, 'free', DAY);
  return ids;
}

describe('free practice', () => {
  it('begins with what went wrong and says so', () => {
    const state = expert();
    const missed = ['孩子', '学生'].map((hanzi) => miss(state, hanzi));
    const free = freeToday(state, DAY, true)!;
    expect(free.words.slice(0, 2).map((w) => w.word.id).sort()).toEqual(missed.sort());
    expect(freeWords(state, free)).toBe('2 words you got wrong lately and 4 to keep fresh');
    expect(freeText(state, free)).toBe('2 words you got wrong lately and 4 to keep fresh, then sentences');
  });
  it('asks each word in the way it goes wrong, in a sentence, and from its English', () => {
    const state = expert();
    const id = miss(state, '学生');
    const picks = buildFree(state, freeToday(state, DAY, true)!, DAY, true, seeded());
    const modes = picks.filter((p) => p.itemId.replace('word:', '') === id).map((p) => p.mode);
    expect(modes).toHaveLength(3);
    expect(modes[0]).toBe('toPinyin');
    expect(['gap', 'catch']).toContain(modes[1]);
    expect(modes[2]).toBe('fromEnglish');
    expect(picks.length).toBeGreaterThanOrEqual(20);
  });
  it('asks a word that never went wrong from its English before it is seen', () => {
    const state = expert();
    for (const w of state.words.slice(0, 3)) delete state.progress[w.id]!.recalled;
    const free = freeToday(state, DAY, true)!;
    const picks = buildFree(state, free, DAY, true, seeded());
    for (const { word } of free.words) {
      const modes = picks.filter((p) => p.itemId.replace('word:', '') === word.id).map((p) => p.mode);
      expect([modes[0], modes.at(-1)]).toEqual(['fromEnglish', 'toPinyin']);
    }
  });
  it('brings other words in every round, for hours', () => {
    const state = expert();
    const seen = new Set<string>();
    for (let i = 0; i < 20; i++) for (const id of round(state, i + 1)) {
      expect(seen.has(id)).toBe(false);
      seen.add(id);
    }
    expect(seen.size).toBe(120);
  });
  it('goes on when every word was asked, and never repeats the round before', () => {
    const state = stateWith('学生 xuésheng,student\n孩子 háizi,child\n今天 jīntiān,today\n明天 míngtiān,tomorrow\n现在 xiànzài,now\n有 yǒu,to have\n书 shū,book\n茶 chá,tea\n水 shuǐ,water\n人 rén,person\n好 hǎo,good\n大 dà,big\n小 xiǎo,small');
    state.plan = expert().plan!;
    for (const w of state.words) state.progress[w.id] = updateProgress(undefined, 'correct', { meaning: true }, null, TODAY);
    const rounds = Array.from({ length: 8 }, (_, i) => round(state, i + 1));
    for (const [i, words] of rounds.entries()) {
      expect(new Set(words).size).toBe(6);
      if (i) expect(words.filter((id) => rounds[i - 1]!.includes(id))).toEqual([]);
    }
  });
  it('brings back a word that went wrong today, but not at once', () => {
    const state = expert();
    const [id] = round(state, 1) as [string];
    state.progress[id] = updateProgress(state.progress[id], 'wrong', { tone: false }, { date: DAY, mode: 'toPinyin', skill: 'tone', typed: 'x' }, DAY);
    expect(round(state, 2)).not.toContain(id);
    expect(freeToday(state, DAY, true)!.words[0]!.word.id).not.toBe(id);
    round(state, 3);
    expect(freeToday(state, DAY, true)!.words[0]!.word.id).toBe(id);
  });
  it('brings it back also if the second try was right, and only until it was right by itself', () => {
    const state = expert();
    const [id] = round(state, 1) as [string];
    state.progress[id] = updateProgress(state.progress[id], 'wrong', { tone: false }, { date: DAY, mode: 'toPinyin', skill: 'tone', typed: 'x' }, DAY);
    state.progress[id] = updateProgress(state.progress[id], 'correct', { tone: true }, null, DAY, false, true);
    round(state, 2);
    round(state, 3);
    expect(freeToday(state, DAY, true)!.words[0]!.word.id).toBe(id);
    round(state, 4);
    state.progress[id] = updateProgress(state.progress[id], 'correct', { tone: true }, null, DAY);
    for (let i = 5; i < 12; i++) expect(round(state, i)).not.toContain(id);
  });
  it('takes the other weak points in turn, and leaves out what needs the ears', () => {
    const state = expert();
    miss(state, '学生', 'shēng typed as shāng');
    const recent = [true, false, false, true, false, false, true, false, false, false];
    state.progress[TONES_PROGRESS] = { ...state.progress[state.words[0]!.id]!, recent };
    state.progress[drillProgressId({ id: 'minute' })] = { ...state.progress[state.words[0]!.id]!, recent };
    const kinds = (listen: boolean, times: number) => Array.from({ length: times }, (_, i) => {
      const { kind } = freeToday(state, DAY, listen)!.side;
      round(state, i + 1, listen);
      return kind;
    });
    expect(kinds(true, 4)).toEqual(['sounds', 'numbers', 'tones', 'sentences']);
    expect(kinds(false, 2)).toEqual(['numbers', 'sentences']);
  });
  it('has new words only after the step with them, and only as many as the day has room for', () => {
    const state = expert();
    for (const w of state.words.slice(0, 30)) delete state.progress[w.id];
    state.plan!.start = '2026-12-01';
    for (const w of state.words.slice(0, 30)) state.progress[w.id] = { box: 1, dueDate: TODAY, lastSeen: TODAY, skills: { meaning: { right: 0, wrong: 1 } }, recentMistakes: [] };
    expect(freeToday(state, DAY, true)!.fresh).toEqual([]);
    finishPart(state, 'session', DAY);
    const free = freeToday(state, DAY, true)!;
    expect([free.fresh.length, free.words.length]).toEqual([2, 4]);
    expect(freeText(state, free)).toContain('2 new words');
    expect(buildFree(state, free, DAY, true, seeded()).filter((p) => p.mode === 'new')).toHaveLength(2);
    state.days[DAY]!.taught = 15;
    expect(freeToday(state, DAY, true)!.fresh).toEqual([]);
  });
  it('is not there without any words', () => {
    const state = expert();
    state.progress = {};
    expect(freeToday(state, DAY, true)).toBeNull();
  });
});

describe('the time of the day', () => {
  it('says how much of the hour is done', () => {
    const state = expert();
    state.days[DAY] = { answered: 0, correct: 0, time: 20 * 60 };
    expect(dayTime(state, DAY)).toEqual({ full: false, text: '20 min of your hour so far' });
    state.days[DAY]!.time = 65 * 60;
    expect(dayTime(state, DAY)).toEqual({ full: true, text: '1 h 5 min today, so your hour is full' });
  });
});
