import { go, startSession } from '../app';
import { credit, todayText, whatNext } from '../flow';
import { wordsToCheck } from '../lib/goals';
import { dayRecord } from '../lib/plan';
import { buildWordSession } from '../lib/scheduler';
import { canSpeak } from '../lib/speech';
import { save, state } from '../lib/store';
import type { Word } from '../lib/types';
import { checkedProgress, choicesFor, inLessonOrder, wordsAt, type CheckResult } from '../lib/wordCheck';
import { showMeanings } from '../lib/words';
import { button, foldOut, h, icon, py, speakerButton, zh } from '../ui';
import { showLevel } from './library';

/** How long a right answer stays on the screen. */
const PAUSE = 500;
/** One tap per word takes about four seconds. */
const WORDS_A_MINUTE = 15;

type Found = Record<CheckResult, Word[]>;

export function wordCheckScreen(): HTMLElement {
  const view = h('div', { class: 'quiz' });
  const queue = inLessonOrder(state, wordsToCheck(state, todayText()));
  const total = queue.length;
  const found: Found = { known: [], reading: [], study: [] };
  const answered = () => found.known.length + found.reading.length + found.study.length;

  function finish(): void {
    if (!answered()) return go('today');
    // The length differs a lot, so this part counts its real minutes.
    const day = dayRecord(state, todayText());
    day.minutes = (day.minutes ?? 0) + Math.round(answered() / WORDS_A_MINUTE);
    if (!queue.length) credit('check');
    save();
    view.replaceChildren(resultsView(found, total - answered()));
    scrollTo(0, 0);
  }

  function next(): void {
    const word = queue.shift();
    if (word) ask(word);
    else finish();
  }

  function ask(word: Word): void {
    let helped = false;
    const pinyin = h('div', { class: 'help' });
    const showPinyin = () => pinyin.replaceChildren(py(word.pinyin, 'under'), ...[speakerButton(word.hanzi)].filter((b) => b !== null));
    pinyin.append(
      button('Show pinyin', () => {
        helped = true;
        showPinyin();
      }, 'small'),
    );

    const answer = (choice: Word | null) => {
      const right = choice === word;
      const result: CheckResult = !right ? 'study' : helped ? 'reading' : 'known';
      const today = todayText();
      found[result].push(word);
      state.progress[word.id] = checkedProgress(result, today);
      const day = dayRecord(state, today);
      day.answered++;
      if (right) day.correct++;
      save();

      options.forEach(({ word: o, element }) => {
        element.disabled = true;
        element.className = o === word ? 'right' : o === choice ? 'wrong' : '';
      });
      if (right) {
        dontKnow.disabled = true;
        // This question may have been left in the meantime.
        setTimeout(() => dontKnow.isConnected && next(), PAUSE);
        return;
      }
      showPinyin();
      const nextButton = button('Next', next, 'primary next');
      dontKnow.replaceWith(h('p', { class: 'visually-hidden', role: 'status' }, `The answer is ${showMeanings(word)}`), nextButton);
      nextButton.focus({ preventScroll: true });
      nextButton.scrollIntoView({ block: 'nearest' });
    };

    const options = choicesFor(word, state.words).map((o) => ({ word: o, element: button(showMeanings(o), () => answer(o)) }));
    const dontKnow = button('I don’t know', () => answer(null), 'quiet');
    const long = word.hanzi.length > 6;
    view.replaceChildren(
      h(
        'header',
        { class: 'quiz-top' },
        h('button', { type: 'button', class: 'close', 'aria-label': 'Stop and see the results', onclick: finish }, icon('M6 6l12 12M18 6 6 18')),
        h('progress', { max: total, value: answered(), 'aria-label': 'Words checked' }),
        h('span', { class: 'muted count' }, `${answered() + 1}/${total}`),
      ),
      h('section', { class: 'prompt' }, h('p', { class: 'ask' }, 'What does it mean?'), zh(word.hanzi, long ? 'huge long' : 'huge'), pinyin),
      h('div', { class: 'options' }, ...options.map(({ element }) => element), dontKnow),
    );
    scrollTo(0, 0);
  }

  queueMicrotask(next);
  return view;
}

const rows = (words: Word[]): HTMLElement =>
  h(
    'ul',
    { class: 'words' },
    ...words.map((w) => h('li', { class: 'word' }, h('div', {}, zh(w.hanzi), py(w.pinyin), h('span', { class: 'muted' }, showMeanings(w))), speakerButton(w.hanzi))),
  );

function resultsView({ known, reading, study }: Found, left: number): HTMLElement {
  const practise = [...study, ...reading];
  const seeAll = () => {
    showLevel('all');
    go('library');
  };
  return h(
    'div',
    { class: 'summary' },
    h('h1', {}, left ? 'Word check so far' : 'Word check done'),
    h('p', { class: 'score' }, `${wordsAt(state, 'known').length} of ${state.words.length}`),
    h('p', { class: 'muted' }, `words you know.${known.length ? ' They come back in one to three weeks to make sure they stick.' : ''}`),
    left ? button(`Check the other ${left}`, () => go('check'), 'primary') : whatNext('check'),
    left > 0 && button('Later', () => go('today'), 'quiet'),
    practise.length > 0 &&
      button('Study the ones you missed', () =>
        startSession('Words to study', buildWordSession(state, practise, todayText(), canSpeak()))),
    study.length > 0 && h('section', {}, h('h2', {}, `To study: ${study.length}`), rows(study)),
    reading.length > 0 &&
      h('section', {}, h('h2', {}, `Only the characters to study: ${reading.length}`), h('p', { class: 'muted' }, 'You knew these once you saw the pinyin.'), rows(reading)),
    known.length > 0 && h('section', {}, foldOut(`Known at once: ${known.length}`, rows(known))),
    h('section', {}, button('See all words by lesson', seeAll)),
  );
}
