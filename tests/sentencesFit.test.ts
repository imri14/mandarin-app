import { describe, expect, it } from 'vitest';
import conversations from '../src/data/conversations.json';
import examples from '../src/data/examples.json';
import patterns from '../src/data/patterns.json';
import { reader } from '../src/lib/conversations';
import { addDays } from '../src/lib/dates';
import { exampleOf, gapOf } from '../src/lib/examples';
import { starterLessons } from '../src/lib/content';
import { NAMES } from '../src/lib/glossary';
import { DIALOGUES } from '../src/lib/goals';
import { hanOnly } from '../src/lib/pinyin';
import { moveOn, newPlan, readLine, UNITS, unitWords } from '../src/lib/plan';
import { emptyState } from '../src/lib/store';
import type { State } from '../src/lib/types';
import { activeWords, seedStarterWords } from '../src/lib/words';
import { fits, NOW, TODAY } from './helpers';

const MONDAY = '2026-12-28';
/** The words of a phone in each week of the plan. 0 is before the first one. */
const phones = [0, ...UNITS.map((_, i) => i + 1)].map((week) => {
  const state = emptyState();
  seedStarterWords(state, NOW);
  state.plan = newPlan(TODAY);
  const day = addDays(MONDAY, 7 * (week - 1));
  if (week) moveOn(state, week - 1, day, new Date(`${day}T09:00:00`));
  // Words of later weeks can come early, but nothing may count on that.
  const early = new Set(UNITS.slice(week).flatMap((u) => [u.small, u.words, u.phrases, u.more].flatMap((lines = []) => lines.map((l) => l.split(' ')[0]!))));
  const starter = new Set(starterLessons.flatMap((l) => l.words).map((w) => w.hanzi));
  state.words = state.words.filter((w) => starter.has(w.hanzi) || !early.has(w.hanzi));
  return state;
});
/** Places, and a word that a conversation explains. */
const KNOWN = [...NAMES, '大猫', '上海', '西安', '北京', '蛋糕', '零'];

/** The parts of a text that no word to learn covers in that week. */
function unknown(state: State, text: string): string {
  const plain = KNOWN.reduce((left, name) => left.replaceAll(name, '，'), text);
  const found = reader(state)(plain);
  const covered = found.reduce((n, w) => n + w.hanzi.length, 0);
  const waits = found.filter((w) => w.later).map((w) => w.hanzi);
  return covered === hanOnly(plain).length && !waits.length ? '' : `${text} has ${found.map((w) => w.hanzi).join(' ')}, and these wait: ${waits.join(' ')}`;
}
const problems = (lines: [week: number, text: string][]): string[] => lines.map(([week, text]) => unknown(phones[week]!, text)).filter(Boolean);

describe('everything the app says', () => {
  it('uses only words that were taught by then: conversations', () => {
    const lines = conversations.flatMap((c) => c.turns.flatMap((t) => [t.says ?? '', ...t.answers, t.then ?? '']).filter(Boolean).map((line) => ({ week: c.unit, ...readLine(line) })));
    lines.forEach((l) => fits(l.hanzi, l.pinyin));
    expect(problems(lines.map((l) => [l.week, l.hanzi]))).toEqual([]);
  });
  it('uses only words that were taught by then: dialogues, talks and sentences to build', () => {
    const dialogues = DIALOGUES.flatMap((d) => d.lines.map((line): [number, string] => [d.unit, line.split('|')[1]!]));
    const talks = UNITS.flatMap((u, i) => u.talk.lines.map((line): [number, string] => [i + 1, readLine(line).hanzi]));
    const built = patterns.map((p): [number, string] => [p.unit, p.zh.replace(/\{[^}]*\}/g, '').split(' ').map((token) => token.split('/')[0]).join('，')]);
    expect(problems([...dialogues, ...talks, ...built])).toEqual([]);
  });
});

describe('the example sentences', () => {
  it('has one for each word to learn, with words that were taught by then', () => {
    const used = new Set<string>();
    phones.forEach((state, week) => {
      const words = week ? [...unitWords(state, UNITS[week - 1]!), ...state.words.filter((w) => UNITS[week - 1]!.more?.some((l) => l.startsWith(`${w.hanzi} `)))] : activeWords(state);
      for (const word of words) {
        const line = exampleOf(word)!;
        expect({ word: word.hanzi, line }).toMatchObject({ word: word.hanzi, line: { english: expect.any(String) } });
        fits(line.hanzi, line.pinyin);
        // The rest of the sentence would give the word away if it were there twice.
        expect(line.hanzi.split(word.hanzi)).toHaveLength(2);
        expect(problems([[week, line.hanzi]])).toEqual([]);
        used.add(line.hanzi);
      }
    });
    const known = new Set(activeWords(phones.at(-1)!).map((w) => exampleOf(w)!.hanzi));
    expect(Object.values(examples).filter((line) => !known.has(readLine(line).hanzi))).toEqual([]);
    expect(used.size).toBe(known.size);
  });
  it('leaves out the word in the characters and in the pinyin', () => {
    for (const word of activeWords(phones.at(-1)!)) {
      const { hanzi, pinyin } = gapOf(word)!;
      expect([hanzi, pinyin].map((text) => text.split('＿').length)).toEqual([2, 2]);
    }
    const word = (hanzi: string, pinyin: string) => ({ id: '', hanzi, pinyin, altPinyin: [], meanings: [], lessonIds: [], createdAt: '' });
    expect(gapOf(word('现在', 'xiànzài'))).toMatchObject({ hanzi: '我＿很忙。', pinyin: 'Wǒ ＿ hěn máng.' });
    // Another word with the same characters, and one of their own.
    expect(exampleOf(word('只', 'zhī'))).toBeNull();
    expect(exampleOf(word('苹果', 'píngguǒ'))).toBeNull();
  });
});
