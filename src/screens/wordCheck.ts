import { go, leave, startSession } from '../app';
import { closing, credit, todayText } from '../flow';
import { CHECK_ROUND, wordsToCheck } from '../lib/goals';
import { dayRecord } from '../lib/plan';
import { buildWordSession } from '../lib/scheduler';
import { canSpeak } from '../lib/speech';
import { save, state } from '../lib/store';
import type { Word } from '../lib/types';
import { checkedProgress, choicesFor, inLessonOrder, type CheckResult } from '../lib/wordCheck';
import { showMeanings } from '../lib/words';
import { paint } from '../look';
import { askToStop, big, button, closeButton, foldOut, h, plural, py, speakerButton, wordRow } from '../ui';

/** How long a right answer stays on the screen. */
const PAUSE = 500;
/** One tap per word takes about four seconds. */
const WORDS_A_MINUTE = 15;
/** This much of a round has to be done for the step of the day. */
const ENOUGH = 0.7;

type Found = Record<CheckResult, Word[]>;

/** One tap per word, so that nothing known is taught again. */
export function wordCheckScreen(): HTMLElement {
  const view = h('div', { class: 'work' });
  const all = inLessonOrder(state, wordsToCheck(state, todayText()));
  const queue = all.slice(0, CHECK_ROUND);
  const total = queue.length;
  const found: Found = { known: [], reading: [], study: [] };
  const answered = () => found.known.length + found.reading.length + found.study.length;
  paint('blue');

  /** The length differs a lot, so this step counts its real minutes. */
  function countMinutes(): void {
    const day = dayRecord(state, todayText());
    day.minutes = (day.minutes ?? 0) + Math.round(answered() / WORDS_A_MINUTE);
    save();
  }
  /** Every answer is saved, so leaving needs no question until most of the round is done. */
  function stop(): void {
    if (answered() >= total * ENOUGH) return askToStop('You have done most of this round, so it counts.', finish);
    if (answered()) countMinutes();
    leave();
  }
  function finish(): void {
    if (!answered()) return go('today');
    countMinutes();
    credit('check');
    view.replaceWith(results(found));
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
    view.replaceChildren(
      h('header', { class: 'bar' }, closeButton(stop), h('progress', { max: total, value: answered(), 'aria-label': 'Words checked' }), h('span', { class: 'count' }, `${answered() + 1} of ${total}`)),
      h('div', { class: 'tap' },
        h('section', { class: 'prompt' }, h('p', { class: 'ask' }, 'What does it mean?'), big(word.hanzi), pinyin),
        h('div', { class: 'options' }, ...options.map(({ element }) => element), dontKnow)),
    );
    scrollTo(0, 0);
  }

  queueMicrotask(next);
  return view;
}

const rows = (words: Word[]): HTMLElement => h('ul', { class: 'words' }, ...words.map((w) => wordRow(w.hanzi, w.pinyin, showMeanings(w))));

function results({ known, reading, study }: Found): HTMLElement {
  const practise = [...study, ...reading];
  return closing(
    'check',
    `You know ${known.length} of ${known.length + practise.length}`,
    [
      practise.length > 0 && foldOut(`${plural(practise.length, 'word')} to learn`,
        study.length > 0 && rows(study),
        reading.length > 0 && h('h2', {}, 'You knew these with the pinyin'),
        reading.length > 0 && rows(reading),
        button('Practise these', () => startSession(buildWordSession(state, practise, todayText(), canSpeak())), 'wide')),
    ],
  );
}
