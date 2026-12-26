import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { State, Word } from '../src/lib/types';
import { stateWith, TODAY } from './helpers';

const WORDS = '我 wǒ,I / me\n很 hěn,very\n忙 máng,busy\n茶 chá,tea\n两 liǎng,two (before a measure word)\n还 hái,still\n还 huán,to give back\n蜗牛 wōniú,snail\n现在 xiànzài,now';
let app: typeof import('../src/lib/walk') & typeof import('../src/lib/recordings') & { state: State };

/** The app when every sound file has been made. */
beforeAll(async () => {
  const { lines } = await import('../voices/lines');
  const files = lines().map((l) => l.file);
  vi.resetModules();
  vi.doMock('../src/data/said.json', () => ({ default: files }));
  app = { ...(await import('../src/lib/walk')), ...(await import('../src/lib/recordings')), state: (await import('../src/lib/store')).state };
});

const learned = (box = 3) => ({ box, dueDate: '2099-01-01', lastSeen: TODAY, run: 1, recalled: true, skills: { meaning: { right: 3, wrong: 0 } }, recentMistakes: [] });
/** All of these words were learned. */
function know(text: string): Word[] {
  Object.assign(app.state, stateWith(text));
  for (const w of app.state.words) app.state.progress[w.id] = learned();
  return app.state.words;
}
const stops = (words: Word[]) => [...app.walk(app.state, words)].flat();
/** Each file is as long as this many frames. */
const loads = (frames: number) => async () => new ArrayBuffer(120 * frames);

describe('listening without the hands', () => {
  it('says notes in brackets, but none about characters', () => {
    expect(app.inEnglish('two (before a measure word)')).toBe('two, before a measure word');
    expect(app.inEnglish('prefix for order (第一 is first)')).toBe('prefix for order');
    expect(app.inEnglish('come on! (you can do it)')).toBe('come on! you can do it');
    expect(app.inEnglish('Two coffees, please.')).toBe('Two coffees, please.');
  });

  it('says the word, two meanings, and a sentence with only known words', () => {
    const words = know(WORDS);
    const [first] = stops([words[2]!]);
    expect(first!.line).toMatchObject({ hanzi: expect.stringContaining('忙') });
    expect(first!.pieces.filter((p) => typeof p === 'string')).toEqual([
      app.wordSound(words[2]!), app.wordSound(words[2]!), app.englishSound('busy'), app.wordSound(words[2]!),
      app.sentenceSound(first!.line!.hanzi), app.englishSound(first!.line!.english), app.sentenceSound(first!.line!.hanzi),
    ]);
    for (const w of app.state.words.slice(0, 2)) app.state.progress[w.id] = learned(1);
    expect(stops([words[2]!])[0]!.line).toBeNull();
  });

  it('says the word as often as the learner wants, before and after its meaning', () => {
    const words = know(WORDS);
    const said = (repeat?: number) => {
      app.state.repeat = repeat;
      const pieces = stops([words[0]!])[0]!.pieces.filter((p) => typeof p === 'string');
      const [sound, means] = [app.wordSound(words[0]!), app.englishSound('I')];
      return pieces.map((p) => (p === sound ? 'w' : p === means ? 'm' : '')).join('');
    };
    expect([undefined, 1, 2, 3, 6].map(said)).toEqual(['wwmw', 'wm', 'wmw', 'wwmw', 'wwwmwww']);
    delete app.state.repeat;
  });

  it('asks each group once more in short', () => {
    const all = stops(know(WORDS));
    // A person says 还 as hái. 蜗牛 is no word of the app and 还 as huán could be either, so nothing says them.
    expect(all.map((s) => s.word.hanzi).join('')).toBe('我很忙茶两我很忙茶两还现在还现在');
    expect(all.at(-2)!.word.pinyin).toBe('hái');
  });

  it('has a sound for every word and its English', async () => {
    const { starterLessons } = await import('../src/lib/content');
    const { UNITS } = await import('../src/lib/plan');
    const words = know([
      ...starterLessons.flatMap((l) => l.words.map((w) => `${w.hanzi} ${w.pinyin},${w.english}`)),
      ...UNITS.flatMap((u) => [...(u.words ?? []), ...(u.small ?? []), ...(u.more ?? [])]),
    ].join('\n'));
    const heard = new Set(stops(words).map((s) => s.word));
    const silent = words.filter((w) => !heard.has(w)).map((w) => w.hanzi);
    expect(silent.filter((hanzi) => words.filter((w) => w.hanzi === hanzi).length < 2)).toEqual([]);
    const sentences = stops(words).filter((s) => s.line).length;
    expect(sentences).toBeGreaterThan(words.length * 0.9);
  });

  it('plays what needs it most first, and what was played today last', () => {
    const words = know(Array.from({ length: 30 }, (_, i) => `${String.fromCodePoint(0x4e00 + i)} ma1,word ${i}`).join('\n'));
    app.state.progress[words[7]!.id] = { ...learned(1), skills: { meaning: { right: 1, wrong: 4 } }, recentMistakes: [{ date: TODAY, mode: 'meaning', skill: 'meaning', typed: 'x' }] };
    app.state.progress[words[9]!.id] = { ...learned(1), skills: { meaning: { right: 1, wrong: 4 } }, recentMistakes: [{ date: TODAY, mode: 'meaning', skill: 'meaning', typed: 'x' }] };
    const order = app.wordsToHear(app.state, TODAY, [words[9]!.id, words[3]!.id]);
    expect(order).toHaveLength(30);
    expect(order[0]).toBe(words[7]);
    expect(order.slice(-2)).toEqual([words[9], words[3]].sort((a, b) => order.indexOf(a!) - order.indexOf(b!)));
  });

  it('takes no word that is kept for later, and needs one that was learned', () => {
    const [me, very] = know(WORDS);
    very!.later = true;
    expect(app.wordsToHear(app.state, TODAY)).not.toContain(very);
    expect(app.canWalk(app.state)).toBe(true);
    app.state.progress = {};
    expect(app.canWalk(app.state)).toBe(false);
    expect(me).toBeDefined();
  });

  it('joins everything to one sound, and knows what is played when', async () => {
    const words = know(WORDS);
    const made = (await app.joined(app.walk(app.state, words), 1e9, loads(50)))!;
    expect(made.parts).toHaveLength(14);
    // Every frame begins in the same way and lasts 24 ms.
    expect(app.secondsIn(made.sound.size)).toBeCloseTo(made.parts.at(-1)!.to, 6);
    made.parts.slice(1).forEach((p, i) => expect(p.from).toBe(made.parts[i]!.to));
    expect(app.partAt(made.parts, 0)).toBe(0);
    expect(app.partAt(made.parts, made.parts[3]!.from + 0.01)).toBe(3);
    expect(app.partAt(made.parts, 1e9)).toBe(13);
    const short = (await app.joined(app.walk(app.state, [...words, ...words]), 10, loads(50)))!;
    expect(short.parts).toHaveLength(10);
  });

  it('leaves out a word whose sound is missing or has another form', async () => {
    const words = know(WORDS);
    const missing = app.wordSound(words[3]!);
    const load = (answer: ArrayBuffer | null) => (address: string) => (address === missing ? Promise.resolve(answer) : loads(50)());
    for (const answer of [null, new ArrayBuffer(121)]) {
      const made = (await app.joined(app.walk(app.state, words), 1e9, load(answer)))!;
      expect(made.parts.map((p) => p.word.hanzi).join('')).toBe('我很忙两我很忙两还现在还现在');
    }
    expect(await app.joined(app.walk(app.state, words), 1e9, async () => null)).toBeNull();
  });
});
