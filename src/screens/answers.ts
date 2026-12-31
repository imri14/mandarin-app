import { big, written } from '../characters';
import picturesJson from '../data/pictures.json';
import { differenceOf } from '../lib/alike';
import { exampleFor } from '../lib/examples';
import type { Question } from '../lib/questions';
import { speak, tell } from '../lib/speech';
import { state } from '../lib/store';
import type { Answer, Word } from '../lib/types';
import { choicesFor, type CheckResult } from '../lib/wordCheck';
import { showMeanings } from '../lib/words';
import { LOOKED_UP } from '../meaning';
import { tilePinyin } from '../reading';
import { paced } from '../speed';
import { linger } from '../stage';
import { button, h, icon, mixed, only, py, rightLine, speakerButton, zh, type Child } from '../ui';

const PICTURES: Record<string, string> = picturesJson;
/** Half of the words can be seen. The others have none, because a picture that has to be guessed is no help. */
export const picture = (word: Word): HTMLElement | null =>
  PICTURES[word.hanzi] ? h('span', { class: 'picture', 'aria-hidden': 'true' }, PICTURES[word.hanzi]!) : null;

/** Everything about one word, with its sound. The characters are written stroke by stroke. */
export function card(word: Word, ask: string, twin?: Word): HTMLElement {
  void tell(word.hanzi);
  const drawn = written(word.hanzi);
  return h(
    'section',
    { class: 'prompt card' },
    h('p', { class: 'ask' }, ask),
    picture(word),
    drawn.word,
    h('div', { class: 'spoken' }, py(word.pinyin, 'under', word.hanzi), speakerButton(word.hanzi), drawn.pace),
    h('p', { class: 'text' }, showMeanings(word)),
    differenceBox(word),
    twin && h('p', { class: 'muted' }, zh(twin.hanzi), ' ', py(twin.pinyin, '', twin.hanzi), ' is right too.'),
  );
}

/** When this word is right, and when another one with the same English is. */
export function differenceBox(word: Word, other?: Word): HTMLElement | null {
  const found = differenceOf(state, word, other);
  return found && h('div', { class: 'difference' },
    h('p', { class: 'muted' }, `Words for “${found.english}”`),
    ...found.rows.map((row) => h('p', { class: row.word === word ? 'this' : '' }, h('span', {}, zh(row.word.hanzi), ' ', py(row.word.pinyin, '', row.word.hanzi)), h('span', {}, ...mixed(row.use)))));
}

/** A sentence that people really say with the word, which is marked in it. None if it has other words that are not known. */
export function exampleRow(word: Word, rate?: () => number | undefined): HTMLElement | null {
  const line = exampleFor(state, word);
  if (!line) return null;
  const from = line.hanzi.indexOf(word.hanzi);
  const marked = (at: number) => at >= from && at < from + word.hanzi.length;
  return h('div', { class: 'example' },
    h('div', {}, zh(line.hanzi, '', { marked }), py(line.pinyin, '', line.hanzi), h('span', { class: 'muted' }, line.english)),
    speakerButton(line.hanzi, '', rate));
}

/** A word in characters only, with four meanings to tap. `lookedUp` says that they tapped the word to see its meaning before they chose. */
export function meaningChoices(word: Word, words: Word[], answered: (choice: Word, helped: boolean, lookedUp: boolean) => void) {
  let helped = false;
  let lookedUp = false;
  const ask = h('p', { class: 'ask' }, 'What does it mean?');
  const help = h('div', { class: 'help' });
  const showPinyin = () => help.replaceChildren(...only([py(word.pinyin, 'under', word.hanzi), speakerButton(word.hanzi)]));
  help.append(button('Show pinyin', () => {
    helped = true;
    showPinyin();
  }, 'small'));
  const options = choicesFor(word, words).map((o) => ({ word: o, element: button(showMeanings(o), () => answered(o, helped, lookedUp)) }));
  const prompt = h('section', { class: 'prompt' }, ask, big(word.hanzi), help);
  prompt.addEventListener(LOOKED_UP, () => (lookedUp = true));
  return {
    prompt,
    options: options.map((o) => o.element),
    /** Shows which one is right, and says the word. Ends when the voice does. */
    reveal(choice: Word | null): Promise<void> {
      for (const { word: o, element } of options) {
        element.disabled = true;
        element.className = o === word ? 'right' : o === choice ? 'wrong' : '';
      }
      showPinyin();
      if (choice === word) ask.replaceWith(rightLine());
      return tell(word.hanzi);
    },
  };
}

/**
 * A new word. A learner who knows it picks the meaning. Everyone else sees the card at once,
 * because guessing first makes a new word harder to remember.
 */
export function newWord(word: Word, words: Word[], failed: boolean, known: (result: CheckResult) => void, taught: () => void): HTMLElement {
  const view = h('div', { class: 'tap' });
  const teach = (title = 'New word. Say it three times') => {
    view.replaceChildren(...only([card(word, title), exampleRow(word), button('Next', taught, 'primary next')]));
    view.querySelector<HTMLElement>('.next')!.focus({ preventScroll: true });
  };
  const check = () => {
    const { prompt, options, reveal } = meaningChoices(word, words, (choice, helped, lookedUp) => {
      if (choice !== word) return teach('Not right. This is what it means');
      if (lookedUp) return teach();
      linger(view, () => known(helped ? 'reading' : 'known'), { voice: reveal(choice), said: word.hanzi });
    });
    view.replaceChildren(prompt, h('div', { class: 'answer options' }, ...options));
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
export function sayIt({ ask, word, text }: Question, twin: Word | undefined, answer: (gotIt: boolean) => void): HTMLElement {
  const view = h('div', { class: 'tap' });
  view.append(
    h('section', { class: 'prompt' }, h('p', { class: 'ask' }, ask), picture(word!), h('p', { class: 'text' }, text)),
    button('Show it', () => {
      view.replaceChildren(
        card(word!, 'Did you say this?', twin),
        h('div', { class: 'row halves' }, button('No', () => answer(false)), button('Yes', () => answer(true), 'primary')),
      );
    }, 'primary'),
  );
  return view;
}

/** How the voice moves in each tone. */
const CONTOURS = ['M4 7h16', 'M4.5 18.5C11 17.5 16 12.5 19.5 5.5', 'M4 9.5c2.5 11 9 13 16-3', 'M4.5 5.5c6 1.5 11.5 6 15 13'];

/** Four tones to tap. */
export function toneButtons(q: Question, choice: (pinyin: string, ...inside: Child[]) => HTMLElement): HTMLElement {
  void speak(q.sayFirst!, { rate: paced() });
  return h('div', { class: 'tone-choices' }, ...q.tones!.map((pinyin, i) => choice(pinyin, icon(CONTOURS[i]!), py(pinyin), h('span', { class: 'muted' }, `Tone ${i + 1}`))));
}

/** Words to tap into the right order. The sentence is said aloud before they appear. */
export function tileBoard(q: Question, submit: (hanzi: string) => void): HTMLElement {
  const { tiles } = q.sentence!;
  const view = h('div', { class: 'tap' });
  const chosen: Answer[] = [];
  const line = h('div', { class: 'line', 'aria-live': 'polite' });
  const bank = h('div', { class: 'tiles' });
  const check = button('Check', () => submit(chosen.map((t) => t.hanzi).join('')), 'primary');
  const pinyin = tilePinyin();
  const tile = (t: Answer, tap: () => void) => h('button', { type: 'button', onclick: tap }, zh(t.hanzi), pinyin.of(t));
  // These stay in their places, so that fast taps on several of them all count.
  const free = tiles.map((t) => tile(t, () => {
    chosen.push(t);
    draw();
  }));
  bank.append(...free);
  const draw = () => {
    line.replaceChildren(
      ...(chosen.length
        ? chosen.map((t) => tile(t, () => {
            chosen.splice(chosen.indexOf(t), 1);
            draw();
          }))
        : [h('span', { class: 'muted' }, 'Tap the words in order')]),
    );
    for (const [i, b] of free.entries()) {
      b.disabled = chosen.includes(tiles[i]!);
      b.classList.toggle('used', b.disabled);
    }
    check.disabled = !chosen.length;
  };
  draw();
  const start = h('p', { class: 'muted center' }, q.chat ? 'Say it out loud first.' : 'Say the whole sentence out loud first.');
  const answers = [line, bank, pinyin.button(), h('div', { class: 'row halves send' }, button('I don’t know', () => submit('?'), 'quiet'), check)];
  view.append(start, button('I’ve said it', () => view.replaceChildren(...only(answers)), 'primary'));
  return view;
}
