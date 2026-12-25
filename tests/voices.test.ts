import { beforeAll, expect, it, vi } from 'vitest';
import examples from '../src/data/examples.json';
import said from '../src/data/said.json';
import clearer from '../src/data/voices.json';
import { grammar, sandhi, starterLessons, translations } from '../src/lib/content';
import { CONVERSATIONS } from '../src/lib/conversations';
import { DRILLS, readDrill } from '../src/lib/drills';
import { DIALOGUES } from '../src/lib/goals';
import { HOMEWORK, linesToRead, talkAnswers, talkQuestions } from '../src/lib/homework';
import { LESSONS } from '../src/lib/lessons';
import { readLine, UNITS } from '../src/lib/plan';
import type { Pick } from '../src/lib/scheduler';
import { allSentences, readSentence } from '../src/lib/sentences';
import { EXTRA } from '../src/lib/tones';
import { lines, sayable } from '../voices/lines';
import { stateWith } from './helpers';

/** Every word that the app teaches. */
const words = [
  ...starterLessons.flatMap((l) => l.words.map((w) => `${w.hanzi} ${w.pinyin},${w.english}`)),
  ...UNITS.flatMap((u) => [...(u.words ?? []), ...(u.small ?? []), ...(u.more ?? [])]),
];
let app: typeof import('../src/lib/recordings') & typeof import('../src/lib/questions') & typeof import('../src/lib/store');

/** The app when every sound file has been made. */
beforeAll(async () => {
  const files = lines().map((l) => l.file);
  vi.resetModules();
  vi.doMock('../src/data/said.json', () => ({ default: files }));
  app = { ...(await import('../src/lib/recordings')), ...(await import('../src/lib/questions')), ...(await import('../src/lib/store')) };
  app.state.words = stateWith(words.join('\n')).words;
  const later = starterLessons.flatMap((l) => l.words).filter((w) => w.later).map((w) => `${w.hanzi} ${w.pinyin}`);
  for (const w of app.state.words) if (later.includes(`${w.hanzi} ${w.pinyin}`)) w.later = true;
});

const silent = (texts: string[], who?: number): string[] => [...new Set(texts)].filter((text) => !app.soundsOf(text, who).length);
/** What is said after no answer, and after each of these. */
const saidAfter = (mode: Pick['mode'], itemId: string, answers: string[]): string[] => {
  const question = app.makeQuestion(app.state, { mode, itemId })!;
  return ['?', ...answers].map((answer) => app.grade(app.state, question, answer).say);
};

it('has a file for every name in the list, and no other files', () => {
  const files = Object.keys(import.meta.glob('../public/audio/said/*'));
  expect(files.sort()).toEqual(said.map((name) => `../public/audio/said/${name}.mp3`).sort());
});

it('gives another voice only to texts that the app says', () => {
  const texts = lines().map((l) => `${l.voice} ${l.hanzi.replace(/[。？！]$/, '')}`);
  expect(Object.entries(clearer).map(([text, voice]) => `${voice} ${text}`).filter((x) => !texts.includes(x))).toEqual([]);
});

it('writes pinyin and stops for the voice', () => {
  const say = (hanzi: string, pinyin: string) => sayable({ hanzi, pinyin });
  expect(say('你好，再见。', 'Nǐ hǎo, zàijiàn.')).toBe('ni3 hao3 , zai4jian4 .');
  expect(say('你去哪儿？', 'Nǐ qù nǎr?')).toBe('ni3 qu4 nar3 ?');
  expect(say('十二', 'shí’èr')).toBe('shi2er4');
  expect(() => say('你好', 'nǐ')).toThrow('does not fit');
});

it('has a sound for every word and every tone', () => {
  expect(silent(app.state.words.map((w) => w.hanzi))).toEqual([]);
  expect(silent(EXTRA.map((x) => x.split('/')[0]!))).toEqual([]);
});

it('has a sound for every conversation and example', () => {
  for (const { who, turns } of CONVERSATIONS) expect(silent(turns.flatMap((t) => [t.says, t.then]).flatMap((l) => (l ? [readLine(l).hanzi] : [])), who)).toEqual([]);
  const own = CONVERSATIONS.flatMap((c) => c.turns.flatMap((t) => t.answers));
  expect(silent([...own, ...Object.values(examples)].map((l) => readLine(l).hanzi))).toEqual([]);
});

it('has a sound for every dialogue, talk and homework', () => {
  for (const line of DIALOGUES.flatMap((d) => d.lines)) expect(silent([readLine(line.slice(2)).hanzi], app.SPEAKERS[line[0]!])).toEqual([]);
  expect(silent(UNITS.flatMap((u) => u.talk.lines).map((l) => readLine(l).hanzi))).toEqual([]);
  const homework = HOMEWORK.flatMap((h) => [...talkQuestions(h), ...linesToRead(h), ...['2026-12-24', '2027-01-31'].flatMap((day) => talkAnswers(h, day))]);
  expect(silent(homework.map((l) => l.hanzi))).toEqual([]);
});

it('has a sound for everything in a lesson', () => {
  const picks = LESSONS.flatMap(({ id, sentences, cards }): Pick[] => [
    ...sentences.map((_, i): Pick => ({ mode: 'sentence', itemId: `${id}.${i + 1}` })),
    ...[...cards.keys(), 'end', 'wait', 'today'].map((n): Pick => ({ mode: 'learn', itemId: `${id}/${n}` })),
    { mode: 'reply', itemId: `${id}/0` },
    { mode: 'reply', itemId: `${id}/1` },
  ]);
  const heard = picks.flatMap((pick) => app.saidIn(app.state, pick));
  expect(heard.length).toBeGreaterThan(400);
  expect(silent(heard)).toEqual([]);
});

it('has a sound for every right answer', () => {
  const heard = [
    ...grammar.flatMap((g) => saidAfter('blank', g.id, g.answers)),
    ...translations.flatMap((t) => saidAfter('translation', t.id, t.answers.map((a) => a.hanzi))),
    ...sandhi.flatMap((s) => saidAfter('sandhi', s.id, s.spoken)),
    ...allSentences().flatMap((id) => saidAfter('build', id, readSentence(id)!.orders.map((o) => o.hanzi.slice(0, -1)))),
    ...DRILLS.flatMap((k) => k.values().map((value) => `${k.id}:${value}`)).flatMap((id) => saidAfter('drill', id, readDrill(id)!.answers.map((a) => a.hanzi))),
  ];
  expect(silent(heard)).toEqual([]);
});
