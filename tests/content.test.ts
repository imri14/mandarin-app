import { describe, expect, it } from 'vitest';
import pictures from '../src/data/pictures.json';
import { grammar, sandhi, starterLessons, translations } from '../src/lib/content';
import { DIALOGUES } from '../src/lib/goals';
import { hanOnly } from '../src/lib/pinyin';
import { parseLine } from '../src/lib/parseVocab';
import { readLine, UNITS, unitName, type Unit } from '../src/lib/plan';
import { DRILLS } from '../src/lib/drills';
import { wordKey } from '../src/lib/words';
import { fits } from './helpers';

const words = starterLessons.flatMap((l) => l.words);
const lines = (list: string[] = []) => list.map((l) => parseLine(l) as { hanzi: string; pinyin: string; english: string });
/** The words of a week to learn, and with those that wait. */
const taught = (u: Unit) => [u.words, u.small, u.phrases, u.more].flatMap(lines);
const everything = (u: Unit) => [...taught(u), ...lines(u.also), ...lines(u.later)];

describe('starter content', () => {
  it('has pinyin that fits the characters', () => {
    words.forEach((w) => fits(w.hanzi, w.pinyin));
    translations.flatMap((x) => x.answers).forEach((a) => fits(a.hanzi, a.pinyin));
    sandhi.forEach((s) => [s.written, ...s.spoken].forEach((p) => fits(s.hanzi, p)));
    for (const g of grammar) {
      for (const c of g.choices) fits(g.sentence.replace('＿', c.hanzi), g.pinyin.replace('＿', c.pinyin));
    }
  });
  it('has no duplicate words or ids', () => {
    expect(new Set(words.map(wordKey)).size).toBe(words.length);
    const ids = [...grammar, ...sandhi, ...translations].map((x) => x.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('has answers that are among the choices', () => {
    for (const g of grammar) {
      expect(g.sentence.split('＿')).toHaveLength(2);
      expect(g.pinyin.split('＿')).toHaveLength(2);
      g.answers.forEach((a) => expect(g.choices.map((c) => c.hanzi)).toContain(a));
    }
  });
});

describe('the pictures', () => {
  it('are one or two emoji for a word of the app', () => {
    const all = [...words, ...UNITS.flatMap(everything)].map((w) => w.hanzi);
    for (const [hanzi, picture] of Object.entries(pictures)) {
      expect(all).toContain(hanzi);
      expect(picture).toMatch(new RegExp('^\\p{RGI_Emoji}{1,2}$', 'v'));
    }
  });
});

describe('the plan', () => {
  it('has pinyin that fits the characters', () => {
    for (const u of UNITS) {
      everything(u).forEach((w) => fits(w.hanzi, w.pinyin));
      u.talk.lines.map(readLine).forEach((l) => fits(l.hanzi, l.pinyin));
    }
  });
  it('brings each word once, and a second meaning only for a word that is there', () => {
    const seen = new Set(words.map(wordKey));
    for (const u of UNITS) {
      for (const w of taught(u)) {
        expect({ unit: unitName(u), word: w.hanzi, twice: seen.has(wordKey(w)) }).toMatchObject({ twice: false });
        seen.add(wordKey(w));
      }
      lines(u.also).forEach((w) => expect({ word: w.hanzi, known: seen.has(wordKey(w)) }).toMatchObject({ known: true }));
    }
  });
  it('lets a word wait only before its own week', () => {
    const seen = new Set(words.map(wordKey));
    for (const u of UNITS) {
      taught(u).forEach((w) => seen.add(wordKey(w)));
      lines(u.later).forEach((w) => expect({ word: w.hanzi, known: seen.has(wordKey(w)) }).toMatchObject({ known: false }));
    }
  });
  it('asks for kinds of numbers that the app has', () => {
    const ids = DRILLS.map((k) => k.id);
    for (const u of UNITS) expect(u.numbers.kinds.filter((k) => !ids.includes(k))).toEqual([]);
  });
});

describe('dialogues', () => {
  it('have two speakers, short lines and pinyin that fits', () => {
    for (const d of DIALOGUES) {
      expect(d.lines.length).toBeGreaterThanOrEqual(6);
      for (const line of d.lines) {
        expect(line).toMatch(/^[AB]\|[^|]+\|[^|]+\|[^|]+$/);
        const { hanzi, pinyin } = readLine(line.slice(2));
        expect(hanOnly(hanzi).length).toBeLessThanOrEqual(16);
        // In a phone number, 一 is yāo.
        fits(hanzi, pinyin);
      }
    }
  });
  it('ask two questions with three different answers', () => {
    for (const d of DIALOGUES) {
      expect(d.ask).toHaveLength(2);
      for (const q of d.ask) expect(new Set(q).size).toBe(4);
    }
  });
});
