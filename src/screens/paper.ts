import { go, leave } from '../app';
import { readyToDraw } from '../characters';
import { finish, noPaperButton, todayText } from '../flow';
import { fromMemory, wordsToWrite } from '../lib/paper';
import { state } from '../lib/store';
import type { Word } from '../lib/types';
import { showMeanings } from '../lib/words';
import { lookOf, paint } from '../look';
import { dropRest, keepRest, restOf } from '../rounds';
import { stage } from '../stage';
import { button, h, py, speakerButton, type Child } from '../ui';
import { card } from './answers';
import { canBeRead, photoPage, savePage } from './photo';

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
  /** Words that were shown today do not count as written from memory. */
  const looked = new Set(rest?.queue.map((q) => q.pick.itemId));
  const keep = (at: number) =>
    keepRest('paper', today, {
      queue: [...looked].map((itemId) => ({ pick: { mode: 'new', itemId }, retry: 0 })),
      total, finished: at, results: [], taught: words.map((w) => w.id),
    });
  void readyToDraw(words.map((w) => w.hanzi));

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

  const askForPhoto = photoPage({
    words,
    show: (last, ...content) => page(last ? total : words.length, ...content),
    done(results) {
      if (results) savePage(words, results, today, (w) => looked.has(w.id));
      end(results ? canBeRead(results) : 'Your page is done.');
    },
  });

  open(Math.min(rest?.finished ?? 0, words.length));
  return view;
}
