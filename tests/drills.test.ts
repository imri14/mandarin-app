import { describe, expect, it } from 'vitest';
import { LAYOUTS } from '../src/keys';
import { drawDrills, drillProgressId, DRILLS, readDrill, spoken } from '../src/lib/drills';
import { hanOnly, readPinyin } from '../src/lib/pinyin';
import { grade, makeQuestion } from '../src/lib/questions';
import { emptyState } from '../src/lib/store';
import type { Progress } from '../src/lib/types';
import { fits, seeded } from './helpers';

const usual = (itemId: string) => readDrill(itemId)!.answers[0]!.hanzi;

describe('times', () => {
  it.each([
    ['hour:1:00', '一点'],
    ['hour:2:00', '两点'],
    ['hour:12:15', '十二点一刻'],
    ['hour:2:30', '两点半'],
    ['hour:8:45', '八点四十五分'],
    ['minute:2:03', '两点零三分'],
    ['minute:4:20', '四点二十分'],
    ['minute:11:12', '十一点十二分'],
    ['part:3:00', '凌晨三点'],
    ['part:7:30', '早上七点半'],
    ['part:8:45', '早上八点四十五分'],
    ['part:9:00', '上午九点'],
    ['part:10:10', '上午十点十分'],
    ['part:12:00', '中午十二点'],
    ['part:14:30', '下午两点半'],
    ['part:18:00', '下午六点'],
    ['part:21:05', '晚上九点零五分'],
    ['timetable:0:30', '零点三十分'],
    ['timetable:14:00', '十四点'],
    ['timetable:22:45', '二十二点四十五分'],
  ])('%s is %s', (id, hanzi) => expect(usual(id)).toBe(hanzi));
});

describe('dates', () => {
  it.each([
    ['weekday:2', '星期二'],
    ['weekday:7', '星期天'],
    ['weekday:5 evening', '星期五晚上'],
    ['monthDay:2-29', '二月二十九号'],
    ['monthDay:10-1', '十月一号'],
    ['year:1998', '一九九八年'],
    ['year:2010', '二零一零年'],
    ['fullDate:2026-12-25', '二零二六年十二月二十五号'],
    ['fullDate:2026-12-25 weekday', '十二月二十五号星期五'],
    ['dayTime:7 12:15', '星期天中午十二点一刻'],
  ])('%s is %s', (id, hanzi) => expect(usual(id)).toBe(hanzi));
  it('shows the date in English', () => {
    expect(readDrill('fullDate:2026-12-25')!.text).toBe('25\u00a0December 2026');
    expect(readDrill('fullDate:2026-12-25 weekday')!.text).toBe('Friday 25\u00a0December');
    expect(readDrill('dayTime:5 19:30')!.text).toBe('Friday, 7:30 p.m.');
  });
});

describe('the voice', () => {
  it.each([
    ['phone:1024', '幺零二四'],
    ['phone:13812345671', '幺三八，幺二三四，五六七幺'],
    ['n99999:35020', '三万五千零二十'],
    ['minute:8:05', '八点零五分'],
  ])('%s is said as %s', (id, said) => expect(spoken(readDrill(id)!)).toBe(said));
  it('says yāo after a phone number was written, too', () => {
    const q = makeQuestion(emptyState(), { mode: 'drill', itemId: 'phone:1024' })!;
    expect(grade(emptyState(), q, '一零二四')).toMatchObject({ outcome: 'correct', answer: { hanzi: '一零二四' }, say: '幺零二四' });
    expect(grade(emptyState(), q, '一零四二')).toMatchObject({ outcome: 'wrong', say: '幺零二四' });
  });
});

describe('every kind', () => {
  const state = emptyState();
  it.each(DRILLS)('$id asks what it can grade', (kind) => {
    const random = seeded();
    for (let i = 0; i < 300; i++) {
      const itemId = `${kind.id}:${kind.draw(random)}`;
      const q = makeQuestion(state, { mode: 'drill', itemId })!;
      const { answers, also, text, why } = readDrill(itemId)!;
      expect(q).toMatchObject({ text, progressId: `drill:${kind.id}` });
      expect(text).not.toMatch(/NaN|undefined|Invalid/);
      expect(why).toBeTruthy();
      for (const a of [...answers, ...also]) {
        fits(a.hanzi, a.pinyin);
        expect([itemId, a.hanzi, grade(state, q, a.hanzi).outcome]).toEqual([itemId, a.hanzi, 'correct']);
        expect([itemId, a.pinyin, grade(state, q, a.pinyin).outcome]).toEqual([itemId, a.pinyin, 'correct']);
      }
      // One character left out is always a mistake, unless it is another accepted way.
      const accepted = new Set([...answers, ...also].map((a) => a.hanzi));
      const short = answers[0]!.hanzi.slice(0, -1);
      if (short && !accepted.has(short)) expect(grade(state, q, short)).toMatchObject({ outcome: 'wrong', why });
    }
  });
  it.each(DRILLS)('$id can be written with its character keys', (kind) => {
    const random = seeded(3);
    for (let i = 0; i < 300; i++) {
      const { answers, keys } = kind.read(kind.draw(random));
      const labels = LAYOUTS[keys].rows.flatMap((row) => row.split(' ')).sort((a, b) => b.length - a.length);
      const left = labels.reduce((text, label) => text.replaceAll(label, ''), answers[0]!.hanzi);
      expect([answers[0]!.hanzi, left]).toEqual([answers[0]!.hanzi, '']);
    }
  });
  it('never mixes up two answers of one question', () => {
    for (const kind of DRILLS) {
      const { answers, also } = readDrill(`${kind.id}:${kind.draw(seeded(7))}`)!;
      const all = [...answers, ...also];
      expect(new Set(all.map((a) => `${hanOnly(a.hanzi)} ${readPinyin(a.pinyin).letters}`)).size).toBe(all.length);
    }
  });
  it('is not there for an unknown id', () => expect(makeQuestion(state, { mode: 'drill', itemId: 'n22' })).toBeNull());
});

describe('a practice round', () => {
  const past = (recent: boolean[]): Progress => ({ box: 1, dueDate: '2026-12-23', lastSeen: '2026-12-23', skills: {}, recentMistakes: [], recent });
  it('has ten different questions, even when there are few to draw from', () => {
    const weekdays = DRILLS.filter((k) => k.id === 'weekday');
    for (const kinds of [DRILLS, weekdays]) {
      const picks = drawDrills(emptyState(), kinds, 10, seeded());
      expect(new Set(picks.map((p) => p.itemId)).size).toBe(10);
    }
  });
  it('asks the kinds that go wrong more often', () => {
    const state = emptyState();
    const [good, bad] = DRILLS.filter((k) => k.group === 'small');
    state.progress[drillProgressId(good!)] = past(Array(10).fill(true));
    state.progress[drillProgressId(bad!)] = past(Array(10).fill(false));
    const random = seeded();
    const asked = Array.from({ length: 60 }, () => drawDrills(state, [good!, bad!], 10, random)).flat();
    const share = asked.filter((p) => p.itemId.startsWith(`${bad!.id}:`)).length / asked.length;
    expect(share).toBeGreaterThan(0.75);
    expect(share).toBeLessThan(0.95);
  });
});
