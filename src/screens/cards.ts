import { go, leave, startSession } from '../app';
import { big, readyToDraw } from '../characters';
import { closing, credit, todayText } from '../flow';
import { almostKnown, cardsNow, met, SET, studied, studyNow, withoutCard } from '../lib/cards';
import { shuffle } from '../lib/random';
import { loadSounds, soundsOf } from '../lib/recordings';
import { hush, speak } from '../lib/speech';
import { save, state } from '../lib/store';
import type { Word } from '../lib/types';
import { showMeanings } from '../lib/words';
import { lookOf, paint } from '../look';
import { closeMeaning } from '../meaning';
import { stage, wait } from '../stage';
import { button, foldOut, h, only, plural, py, speakerButton, wordRow } from '../ui';
import { differenceBox, exampleRow, picture } from './answers';

/** A card that is not known yet comes back after this many others. */
const AGAIN_AFTER = 3;
/** A card is moved this far to answer with it, and it flies away in this time. */
const FAR = 80;
const FLY = 180;
/** The first card waits this long for the drawings of its characters. */
const PATIENCE = 400;

/** New words. */
export function cardsScreen(): HTMLElement {
  const today = todayText();
  const words = cardsNow(state, today);
  return cards('cards', words, false, (word, known) => {
    if (known) met(state, word, today);
  }, () => {
    const more = cardsNow(state, today).length;
    return closing('cards', `${plural(words.length, 'new word')} learned`, [listOf('Your new words', words)], false, [
      more ? button(`${more} more cards`, () => go('cards'), 'primary next') : button('Go over them again', () => go('study'), 'primary next'),
      button('Done', leave, 'quiet'),
    ]);
  });
}

/** Words that were met and are not known for sure. After the cards they can be written from memory, which is what proves them. */
export function studyScreen(): HTMLElement {
  const today = todayText();
  const words = studyNow(state, today);
  /** Those that did not come at once. */
  const hard = new Set<Word>();
  return cards('study', words, true, (word, known) => {
    if (!known) hard.add(word);
    studied(state, word, !hard.has(word), today);
  }, () => {
    const more = Math.min(SET, withoutCard(state, today).length);
    const knew = words.length - hard.size;
    return closing('study', `You knew ${knew} of ${words.length} at once`, [listOf('These words', words)], !knew, [
      button(`Now write ${words.length > 1 ? 'them' : 'it'} from memory`, () => startSession(shuffle(words).map((w) => ({ mode: 'fromEnglish', itemId: w.id })), 'extra', lookOf('study', today).colour), 'primary next'),
      h('div', { class: 'row halves' }, more > 0 && button(more > 1 ? `${more} more cards` : '1 more card', () => go('study'), 'quiet'), button('Done', leave, 'quiet')),
    ]);
  });
}

const listOf = (title: string, words: Word[]): HTMLElement =>
  foldOut(title, h('ul', { class: 'words' }, ...words.map((w) => wordRow(w.hanzi, w.pinyin, showMeanings(w)))));

/**
 * Flashcards. One side has the characters and the pinyin, the other what they mean. A card that is not known yet comes back,
 * until all of them are. With `turns`, words that are almost known are asked from their English.
 */
function cards(part: 'cards' | 'study', words: Word[], turns: boolean, answered: (word: Word, known: boolean) => void, end: () => HTMLElement): HTMLElement {
  if (!words.length) {
    queueMicrotask(() => go('today'));
    return h('div');
  }
  paint(lookOf(part, todayText()).colour);
  const queue = [...words];
  const { view, progress, show } = stage(leave);
  loadSounds(words.flatMap((w) => soundsOf(w.hanzi)));

  function next(): void {
    hush();
    progress(words.length - queue.length, words.length);
    const word = queue.shift();
    if (word) return show(flashcard(word, turns && almostKnown(state, word), (known) => {
      answered(word, known);
      save();
      if (!known) queue.splice(AGAIN_AFTER, 0, word);
      next();
    }));
    credit(part);
    view.replaceWith(end());
    scrollTo(0, 0);
  }

  void Promise.race([readyToDraw(words.map((w) => w.hanzi)), wait(PATIENCE)]).then(() => view.isConnected && next());
  return view;
}

/** One card. A tap turns it. After that a button says how it went, or the card is pushed to its side. */
function flashcard(word: Word, fromEnglish: boolean, answer: (known: boolean) => void): HTMLElement {
  let turned = false;
  let gone = false;
  const chinese = [big(word.hanzi), h('div', { class: 'spoken' }, py(word.pinyin, 'under', word.hanzi), speakerButton(word.hanzi))];
  const meaning = [picture(word), h('p', { class: 'text' }, showMeanings(word))];
  const front = h('section', { class: 'side' }, ...only(fromEnglish ? meaning : chinese), h('p', { class: 'muted' }, fromEnglish ? 'Say it in Chinese, then tap' : 'Tap to see what it means'));
  const back = h('section', { class: 'side', inert: true }, ...only([...(fromEnglish ? chinese : meaning), differenceBox(word), exampleRow(word)]));
  const card = h('div', { class: 'flashcard' }, h('div', { class: 'sides' }, front, back));

  // On this side a tap on a word turns the card, too. It does not give the answer away.
  for (const part of front.querySelectorAll('[data-word]')) part.removeAttribute('data-word');

  const send = (known: boolean) => {
    if (gone) return;
    gone = true;
    closeMeaning();
    card.style.transition = `transform ${FLY}ms ease-in`;
    card.style.transform = `translateX(${known ? 110 : -110}vw) rotate(${known ? 14 : -14}deg)`;
    void wait(FLY).then(() => card.isConnected && answer(known));
  };
  const buttons = h('div', { class: 'row halves' }, button('Not yet', () => send(false)), button('Got it', () => send(true), 'primary'));
  const turnIt = button('Turn the card', () => turn(), 'primary');
  const turn = () => {
    if (gone) return;
    turned = !turned;
    card.classList.toggle('turned', turned);
    front.inert = turned;
    back.inert = !turned;
    if (turned) void speak(word.hanzi);
    if (turnIt.isConnected) turnIt.replaceWith(buttons);
  };

  /** Where the finger went down, and how far it has moved since. */
  let from: { x: number; id: number } | null = null;
  let moved = 0;
  const lean = (to: number) => {
    card.style.transform = to ? `translateX(${to}px) rotate(${to / 25}deg)` : '';
    card.classList.toggle('yes', to > FAR);
    card.classList.toggle('no', to < -FAR);
  };
  card.addEventListener('pointerdown', (e) => {
    moved = 0;
    if (gone || (e.target as Element).closest('button')) return;
    from = { x: e.clientX, id: e.pointerId };
  });
  card.addEventListener('pointermove', (e) => {
    if (from?.id !== e.pointerId) return;
    moved = e.clientX - from.x;
    if (Math.abs(moved) < 8) return;
    card.setPointerCapture(e.pointerId);
    card.classList.add('held');
    // Before the other side was seen there is nothing to say about the card, so it hardly moves.
    lean(buttons.isConnected ? moved : moved / 6);
  });
  const drop = (e: PointerEvent) => {
    if (from?.id !== e.pointerId) return;
    from = null;
    card.classList.remove('held');
    if (e.type === 'pointerup' && buttons.isConnected && Math.abs(moved) > FAR) return send(moved > 0);
    lean(0);
  };
  card.addEventListener('pointerup', drop);
  card.addEventListener('pointercancel', drop);
  card.addEventListener('click', (e) => {
    if (Math.abs(moved) < 8 && !(e.target as Element).closest('button')) turn();
  });

  if (!fromEnglish) void speak(word.hanzi);
  return h('div', { class: 'tap' }, card, h('div', { class: 'answer' }, turnIt));
}
