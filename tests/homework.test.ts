import { describe, expect, it } from 'vitest';
import { grammar, starterLessons, translations } from '../src/lib/content';
import { nextStep, stepMinutes, stepsFor } from '../src/lib/goals';
import {
  finishHomeworkPart, HOMEWORK, homeworkPicks, homeworkToday, linesToRead, nextPart, partsOf, talkAnswers, talkQuestions, wordsToCopy, type Homework,
} from '../src/lib/homework';
import { addUnitWords, finishPart, moveOn, newPlan } from '../src/lib/plan';
import { grade, makeQuestion } from '../src/lib/questions';
import { buildModeSession } from '../src/lib/scheduler';
import { emptyState, parseState } from '../src/lib/store';
import type { Part, State } from '../src/lib/types';
import { seedStarterWords } from '../src/lib/words';
import { fits, NOW, seeded, TODAY } from './helpers';

const MONDAY = '2026-12-28';
const at = (day: string) => new Date(`${day}T09:00:00`);
const [first, second] = HOMEWORK as [Homework, Homework];
const homework = first;

/** A phone on which every word was checked, also in the weekly check, and the recording made, so that only the steps of every day are left. */
function on(day: string): State {
  const state = emptyState();
  seedStarterWords(state, NOW);
  state.plan = newPlan(TODAY);
  addUnitWords(state, at(day));
  for (const w of state.words) state.progress[w.id] = { box: 5, dueDate: '2027-02-01', lastSeen: TODAY, checked: '2027-12-31', skills: { meaning: { right: 1, wrong: 0 } }, recentMistakes: [] };
  state.plan.speaks = true;
  finishPart(state, 'record', TODAY);
  return state;
}
const steps = (state: State, day: string) => stepsFor(state, day, true);
const parts = (state: State, day: string) => steps(state, day).map((s) => s.part);
const minutes = (state: State, day: string) => steps(state, day).reduce((n, s) => n + stepMinutes(s), 0);
const step = (state: State, day: string) => steps(state, day).find((s) => s.part === 'homework');
/** What the app does when a part of it is finished. */
const finish = (state: State, day: string, which = homework) => {
  finishHomeworkPart(state, which, day);
  finishPart(state, 'homework', day);
};

describe('every homework', () => {
  it('has an id of its own, and only uses exercises, words and kinds of numbers that the app has', () => {
    expect(new Set(HOMEWORK.map((x) => x.id)).size).toBe(HOMEWORK.length);
    const words = starterLessons.flatMap((l) => l.words.map((w) => w.hanzi));
    const state = emptyState();
    for (const x of HOMEWORK) {
      for (const pick of homeworkPicks(x)) expect({ pick, asks: !!makeQuestion(state, pick) }).toEqual({ pick, asks: true });
      x.copy?.forEach((w) => expect(words).toContain(w));
      expect(wordsToCopy(on(TODAY), x)).toHaveLength(x.copy?.length ?? 0);
      x.read?.forEach((id) => expect(translations.map((t) => t.id)).toContain(id));
      expect(partsOf(x).at(-1)).toBe('talk');
      expect(talkAnswers(x, TODAY).length).toBeGreaterThanOrEqual(x.talk.length);
    }
  });
  it('asks each question once, and keeps the order of the groups', () => {
    for (const x of HOMEWORK) {
      const picks = homeworkPicks(x, seeded());
      expect(new Set(picks.map((p) => p.itemId)).size).toBe(picks.length);
      let from = 0;
      for (const { mode, items } of x.questions ?? []) {
        const group = picks.slice(from, (from += items.length));
        expect(group.every((p) => p.mode === mode && items.includes(p.itemId))).toBe(true);
      }
    }
  });
  it('has the answer without 不 next to each short one with it, or a recording of it would be corrected to the opposite', () => {
    for (const { talk } of HOMEWORK) {
      for (const [, ...answers] of talk) {
        const said = answers.map((a) => a.split('|')[0]!);
        for (const a of said.filter((x) => x.split('不').length === 2)) expect(said).toContain(a.replace('不', ''));
      }
    }
  });
  it('has pinyin that fits the characters, on any day', () => {
    for (const x of HOMEWORK) {
      const lines = ['2026-12-24', '2026-12-27', '2027-01-01', '2027-02-22'].flatMap((day) => talkAnswers(x, day));
      for (const l of [...talkQuestions(x), ...lines, ...linesToRead(x)]) {
        fits(l.hanzi, l.pinyin);
        expect(l.english).toMatch(/\w/);
        expect(l.hanzi + l.pinyin + l.english).not.toMatch(/[{}]|undefined/);
      }
    }
  });
});

describe('the homework for lesson 5', () => {
  const state = emptyState();
  const answer = (id: string, typed: string) => {
    const pick = homeworkPicks(homework).find((p) => p.itemId === id)!;
    return grade(state, makeQuestion(state, pick)!, typed).outcome;
  };
  it('has all twelve months, all seven days, and the exercises in the order of the tutor', () => {
    const ids = homeworkPicks(homework).map((p) => p.itemId);
    expect(ids.filter((id) => id.startsWith('month:'))).toHaveLength(12);
    expect(ids.filter((id) => id.startsWith('weekday:'))).toHaveLength(7);
    expect(ids.slice(19).map((id) => id[0])).toEqual(['g', 'g', 'g', 'g', 'm', 'm', 'm', 'm', 't', 't', 't', 't', 't']);
  });
  it.each([
    ['month:3', '三月'],
    ['month:12', '十二月'],
    ['month:12', "shi2er4 yue4"],
    ['month:1', '一月份'],
    ['weekday:7', '星期日'],
    ['weekday:7', '星期天'],
    ['weekday:2', 'xingqier'],
    ['monthDay:3-8', '三月八号'],
    ['monthDay:6-1', '六月一日'],
    ['monthDay:10-1', 'shí yuè yī hào'],
    ['monthDay:12-25', '十二月二十五号'],
    ['g36', '月'],
    ['g37', '几'],
    ['g38', '休息'],
    ['g39', '号'],
    ['g39', '日'],
    ['t14', '今天几号'],
    ['t14', '今天是几月几号？'],
    ['t15', '今天是九月八日。'],
    ['t15', 'jin1tian1 jiu3 yue4 ba1 hao4'],
    ['t16', '今天是星期几？'],
    ['t16', 'jintian xingqi ji'],
    ['t17', '今天是星期日。今天我休息。'],
    ['t17', '今天星期天，我今天休息'],
    ['t17', 'Jīntiān xīngqītiān, wǒ xiūxi.'],
    ['t18', '明天是星期一'],
  ])('%s: %s is right', (id, typed) => expect(answer(id, typed)).toBe('correct'));
  it.each([
    ['month:3', '四月'],
    ['weekday:7', '星期七'],
    ['monthDay:10-1', '一号十月'],
    ['g37', '什么'],
    ['g39', '天'],
    ['t14', '今天星期几？'],
    ['t15', '今天八月九号'],
    ['t17', '今天星期一，我休息。'],
    ['t18', '今天星期一'],
  ])('%s: %s is wrong', (id, typed) => expect(answer(id, typed)).toBe('wrong'));
  it('answers for the day it is', () => {
    const chinese = (day: string) => talkAnswers(homework, day).map((l) => l.hanzi);
    expect(chinese('2026-12-24')).toEqual(['今天十二月二十四号。', '今天星期四。', '今天我休息。', '今天我不休息。', '明天星期五。']);
    // A Saturday, a Sunday and the last day of a year.
    expect(chinese('2026-12-26').at(-1)).toBe('明天星期天。');
    expect(chinese('2026-12-27')[1]).toBe('今天星期天。');
    expect(chinese('2026-12-31')[0]).toBe('今天十二月三十一号。');
    expect(talkAnswers(homework, '2026-12-31')[4]!.english).toBe('Tomorrow is Friday.');
  });
});

describe('the second homework for lesson 5', () => {
  const state = emptyState();
  const answer = (id: string, typed: string) => grade(state, makeQuestion(state, homeworkPicks(second).find((p) => p.itemId === id)!)!, typed).outcome;
  it('has all 14 words, the exercises in the order of the tutor, and then the talk', () => {
    expect(second.copy).toHaveLength(14);
    expect(homeworkPicks(second).map((p) => p.itemId[0]).join('')).toBe('ggggggtttttt');
    expect(partsOf(second)).toEqual(['copy', 'questions', 'talk']);
  });
  it.each([
    ['g43', '会'],
    ['g44', '会'],
    ['g45', '也'],
    ['g46', '真'],
    ['g47', '喜欢'],
    ['g48', '它'],
    ['t21', 'ni3 hui4 zuo4fan4 ma'],
    ['t21', '你会不会做饭'],
    ['t22', '我会做面条和饺子'],
    ['t22', 'wo hui zuo miantiaor he jiaozi'],
    ['t23', '我星期天也做饭。'],
    ['t23', '星期日我也做饭'],
    ['t24', 'Zhè shì nǐ de xīn diànnǎo ma?'],
    ['t25', '这个电脑真好看'],
    ['t26', '我很喜欢它'],
    ['t26', 'wǒ hěn xǐhuan tā'],
  ])('%s: %s is right', (id, typed) => expect(answer(id, typed)).toBe('correct'));
  it.each([
    ['g48', '他'],
    ['g45', '不'],
    ['t21', '你做饭吗'],
    ['t22', '我不会做面条儿和饺子'],
    ['t23', '我星期天做饭'],
    ['t24', '这是你的电脑吗'],
  ])('%s: %s is wrong', (id, typed) => expect(answer(id, typed)).toBe('wrong'));
});

describe('the homework as a step of the day', () => {
  it('comes after the words, and takes the place of steps like it', () => {
    expect(parts(on(TODAY), TODAY)).toEqual(['session', 'known', 'weak', 'homework', 'write', 'talk', 'record']);
    expect(parts(on(MONDAY), MONDAY)).toEqual(['session', 'weak', 'listening', 'homework', 'dialogue', 'talk']);
  });
  it('leaves the day about as long as it was', () => {
    const state = on(MONDAY);
    expect(minutes(state, MONDAY)).toBe(56);
    state.plan!.minutes = 30;
    expect(parts(state, MONDAY)).toEqual(['session', 'weak', 'homework']);
    expect(minutes(state, MONDAY)).toBe(36);
  });
  it('waits on a short day', () => {
    const state = on(MONDAY);
    state.plan!.minutes = 15;
    expect(parts(state, MONDAY)).toEqual(['session', 'weak']);
  });
  it('goes on with the next part, also on another day, and keeps a step that was done before', () => {
    const state = on(TODAY);
    finishPart(state, 'numbers', TODAY);
    expect(parts(state, TODAY)).toEqual(['session', 'known', 'weak', 'homework', 'numbers', 'write', 'talk', 'record']);
    expect(nextPart(state, homework)).toBe('copy');
    finish(state, TODAY);
    finish(state, TODAY);
    expect(step(state, TODAY)).toMatchObject({ need: 4, have: 2 });
    expect(nextPart(state, homework)).toBe('read');
    // Two parts are left for the next day.
    expect(step(state, '2026-12-25')).toMatchObject({ need: 2, have: 0 });
    finish(state, '2026-12-25');
    finish(state, '2026-12-25');
    expect(step(state, '2026-12-25')).toMatchObject({ need: 2, have: 2 });
    expect(nextPart(state, homework)).toBeUndefined();
  });
  it('goes on with its next part, also when it was begun before the word check', () => {
    const state = emptyState();
    seedStarterWords(state, NOW);
    state.plan = newPlan(TODAY);
    const next = (after?: Part) => nextStep(steps(state, TODAY), after)?.part;
    finish(state, TODAY);
    expect(next('homework')).toBe('homework');
    // On Today the order stays.
    expect(next()).toBe('check');
    for (let i = 1; i < partsOf(homework).length; i++) finish(state, TODAY);
    expect(next('homework')).toBe('check');
  });
  it('stays on the list until the end of the day it was done, and is gone the next day', () => {
    const state = on(TODAY);
    partsOf(second).forEach(() => finish(state, '2026-12-22', second));
    const before = parts(state, TODAY);
    partsOf(homework).forEach(() => finish(state, TODAY));
    expect(parts(state, TODAY)).toEqual(before);
    expect(nextStep(steps(state, TODAY))?.part).toBe('session');
    expect(state.days[TODAY]!.minutes).toBe(5 + 16);
    expect(parts(state, '2026-12-24')).toEqual<Part[]>(['session', 'known', 'weak', 'numbers', 'write', 'talk']);
    expect(parts(state, MONDAY)).toEqual(['session', 'weak', 'listening', 'numbers', 'recall', 'write', 'dialogue', 'talk']);
  });
  it('is one at a time', () => {
    const state = on(TODAY);
    expect(homeworkToday(state, TODAY)).toBe(first);
    partsOf(first).forEach(() => finish(state, TODAY));
    expect(homeworkToday(state, TODAY)).toBe(first);
    expect(homeworkToday(state, MONDAY)).toBe(second);
    expect(step(state, MONDAY)).toMatchObject({ need: 3, have: 0 });
    partsOf(second).forEach(() => finish(state, MONDAY, second));
    expect(homeworkToday(state, '2026-12-29')).toBeUndefined();
  });
  it('belongs to the week of its lesson', () => {
    const state = on(MONDAY);
    expect(homeworkToday(state, MONDAY)).toBe(homework);
    moveOn(state, 1, '2027-01-04', at('2027-01-04'));
    expect(homeworkToday(state, '2027-01-04')).toBeUndefined();
  });
  it('is in the backup', () => {
    const state = on(TODAY);
    finish(state, TODAY);
    expect(parseState(JSON.stringify(state)).plan).toEqual(state.plan);
    // Without a readable plan, the app makes a new one.
    expect(parseState(JSON.stringify({ ...state, plan: { ...state.plan, homework: { 5.1: 3 } } })).plan).toBeUndefined();
  });
});

describe('exercises for the lesson of the week', () => {
  it('come up more often than the others', () => {
    const share = (state: State) => {
      const random = seeded();
      const asked = Array.from({ length: 300 }, () => buildModeSession(state, 'blank', TODAY, random, 1)[0]!.itemId);
      return asked.filter((id) => grammar.find((g) => g.id === id)!.lesson === 5).length / asked.length;
    };
    const state = on(TODAY);
    expect(share(state)).toBeGreaterThan(0.45);
    state.plan!.unit = 1;
    expect(share(state)).toBeLessThan(0.3);
  });
});
