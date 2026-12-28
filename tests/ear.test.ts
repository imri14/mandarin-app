import { describe, expect, it } from 'vitest';
import packed from '../public/audio/ear/tones.json';
import { checkLine, findLine, saidLine } from '../src/lib/ear/check';
import { fbank, HEIGHTS } from '../src/lib/ear/fbank';
import { melody } from '../src/lib/ear/pitch';
import { cutSyllable, listen, read, soundsLike, soundsOf, type Ask, type Hearing } from '../src/lib/ear/score';
import { tonesOf, unpack } from '../src/lib/ear/tones';
import { SYLLABLES } from '../src/lib/syllables';

const net = unpack(packed);
const wave = (seconds: number, hertz: (t: number) => number): Float32Array => {
  let phase = 0;
  return Float32Array.from({ length: seconds * 16_000 }, (_, i) => {
    phase += (2 * Math.PI * hertz(i / 16_000)) / 16_000;
    return 0.3 * Math.sin(phase) + 0.15 * Math.sin(2 * phase) + 0.1 * Math.sin(3 * phase);
  });
};

/** A model that hears these syllables, one sound every third place, and is almost sure of each. */
function model(...syllables: string[]): Hearing {
  const all = ['<blk>', ...new Set(['j', 'q', 'h', 't', 'y', 'x', 'n', 'm', ...['iān', 'īn', 'ín', 'ǐ', 'ì', 'í', 'ī', 'ào', 'ǎo', 'áo', 'āo', 'à', 'ā', ...syllables.flatMap(cutSyllable)]])];
  const sounds = new Map(all.map((sound, i) => [sound, i]));
  const heard = syllables.flatMap((s) => soundsOf(s, sounds)!);
  const places = heard.length * 3 + 2;
  const odds = async (asks: Ask[]) => asks.map(({ from, to }) => {
    const rows = new Float32Array((to - from) * all.length);
    for (let t = from; t < to; t++) {
      const here = t % 3 === 1 ? heard[(t - 1) / 3] ?? 0 : 0;
      for (let i = 0; i < all.length; i++) rows[(t - from) * all.length + i] = Math.log(i === here ? 0.9 : 0.1 / (all.length - 1));
    }
    return rows;
  });
  return { places, sounds, odds };
}
/** Worked out by Kaldi's own code for the sound in the first test. */
const KALDI = [[-4.315, 0.496, 3.862, -7.397], [-9.29, -0.307, 4.229, -15.942], [-3.877, 0.496, 4.014, -7.416]];
const silence = { height: new Float64Array(200).fill(NaN), loudness: new Float64Array(200) };

describe('what the model gets', () => {
  it('is the same as from Kaldi', () => {
    const sound = Float32Array.from({ length: 4000 }, (_, i) => 0.3 * Math.sin((2 * Math.PI * 220 * i) / 16_000) + 0.1 * Math.sin((2 * Math.PI * 1800 * i) / 16_000));
    const rows = fbank(sound);
    expect(rows.length).toBe(25 * HEIGHTS);
    const some = [0, 12, 24].map((t) => [0, 9, 40, 79].map((h) => rows[t * HEIGHTS + h]!));
    KALDI.forEach((row, i) => row.forEach((x, k) => expect(some[i]![k]).toBeCloseTo(x, 1)));
  });
});

describe('the melody', () => {
  it('follows a voice that goes up', () => {
    const { height } = melody(wave(0.6, (t) => 120 + 100 * t));
    const [early, late] = [height[10]!, height[45]!];
    expect(early).toBeCloseTo(12 * Math.log2(131 / 100), 0);
    expect(late).toBeCloseTo(12 * Math.log2(166 / 100), 0);
  });
  it('has none in silence', () => expect([...melody(new Float32Array(8000)).height].every(Number.isNaN)).toBe(true));
  it('tells a high level tone from a falling one', () => {
    const tone = (hertz: (t: number) => number) => {
      const sound = new Float32Array(16_000);
      sound.set(wave(0.35, hertz), 4800);
      const odds = tonesOf(net, melody(sound), [[34, 48]])[0]!;
      return odds.indexOf(Math.max(...odds));
    };
    expect(tone(() => 220)).toBe(1);
    expect(tone((t) => 260 - 400 * t)).toBe(4);
  });
});

describe('a line and what was heard', () => {
  it('cuts syllables as the model does', () => {
    expect(cutSyllable('zhōng')).toEqual(['zh', 'ōng']);
    expect(cutSyllable('yuè')).toEqual(['y', 'uè']);
    expect(cutSyllable('èr')).toEqual(['èr']);
  });
  it('only offers syllables that exist', () => {
    for (const s of SYLLABLES) for (const other of soundsLike(s)) expect(SYLLABLES.has(other) && other !== s, `${s} ${other}`).toBe(true);
    expect(soundsLike('ji')).toContain('qi');
  });
  it('finds the place of each sound', async () => {
    const hearing = model('jīn', 'tiān');
    const reading = await read(hearing, ['jīn', 'tiān'].flatMap((s) => soundsOf(s, hearing.sounds)!));
    expect(reading.at).toEqual([1, 4, 7, 10]);
    expect((await listen(hearing)).heard.map((x) => x.at)).toEqual([1, 4, 7, 10]);
  });
  it('gives a change the same worth as a whole new reading', async () => {
    const hearing = model('jīn', 'tiān', 'jǐ', 'hào');
    const of = (...syllables: string[]) => syllables.flatMap((s) => soundsOf(s, hearing.sounds)!);
    const reading = await read(hearing, of('jīn', 'tiān', 'jǐ', 'hào'));
    const pairs: [number, string, string[]][] = [[2, 'jí', ['jīn', 'tiān', 'jí', 'hào']], [3, 'hǎo', ['jīn', 'tiān', 'jǐ', 'hǎo']], [0, 'qǐ', ['qǐ', 'tiān', 'jǐ', 'hào']]];
    for (const [i, instead, whole] of pairs) {
      const [fit, without] = await reading.others(i * 2, 2, [of(instead), []]);
      expect(fit).toBeCloseTo((await read(hearing, of(...whole))).fit, 1);
      expect(without).toBeCloseTo((await read(hearing, of(...whole.filter((_, k) => k !== i)))).fit, 1);
    }
  });

  const line = { hanzi: '今天几号？', pinyin: 'Jīntiān jǐ hào?' };
  const check = (...said: string[]) => checkLine(model(...said), silence, net, line);
  it('is right when it is right', async () => {
    const { clear, said } = await check('jīn', 'tiān', 'jǐ', 'hào');
    expect(clear).toBe(true);
    expect(said.map((s) => `${s.char} ${s.pinyin} ${s.verdict}`)).toEqual(['今 jīn right', '天 tiān right', '几 jǐ right', '号 hào right']);
  });
  it('names a wrong tone and a wrong sound', async () => {
    expect((await check('jīn', 'tiān', 'jí', 'hào')).said[2]).toMatchObject({ verdict: 'tone', like: 'jí' });
    expect((await check('jīn', 'tiān', 'qǐ', 'hào')).said[2]).toMatchObject({ verdict: 'sound', like: 'qǐ' });
  });
  it('hears that one is missing', async () => expect((await check('jīn', 'tiān', 'hào')).said.map((s) => s.verdict)).toEqual(['right', 'right', 'missing', 'right']));
  it('does not judge another line', async () => expect((await check('nà', 'mā', 'mā', 'yì', 'xī')).clear).toBe(false));
  it('lets two third tones change', async () => {
    const good = await checkLine(model('ní', 'hǎo'), silence, net, { hanzi: '你好', pinyin: 'nǐ hǎo' });
    expect(good.said.every((s) => s.verdict === 'right')).toBe(true);
  });

  it('finds a line in a longer recording', async () => {
    const hearing = model('nǐ', 'hǎo', 'jīn', 'tiān', 'jì', 'hào', 'mā');
    const names = new Map([...hearing.sounds].map(([name, n]) => [n, name]));
    const { heard } = await listen(hearing);
    expect(findLine(heard, names, line)).toEqual({ from: 13, to: 34, worth: 8 });
    expect(findLine(heard, names, { hanzi: '我喜欢喝咖啡', pinyin: 'wǒ xǐhuan hē kāfēi' })).toBeNull();
  });
  it.each([
    [['wǒ', 'huì', 'zuò', 'fàn'], '我会做饭'],
    [['wǒ', 'bú', 'huì', 'zuò', 'fàn'], '我不会做饭'],
    [['wǒ', 'huì', 'zuò', 'fàn', 'wǒ', 'huì', 'zuò', 'jiǎo', 'zi'], '我会做饭，我会做饺子'],
    // One sound that was not heard well does not make the first half the better answer.
    [['wǒ', 'huì', 'zuò', 'fàn', 'wǒ', 'huì', 'zuò', 'jiǎo', 'zhe'], '我会做饭，我会做饺子'],
    [['wǒ', 'xiǎng', 'hē', 'chá'], undefined],
  ])('knows which answer was said: %s', async (syllables, answer) => {
    const hearing = model(...syllables);
    const { heard } = await listen(hearing);
    const answers = [
      { hanzi: '我会做饭，我会做饺子', pinyin: 'wǒ huì zuòfàn, wǒ huì zuò jiǎozi' },
      { hanzi: '我会做饭', pinyin: 'wǒ huì zuòfàn' },
      { hanzi: '我不会做饭', pinyin: 'wǒ bú huì zuòfàn' },
    ];
    expect(saidLine(heard, new Map([...hearing.sounds].map(([name, n]) => [n, name])), answers)?.line.hanzi).toBe(answer);
  });
});
