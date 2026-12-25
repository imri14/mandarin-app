import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import recordings from '../src/data/recordings.json';
import { starterLessons } from '../src/lib/content';
import { parseLine } from '../src/lib/parseVocab';
import { pinyinKey } from '../src/lib/pinyin';
import { UNITS } from '../src/lib/plan';
import { EXTRA } from '../src/lib/tones';
import { stateWith } from './helpers';

/** What was heard, in order. The phone's voice is in brackets. */
let heard: string[];
let player: FakeAudio;
/** What a player does when it is told to start. */
let starts: (sound: FakeAudio) => void;

class FakeAudio {
  src = '';
  currentTime = 0;
  paused = true;
  ended = false;
  load = vi.fn();
  removeAttribute = () => void (this.src = '');
  onended: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onpause: (() => void) | null = null;
  constructor() {
    player = this;
  }
  play = vi.fn(async () => {
    this.paused = false;
    this.ended = false;
    this.currentTime = 0;
    starts(this);
  });
  pause = vi.fn(() => {
    this.paused = true;
  });
}
const works = (sound: FakeAudio) => {
  sound.currentTime = 0.01;
  heard.push(sound.src);
};
const isSilent = () => {};
/** The recording is over. */
const ends = () => {
  player.ended = player.paused = true;
  player.onpause?.();
  player.onended?.();
};
let page: EventTarget & { hidden: boolean };
const comesBack = () => {
  for (page.hidden of [true, false]) page.dispatchEvent(new Event('visibilitychange'));
};

const voice = { name: 'Tingting', lang: 'zh-CN', localService: true, voiceURI: 'Tingting', default: true };
async function open(voices = [voice]) {
  vi.resetModules();
  vi.stubGlobal('speechSynthesis', { getVoices: () => voices, speak: (u: { text: string }) => u.text && heard.push(`(${u.text})`), cancel: vi.fn(), speaking: false, pending: false });
  const { state } = await import('../src/lib/store');
  state.words = stateWith('本 běn,book\n女 nǚ,female\n学生 xuésheng,student\n的 de,of\n你好 nǐ hǎo,hello\n还 hái,still\n还 huán,to give back').words;
  return { ...(await import('../src/lib/recordings')), ...(await import('../src/lib/speech')) };
}

beforeEach(() => {
  vi.useFakeTimers();
  heard = [];
  starts = works;
  page = Object.assign(new EventTarget(), { hidden: false });
  vi.stubGlobal('document', page);
  vi.stubGlobal('Audio', FakeAudio);
  vi.stubGlobal('SpeechSynthesisUtterance', class { constructor(readonly text: string) {} });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('has a file for every recording in the list, and no other files', () => {
  const files = Object.keys(import.meta.glob('../public/audio/*'));
  expect(files.sort()).toEqual(recordings.map((name) => `../public/audio/${name}.mp3`).sort());
});

it('has no recording that no word needs', () => {
  const lines = UNITS.flatMap((u) => [u.words, u.small, u.phrases, u.later].flatMap((list = []) => list)).map((l) => parseLine(l) as { hanzi: string; pinyin: string });
  const syllables = EXTRA.map((x) => x.split('/')).map(([hanzi, pinyin]) => ({ hanzi: hanzi!, pinyin: pinyin! }));
  const names = new Set([...starterLessons.flatMap((l) => l.words), ...lines, ...syllables].map((w) => pinyinKey(w.pinyin, w.hanzi)));
  expect(recordings.filter((name) => !names.has(name))).toEqual([]);
});

it('finds the recording by the pinyin of the word', async () => {
  const { recordingOf } = await open();
  expect(['本', '女', '学生', '床'].map(recordingOf)).toEqual(['ben3', 'nv3', 'xue2sheng0', 'chuang2']);
  // Not recorded, two readings, not a word of the learner.
  expect(['的', '你好', '还', '茶', '我是学生。'].map(recordingOf)).toEqual([null, null, null, null, null]);
});

it('plays a word that is recorded, and lets the phone say the rest', async () => {
  const { speak } = await open();
  const over = vi.fn();
  void speak('本').then(over);
  expect(heard).toEqual(['audio/ben3.mp3']);
  await vi.advanceTimersByTimeAsync(1100);
  expect(over).not.toHaveBeenCalled();
  ends();
  await vi.advanceTimersByTimeAsync(0);
  expect(over).toHaveBeenCalled();
  void speak('你好');
  // A speaker in a dialogue keeps one voice for every line.
  void speak('本', { pitch: 1.15 });
  expect(heard).toEqual(['audio/ben3.mp3', '(你好)', '(本)']);
});

it('lets the phone say a word once if its recording does not start', async () => {
  const { speak } = await open();
  starts = isSilent;
  void speak('本');
  await vi.advanceTimersByTimeAsync(990);
  expect(heard).toEqual([]);
  await vi.advanceTimersByTimeAsync(9000);
  expect(heard).toEqual(['(本)']);
  expect(player.paused).toBe(true);
  void speak('女');
  player.onerror!();
  await vi.advanceTimersByTimeAsync(9000);
  expect(heard).toEqual(['(本)', '(女)']);
  // After two of them there is no more waiting, until the app is opened again.
  void speak('学生');
  expect(heard).toEqual(['(本)', '(女)', '(学生)']);
  comesBack();
  starts = works;
  void speak('学生');
  expect(heard).toEqual(['(本)', '(女)', '(学生)', 'audio/xue2sheng0.mp3']);
});

it('ends one sound before the next, without falling back', async () => {
  const { hush, speak } = await open();
  starts = isSilent;
  const first = vi.fn();
  void speak('本').then(first);
  await vi.advanceTimersByTimeAsync(300);
  starts = works;
  void speak('女');
  await vi.advanceTimersByTimeAsync(900);
  expect(first).toHaveBeenCalled();
  expect(heard).toEqual(['audio/nv3.mp3']);
  void speak('你好');
  expect(player.paused).toBe(true);
  void speak('本');
  hush();
  await vi.advanceTimersByTimeAsync(9000);
  expect(heard).toEqual(['audio/nv3.mp3', '(你好)', 'audio/ben3.mp3']);
});

it('goes on once when the phone stops a recording', async () => {
  const { speak } = await open();
  const over = vi.fn();
  void speak('本').then(over);
  const interrupted = () => {
    player.paused = true;
    player.onpause!();
  };
  interrupted();
  expect(player.play).toHaveBeenCalledTimes(2);
  interrupted();
  expect(player.play).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(4000);
  expect(over).toHaveBeenCalled();
  expect(heard).not.toContain('(本)');
});

it('says recorded words on a phone without a Chinese voice', async () => {
  const { canSay, canSpeak, speak } = await open([]);
  expect([canSpeak(), canSay('本'), canSay('你好')]).toEqual([false, true, false]);
  await speak('你好');
  void speak('本');
  expect(heard).toEqual(['audio/ben3.mp3']);
});

it('has a round in memory before it is needed', async () => {
  const { loadRecordings, speak } = await open();
  const asked: string[] = [];
  vi.stubGlobal('fetch', async (address: string) => {
    asked.push(address);
    if (address.includes('nv3')) throw new TypeError('No connection');
    return { ok: true, blob: async () => new Blob(['sound']) };
  });
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:ben3');
  loadRecordings(['本', '女', '本', '你好']);
  await vi.advanceTimersByTimeAsync(0);
  expect(asked).toEqual(['audio/ben3.mp3', 'audio/nv3.mp3']);
  // The next round asks again for the one that did not come.
  loadRecordings(['本', '女']);
  expect(asked).toEqual(['audio/ben3.mp3', 'audio/nv3.mp3', 'audio/nv3.mp3']);
  void speak('本');
  void speak('女');
  expect(heard).toEqual(['blob:ben3', 'audio/nv3.mp3']);
});
