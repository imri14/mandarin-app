import { describe, expect, it } from 'vitest';
import { isDigits, LAYOUTS, withCommas, withEnding } from '../src/keys';
import { buildByEar, buildNumbers, canHear, dayTyped, earKind, earStep, judgeByEar } from '../src/lib/byEar';
import { drillProgressId, DRILLS, earProgressId, readDrill, spoken } from '../src/lib/drills';
import { grade, makeQuestion, unfinished } from '../src/lib/questions';
import { strongKinds } from '../src/lib/plan';
import { emptyState } from '../src/lib/store';
import type { Progress } from '../src/lib/types';
import { seeded } from './helpers';

const kinds = DRILLS.filter(canHear);
const ask = (itemId: string, state = emptyState()) => makeQuestion(state, { mode: 'numberEar', itemId })!;
const answer = (itemId: string, typed: string) => grade(emptyState(), ask(itemId), typed);
const past = (...recent: boolean[]): Progress => ({ box: 1, dueDate: '2026-12-23', lastSeen: '2026-12-23', skills: {}, recentMistakes: [], recent });
const ten = (right: number) => past(...Array.from({ length: 10 }, (_, i) => i < right));

describe('typing what was heard', () => {
  it.each([
    ['n99999:35020', '35020'], ['n99999:35020', '35,020'], ['n99999:35020', '35 020'], ['n99999:35020', '35.020'],
    ['minute:8:05', '8:05'], ['minute:8:05', '805'], ['minute:8:05', '8.05'], ['minute:8:05', '08:05'], ['minute:8:05', '20:05'],
    ['hour:2:00', '2'], ['hour:2:00', '14:00'], ['hour:12:15', '1215'], ['hour:12:00', '0:00'],
    ['part:14:30', '2:30 p.m.'], ['part:14:30', '14:30'], ['part:14:30', '230pm'], ['part:14:30', '2.30 PM'], ['part:14:30', '14:30 p.m.'], ['part:9:00', '9 a.m.'],
    ['part:12:00', '12 p.m.'], ['part:12:30', '12:30 p.m.'], ['part:3:15', '3:15 a. m.'],
    ['timetable:14:30', '14:30'], ['timetable:14:30', '1430'], ['timetable:14:30', '14.30'], ['timetable:0:10', '0:10'], ['timetable:0:10', '00:10'], ['timetable:0:10', '24:10'],
    ['monthDay:12-25', '12.25'], ['monthDay:12-25', '12/25'], ['monthDay:2-2', '2 2'], ['monthDay:2-2', '02.02'],
    ['fullDate:2026-12-25', '2026.12.25'], ['fullDate:2026-12-25', '2026 12 25'], ['fullDate:2026-12-25', '20261225'], ['fullDate:2026-02-02', '2026.2.2'], ['fullDate:2026-02-02', '2026-02-02'],
    ['fullDate:2026-12-25 weekday', '12.25 Fr'], ['fullDate:2026-12-25 weekday', 'Friday 12.25'], ['fullDate:2026-12-25 weekday', '12/25 fri'], ['fullDate:2028-02-29 weekday', '2.29 Tu'],
    ['year:1998', '1998'], ['weekday:3', 'Wednesday'],
    ['dayTime:5 19:30', 'Fr 7:30 p.m.'], ['dayTime:5 19:30', 'friday 19:30'], ['dayTime:5 19:30', '7:30pm Fr'], ['dayTime:7 12:15', 'Su 12:15 p.m.'], ['dayTime:1 9:00', 'Mo 9 a.m.'],
    ['dateTime:3-14 9:15', '3.14 9:15 a.m.'], ['dateTime:3-14 9:15', '3/14 915 am'], ['dateTime:12-5 20:00', '12.5 20:00'], ['dateTime:3-1 15:00', '3.1 3 p.m.'], ['dateTime:2-29 6:30', '2.29 6:30 a.m.'],
    ['phone:1024', '1024'], ['phone:13812345678', '138 1234 5678'], ['phone:13812345678', '138-12345678'],
    ['price:12.50', '12.5'], ['price:12.50', '12.50'], ['price:12.50', '12,50'], ['price:12.50', '12.5 yuan'], ['price:12.50', '¥ 12 50'], ['price:12.00', '12'], ['price:12.00', '¥12.'],
    ['price:0.80', '0.8'], ['price:0.80', '.8'], ['price:12.55', '12.55'],
  ])('%s typed as %s is right', (itemId, typed) => {
    expect(unfinished(ask(itemId), typed)).toBeNull();
    expect(answer(itemId, typed)).toMatchObject({ outcome: 'correct', skills: { listening: true } });
  });

  it.each([
    ['n99:14', '40', '四十', '四十'],
    ['n99999:35020', '35,200', '三万五千两百', '三万五千两百'],
    ['minute:8:05', '8:50', '八点五十分', '八点五十分'],
    ['part:14:30', '2:30 a.m.', '凌晨两点半', '凌晨两点半'],
    ['part:20:15', '8:50 p.m.', '晚上八点五十分', '晚上八点五十分'],
    ['part:9:00', '21:00', '晚上九点', '晚上九点'],
    ['timetable:14:30', '4:30', '四点三十分', '四点三十分'],
    ['timetable:22:05', '12:05', '十二点零五分', '十二点零五分'],
    ['monthDay:2-12', '10.2', '十月二号', '十月二号'],
    ['fullDate:2026-12-25', '2025.12.25', '二零二五年十二月二十五号', '二零二五年十二月二十五号'],
    ['fullDate:2026-12-25', '2026.12.15', '二零二六年十二月十五号', '二零二六年十二月十五号'],
    ['fullDate:2026-12-25 weekday', '12.25 Th', '十二月二十五号星期四', '十二月二十五号星期四'],
    ['fullDate:2026-12-25 weekday', '10.25 Fr', '十月二十五号星期五', '十月二十五号星期五'],
    ['fullDate:2026-12-25 weekday', '2.29 Su', '二月二十九号星期天', '二月二十九号星期天'],
    ['year:1998', '1989', '一九八九年', '一九八九年'],
    ['dayTime:5 19:30', 'Th 7:30 p.m.', '星期四晚上七点半', '星期四晚上七点半'],
    ['dayTime:5 19:30', 'Fr 7:30 a.m.', '星期五早上七点半', '星期五早上七点半'],
    ['dateTime:3-14 9:15', '3.4 9:15 a.m.', '三月四号上午九点一刻', '三月四号上午九点一刻'],
    ['dateTime:3-14 9:15', '3.14 9:50 a.m.', '三月十四号上午九点五十分', '三月十四号上午九点五十分'],
    ['weekday:3', 'Tuesday', '星期二', '星期二'],
    ['phone:13812345678', '1381234567', '一三八一二三四五六七', '幺三八幺二三四五六七'],
    ['price:12.50', '10.25', '十块两毛五', '十块两毛五'],
  ])('%s typed as %s is wrong, and shows %s', (itemId, typed, hanzi, say) => {
    const feedback = answer(itemId, typed);
    const { text, why } = readDrill(itemId)!;
    expect(feedback).toMatchObject({ outcome: 'wrong', skills: { listening: false }, yours: { hanzi, say }, say: spoken(readDrill(itemId)!), answer: { english: text }, why });
    expect(feedback.mistake).toEqual({ skill: 'listening', detail: `${text} heard as ${typed}` });
  });

  it.each([
    ['dayTime:5 19:30', '', 'days', 'Choose a day first.', null],
    ['dayTime:5 19:30', '7:30 p.m.', 'days', 'Choose a day first.', null],
    ['dayTime:5 19:30', 'Fr', 'halfDigits', 'Friday. The time with', 'Friday'],
    ['dayTime:5 19:30', 'Mo 7:30', 'halfDigits', 'Monday. The time with', null],
    ['dateTime:12-5 19:30', '12', 'pointDigits', 'First the month and the day', null],
    ['dateTime:12-5 19:30', '5.12', 'pointDigits', 'First the month and the day', null],
    ['dateTime:12-5 19:30', '2.30', 'pointDigits', 'First the month and the day', null],
    ['dateTime:12-5 19:30', '7:30 p.m.', 'pointDigits', 'First the month and the day', null],
    ['dateTime:12-5 19:30', '12.5', 'halfDigits', '5\u00a0December. The time with', '5\u00a0December'],
    ['dateTime:12-5 19:30', '12.5 7:30', 'halfDigits', '5\u00a0December. The time with', null],
  ])('%s typed as “%s” goes on with the %s', (itemId, typed, keys, hint, day) => {
    expect(judgeByEar(itemId, typed)).toBeNull();
    expect(earStep(itemId, typed).keys).toBe(keys);
    expect(unfinished(ask(itemId), typed)).toContain(hint);
    expect(dayTyped(itemId, typed)).toBe(day);
  });
  it('has no second step for the others', () => expect([dayTyped('part:14:30', '2:30 p.m.'), dayTyped('monthDay:12-25', '12.25')]).toEqual([null, null]));

  it.each([
    ['n99:14', '0'], ['n99:14', ','],
    ['minute:8:05', '8:75'], ['minute:8:05', '25:00'], ['minute:8:05', '8:05:10'], ['minute:8:05', ':'],
    ['part:14:30', '2:30'], ['part:14:30', '12:30'], ['part:14:30', 'p.m.'], ['part:14:30', '14:30 a.m.'], ['part:14:30', '2:75 p.m.'],
    ['timetable:14:30', '2:30'], ['timetable:14:30', '2:30 p.m.'], ['timetable:0:10', '12:10'], ['timetable:14:30', '14:75'],
    ['monthDay:12-25', '12'], ['monthDay:12-25', '13.1'], ['monthDay:12-25', '1.32'], ['monthDay:12-25', '25.12'], ['monthDay:12-5', '5.12'],
    ['fullDate:2026-12-25', '12.25'], ['fullDate:2026-12-25', '26.12.25'], ['fullDate:2026-12-25', '25.12.2026'], ['fullDate:2026-12-05', '2026.5.12'], ['fullDate:2026-12-25', '2026.12'],
    ['fullDate:2026-12-25 weekday', '12.25'], ['fullDate:2026-12-25 weekday', 'Fr'], ['fullDate:2026-12-05 weekday', '5.12 Sa'], ['fullDate:2026-12-25 weekday', '2026.12.25 Fr'],
    ['year:1998', '98'], ['year:1998', '19980'],
    ['phone:1024', 'x'], ['price:12.50', '.'], ['price:12.50', '0'], ['price:12.50', '12.505'], ['price:12.50', '1,250'],
  ])('%s typed as “%s” is not an answer yet', (itemId, typed) => {
    expect(judgeByEar(itemId, typed)).toBeNull();
    expect(unfinished(ask(itemId), typed)).toBe(earKind(itemId)!.hint);
  });

  it('shows the answer to a learner who does not know', () => {
    expect(unfinished(ask('n99:14'), '?')).toBeNull();
    expect(answer('n99:14', '?')).toMatchObject({ outcome: 'wrong', answer: { hanzi: '十四', english: '14' } });
    expect(answer('n99:14', '?').yours).toBeUndefined();
  });
  it.each([['millions:35000000', '350,000,000'], ['price:12.50', '12.05'], ['fullDate:2026-02-28', '2026.2.30'], ['fullDate:2026-04-30 weekday', '4.31 Th']])('has no Chinese to show for %s typed as %s', (itemId, typed) => {
    expect(answer(itemId, typed).outcome).toBe('wrong');
    expect(answer(itemId, typed).yours).toBeUndefined();
  });
});

describe('every kind that can be heard', () => {
  it('is these', () => expect(kinds.map((k) => k.id)).toEqual(['n99', 'n999', 'n9999', 'n99999', 'millions', 'hour', 'minute', 'part', 'timetable', 'weekday', 'monthDay', 'year', 'fullDate', 'dayTime', 'dateTime', 'phone', 'price']));

  it.each(kinds)('$id: what is said can be typed with its keys, and never shows first', (kind) => {
    const random = seeded(5);
    const examples = new Set<string | undefined>();
    for (const { itemId } of Array.from({ length: 60 }, () => buildByEar(emptyState(), [kind], 5, random)).flat()) {
      const { text, answers } = readDrill(itemId)!;
      const q = ask(itemId);
      const date = itemId.slice(itemId.indexOf(':') + 1).split(' ')[0]!.replace(/-0?/g, '.');
      const shown = kind.id === 'dayTime' ? text.replace(/^(..)\w+, /, '$1 ').replace('noon', 'p.m.') : kind.id === 'dateTime' ? `${date} ${text.split(', ')[1]!.replace('noon', 'p.m.')}` : kind.id === 'monthDay' ? date : kind.id === 'fullDate' ? (itemId.endsWith('weekday') ? `${date.slice(5)}${text.slice(0, 2)}` : date) : text.replace(' yuan', '').replace('noon', 'p.m.').replaceAll(' ', '');
      // Nothing but the voice may give it away. The example is the same for every question.
      const { itemId: _, sayFirst, progressId, options, keys, example, ...onScreen } = q;
      examples.add(example);
      expect(JSON.stringify(onScreen)).not.toMatch(/\d|\p{Script=Han}/u);
      expect([itemId, sayFirst, progressId]).toEqual([itemId, spoken(readDrill(itemId)!), `ear:${kind.id}`]);
      expect([itemId, answer(itemId, shown)]).toMatchObject([itemId, { outcome: 'correct', answer: { hanzi: answers[0]!.hanzi, english: text } }]);
      if (options) expect(options).toContain(shown);
      else {
        expect(isDigits(keys!)).toBe(true);
        const sets = [keys!, earStep(itemId, shown).keys!];
        expect(sets.every(isDigits)).toBe(true);
        const labels = sets.flatMap((set) => LAYOUTS[set].rows.join(' ').split(' '));
        for (const c of shown.replaceAll(' ', '').match(/[ap]\.m\.|[A-Z][a-z]|[^,]/g)!) expect(labels).toContain(c);
      }
    }
    // A full date has either the year or the day of the week.
    expect(examples.size).toBe(kind.id === 'fullDate' ? 2 : 1);
  });

  it('hears 13 and 30 often, because they sound alike', () => {
    const picks = Array.from({ length: 80 }, (_, i) => buildByEar(emptyState(), [kinds[0]!], 5, seeded(i + 1))).flat();
    const alike = picks.filter((p) => /:(1[3-9]|[3-9]0)$/.test(p.itemId)).length / picks.length;
    expect(alike).toBeGreaterThan(0.5);
    expect(alike).toBeLessThan(0.7);
  });
  it('says a kind at normal speed once it goes well by ear', () => {
    const state = emptyState();
    state.progress[drillProgressId({ id: 'n99' })] = ten(10);
    expect(ask('n99:14', state).fast).toBe(false);
    state.progress[earProgressId({ id: 'n99' })] = ten(7);
    expect(ask('n99:14', state).fast).toBe(false);
    state.progress[earProgressId({ id: 'n99' })] = ten(8);
    expect(ask('n99:14', state).fast).toBe(true);
    expect(ask('n999:140', state).fast).toBe(false);
  });
});

describe('a round of numbers', () => {
  const ids = (...wanted: string[]) => DRILLS.filter((k) => wanted.includes(k.id));
  const modes = (picks: { mode: string }[]) => picks.map((p) => (p.mode === 'numberEar' ? 'ear' : 'write')).join(' ');
  it.each([
    ['all kinds', DRILLS, 10, 'ear write ear write ear write ear write ear write'],
    ['the first week', ids('weekday', 'monthDay', 'fullDate'), 8, 'ear write ear write ear write ear write'],
    ['only days of the week', ids('weekday'), 10, 'ear write ear write ear write ear write ear write'],
    ['only counting', ids('count'), 10, 'write write write write write write write write write write'],
    ['one question', DRILLS, 1, 'ear'],
  ])('%s: every second question is heard', (_, some, count, expected) => {
    const random = seeded(2);
    for (let i = 0; i < 50; i++) {
      const picks = buildNumbers(emptyState(), some, true, count, random);
      expect(modes(picks)).toBe(expected);
      expect(new Set(picks.map((p) => `${p.mode} ${p.itemId}`)).size).toBe(count);
      for (const p of picks.filter((x) => x.mode === 'numberEar')) expect(earKind(p.itemId)).toBeTruthy();
    }
  });
  it('has nothing to hear without a voice', () => {
    expect(modes(buildNumbers(emptyState(), DRILLS, false, 10, seeded()))).toBe(Array(10).fill('write').join(' '));
    expect(buildByEar(emptyState(), ids('count', 'month'))).toEqual([]);
  });
  it('asks what goes wrong by ear more often by ear', () => {
    const state = emptyState();
    const [good, bad] = ids('n999', 'n9999');
    state.progress[earProgressId(good!)] = ten(10);
    state.progress[earProgressId(bad!)] = ten(0);
    state.progress[drillProgressId(bad!)] = ten(10);
    const random = seeded();
    const asked = Array.from({ length: 60 }, () => buildByEar(state, [good!, bad!], 10, random)).flat();
    expect(asked.filter((p) => p.itemId.startsWith(`${bad!.id}:`)).length / asked.length).toBeGreaterThan(0.75);
  });
});

it('counts a kind as strong when writing and hearing together are at nine of ten', () => {
  const state = emptyState();
  const strong = (written: Progress, heard?: Progress) => {
    state.progress = { [drillProgressId({ id: 'n99' })]: written, ...(heard ? { [earProgressId({ id: 'n99' })]: heard } : {}) };
    return strongKinds(state)[0];
  };
  expect([strong(ten(9)), strong(ten(8))]).toEqual([1, 0]);
  expect([strong(ten(10), ten(8)), strong(ten(10), ten(7))]).toEqual([1, 0]);
  expect(strong(past(true, true, true, true, true), past(true, true, true, true, true))).toBe(1);
  expect(strong(past(true, true, true, true), past(true, true, true, true, true))).toBe(0);
});

it('puts commas into a number while it is typed', () => {
  expect(['', '3', '350', '3500', '35000', '35,0000', '35,000,00', '0', '05', '000'].map(withCommas)).toEqual(['', '3', '350', '3,500', '35,000', '350,000', '3,500,000', '0', '5', '0']);
});

it('keeps a.m. and p.m. at the end while a time is tapped', () => {
  const tap = (...keys: string[]) => keys.reduce(withEnding, '');
  expect(tap('2', ':', '3', '0', 'p.m.')).toBe('2:30 p.m.');
  expect(tap('p.m.', '2', ':', '3', '0')).toBe('2:30 p.m.');
  expect(tap('2', 'a.m.', 'p.m.')).toBe('2 p.m.');
  expect(tap('2', '5', 'p.m.', '⌫', '⌫')).toBe('2');
  expect(tap('⌫', 'a.m.', '⌫')).toBe('');
  expect(tap('1', '2', '.', 'Fr', '2', '5')).toBe('12.25 Fr');
  expect(tap('5', '.', '1', 'Fr', 'Sa', '⌫')).toBe('5.1');
});
