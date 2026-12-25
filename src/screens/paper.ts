import { go, leave } from '../app';
import { big, readyToDraw } from '../characters';
import { finish, noPaperButton, todayText } from '../flow';
import { fromMemory, saveWritten, wordsToWrite } from '../lib/paper';
import type { CharacterResult } from '../lib/reader/match';
import { save, state } from '../lib/store';
import type { Word } from '../lib/types';
import { showMeanings } from '../lib/words';
import { lookOf, paint } from '../look';
import { checkPhoto, prepareReader, type WordResult } from '../reader';
import { dropRest, keepRest, restOf } from '../rounds';
import { stage } from '../stage';
import { button, h, icon, ICONS, plural, py, speakerButton, zh, type Child } from '../ui';
import { card } from './answers';

/** A word that went well the last time. Its characters come only when they are asked for. */
function memoryCard(word: Word, looked: () => void): HTMLElement {
  const view = h('section', { class: 'prompt' },
    h('p', { class: 'ask' }, 'Write it on a new line, from memory'),
    h('p', { class: 'text' }, showMeanings(word)),
    h('div', { class: 'spoken' }, py(word.pinyin, 'under'), speakerButton(word.hanzi)),
    h('div', { class: 'help' }, button('Show it', () => {
      looked();
      view.replaceWith(card(word, 'Write it on paper, on a new line'));
    }, 'small')));
  return view;
}

const list = (chars: string[]): Child[] => chars.flatMap((c, i) => [i > 0 && (i === chars.length - 1 ? ' and ' : ', '), zh(c)]);
/** What the app says about a word on the photo. */
function remark({ verdict, characters }: WordResult): Child[] {
  const of = (v: CharacterResult['verdict']) => characters.filter((c) => c.verdict === v);
  if (verdict === 'right') return ['I can read it'];
  if (verdict === 'missing') return ['I can’t find it on the photo'];
  if (verdict === 'unsure') return ['I can’t read ', ...list(of('unsure').map((c) => c.char)), ' well enough to say'];
  return of('wrong').flatMap(({ char, read }, i) => [i > 0 && ', ', 'Your ', zh(char), ' looks like ', zh(read!)]);
}

/** What was written, and next to it how it should look. If they differ, that is written once more, and again with a tap. */
function resultRow(result: WordResult): HTMLElement {
  const { word, verdict, picture } = result;
  picture?.setAttribute('role', 'img');
  picture?.setAttribute('aria-label', `Your ${word}`);
  return h('li', { class: `written ${verdict}` },
    h('p', {}, verdict === 'right' && icon(ICONS.check), h('span', {}, ...remark(result))),
    // Three or more characters need the whole width for each of the two.
    h('div', { class: [...word].length > 2 && 'stacked' }, picture, big(word, verdict !== 'right')));
}

/**
 * Some words to write by hand, one card after the other, and then a photo of the page. The app reads it and says
 * which words can be read, and what the others look like.
 */
export function paperScreen(): HTMLElement {
  const today = todayText();
  const rest = restOf('paper', today);
  const words = rest ? rest.taught.flatMap((id) => state.words.find((w) => w.id === id) ?? []) : wordsToWrite(state, today);
  if (!words.length) {
    queueMicrotask(() => go('today'));
    return h('div');
  }
  paint(lookOf('paper', today).colour);
  const total = words.length + 1;
  const { view, progress, show } = stage(leave);
  const page = (at: number, ...content: Child[]): void => {
    progress(at, total);
    show(h('div', { class: 'tap' }, ...content));
  };
  const onward = (...buttons: Child[]) => h('div', { class: 'onward' }, ...buttons);
  /** Words that were shown today do not count as written from memory. */
  const looked = new Set(rest?.queue.map((q) => q.pick.itemId));
  const keep = (at: number) =>
    keepRest('paper', today, {
      queue: [...looked].map((itemId) => ({ pick: { mode: 'new', itemId }, retry: 0 })),
      total, finished: at, results: [], taught: words.map((w) => w.id),
    });
  void readyToDraw(words.map((w) => w.hanzi));
  // It takes a few seconds, and there is time for it now.
  prepareReader().catch(() => {});

  const end = (line: string): void => {
    dropRest('paper', today);
    finish('paper', line);
  };

  function open(at: number): void {
    const word = words[at];
    if (at) keep(at);
    if (!word) return askForPhoto();
    const memory = fromMemory(state, word) && !looked.has(word.id);
    page(at, memory ? memoryCard(word, () => looked.add(word.id)) : card(word, 'Write it on paper, on a new line'), h('div', { class: 'onward' }, button('Next', () => open(at + 1), 'primary next'), noPaperButton()));
  }

  /** The phone asks whether to take a new photo or to choose one. */
  function photoButton(label: string, cls: string): HTMLElement {
    const input = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: () => {
      const photo = input.files?.[0];
      input.value = '';
      if (photo) void look(photo);
    } });
    return h('div', {}, button(label, () => input.click(), cls), input);
  }

  function askForPhoto(problem?: string): void {
    page(words.length,
      h('h1', {}, 'Now a photo of your page'),
      problem ? h('p', { class: 'notice bad', role: 'alert' }, problem) : h('p', { class: 'muted' }, 'One word on each line, in this order. Hold the phone right above the page, close and with good light.'),
      h('ol', { class: 'cover' }, ...words.map((w) => h('li', {}, h('div', {}, py(w.pinyin), ' ', h('span', { class: 'muted' }, showMeanings(w)))))),
      onward(photoButton('Take a photo', 'primary next')));
  }

  async function look(photo: File): Promise<void> {
    page(words.length, h('section', { class: 'prompt', role: 'status' },
      h('div', { class: 'reading', 'aria-hidden': 'true' }, icon(ICONS.pen)),
      h('p', { class: 'text long' }, 'Reading your page'),
      h('p', { class: 'muted' }, 'This takes a few seconds. The photo stays on your phone.')));
    try {
      await prepareReader();
    } catch {
      return view.isConnected ? compare() : undefined;
    }
    try {
      const results = await checkPhoto(photo, words.map((w) => w.hanzi));
      if (view.isConnected) showResults(results);
    } catch {
      if (view.isConnected) askForPhoto('This photo could not be opened. Please take another one.');
    }
  }

  function showResults(results: WordResult[]): void {
    const right = results.filter((r) => r.verdict === 'right').length;
    const unread = results.filter((r) => r.verdict === 'missing' || r.verdict === 'unsure').length;
    /** Then the photo is the problem, and not the writing. */
    const unclear = unread > words.length / 2;
    const done = () => {
      results.forEach(({ verdict }, i) => {
        if (verdict === 'right' || verdict === 'wrong') saveWritten(state, words[i]!, today, verdict === 'right', looked.has(words[i]!.id));
      });
      save();
      end(`${right} of ${plural(words.length, 'word')} on paper can be read.`);
    };
    const all = right === words.length;
    page(total,
      h('h1', {}, unclear ? 'I can’t read this photo well' : all ? `I can read all ${words.length} words` : `I can read ${right} of ${words.length} words`),
      h('p', { class: 'muted' }, unclear ? 'Come closer, hold the phone right above the page, and turn on a light.' : 'Compare yours with the right ones. I may miss a small stroke.'),
      h('ul', { class: 'pages' }, ...results.map(resultRow)),
      unclear
        ? onward(photoButton('Take another photo', 'primary next'), button('Go on without it', done, 'quiet'))
        : onward(!all && photoButton('Take another photo', 'quiet'), button('Done', done, 'primary next')));
  }

  /** Without the part that reads, the learner compares. */
  function compare(): void {
    page(total,
      h('h1', {}, 'Compare your page'),
      h('p', { class: 'muted' }, 'The part that reads photos is not on this phone yet. It loads by itself over Wi-Fi.'),
      h('ul', { class: 'pages' }, ...words.map((w) => h('li', { class: 'written' }, h('p', {}, py(w.pinyin)), h('div', {}, big(w.hanzi))))),
      onward(button('Done', () => end('Your page is done.'), 'primary next')));
  }

  open(Math.min(rest?.finished ?? 0, words.length));
  return view;
}
