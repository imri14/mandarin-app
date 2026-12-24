import type { Question } from '../lib/questions';
import { speak } from '../lib/speech';
import type { Answer, Word } from '../lib/types';
import { choicesFor, type CheckResult } from '../lib/wordCheck';
import { showMeanings } from '../lib/words';
import { button, h, py, speakerButton, zh } from '../ui';

const big = (hanzi: string) => zh(hanzi, hanzi.length > 6 ? 'huge long' : 'huge');
const only = <T>(...items: (T | null)[]): T[] => items.filter((x) => x !== null);

/** Everything about one word, with its sound. */
function card(word: Word, ask: string): HTMLElement {
  void speak(word.hanzi);
  return h(
    'section',
    { class: 'prompt card' },
    h('p', { class: 'ask' }, ask),
    big(word.hanzi),
    py(word.pinyin, 'under'),
    h('p', { class: 'text' }, showMeanings(word)),
    speakerButton(word.hanzi, 'large'),
  );
}

/**
 * A new word. A learner who knows it picks the meaning. Everyone else sees the card at once,
 * because guessing first makes a new word harder to remember.
 */
export function newWord(word: Word, words: Word[], failed: boolean, known: (result: CheckResult) => void, taught: () => void): HTMLElement {
  const view = h('div', { class: 'answer' });
  const teach = (title = 'New word') => {
    view.replaceChildren(card(word, title), h('p', { class: 'muted center' }, 'Say it out loud three times, like the voice.'), button('Next', taught, 'primary next'));
    view.querySelector<HTMLElement>('.next')!.focus({ preventScroll: true });
  };
  const check = () => {
    let helped = false;
    const help = h('div', { class: 'help' }, button('Show pinyin', () => {
      helped = true;
      help.replaceChildren(py(word.pinyin, 'under'), ...only(speakerButton(word.hanzi)));
    }, 'small'));
    const choose = (o: Word) => (o === word ? known(helped ? 'reading' : 'known') : teach('Not quite. This is what it means'));
    view.replaceChildren(
      h('section', { class: 'prompt' }, h('p', { class: 'ask' }, 'What does it mean?'), big(word.hanzi), help),
      h('div', { class: 'options' }, ...choicesFor(word, words).map((o) => button(showMeanings(o), () => choose(o)))),
    );
  };
  if (failed) {
    queueMicrotask(() => teach());
    return view;
  }
  view.append(
    h('section', { class: 'prompt' }, h('p', { class: 'ask' }, 'New word. Do you know it already?'), big(word.hanzi)),
    button('New to me', () => teach(), 'primary'),
    button('I know it', check),
  );
  return view;
}

/** Say it first, then see and hear it, and judge for yourself. */
export function sayIt(word: Word, answer: (gotIt: boolean) => void): HTMLElement {
  const view = h('div', { class: 'answer' });
  view.append(
    h('section', { class: 'prompt' }, h('p', { class: 'ask' }, 'Say it out loud in Chinese'), h('p', { class: 'text' }, showMeanings(word))),
    button('Show it', () => {
      view.replaceChildren(
        card(word, 'Was that it?'),
        h('div', { class: 'row halves' }, button('Not yet', () => answer(false)), button('Got it', () => answer(true), 'primary')),
      );
    }, 'primary'),
  );
  return view;
}

/** Four tones to tap. A right one moves on by itself. */
export function toneButtons(q: Question, submit: (pinyin: string) => void): HTMLElement {
  void speak(q.sayFirst!);
  return h(
    'div',
    { class: 'tone-choices' },
    ...q.tones!.map((pinyin, i) => h('button', { type: 'button', onclick: () => submit(pinyin) }, py(pinyin), h('span', { class: 'muted' }, `Tone ${i + 1}`))),
  );
}

/** Words to tap into the right order. The sentence is said aloud before they appear. */
export function tileBoard(q: Question, submit: (hanzi: string) => void): HTMLElement {
  const { tiles } = q.sentence!;
  const view = h('div', { class: 'answer' });
  const chosen: Answer[] = [];
  const line = h('div', { class: 'line', 'aria-live': 'polite' });
  const bank = h('div', { class: 'tiles' });
  const check = button('Check', () => submit(chosen.map((t) => t.hanzi).join('')), 'primary');
  const tile = (t: Answer, tap: () => void, used = false) =>
    h('button', { type: 'button', class: used ? 'used' : '', disabled: used, onclick: tap }, zh(t.hanzi), py(t.pinyin));
  const draw = () => {
    line.replaceChildren(
      ...(chosen.length
        ? chosen.map((t) => tile(t, () => {
            chosen.splice(chosen.indexOf(t), 1);
            draw();
          }))
        : [h('span', { class: 'muted' }, 'Tap the words in order')]),
    );
    bank.replaceChildren(...tiles.map((t) => tile(t, () => {
      chosen.push(t);
      draw();
    }, chosen.includes(t))));
    check.disabled = !chosen.length;
  };
  draw();
  view.append(
    h('p', { class: 'muted center' }, 'Say the whole sentence out loud first.'),
    button('I’ve said it', () => view.replaceChildren(line, bank, check, button('I don’t know', () => submit('?'), 'quiet')), 'primary'),
  );
  return view;
}
