import { go, leave, startSession } from '../app';
import { readyToDraw } from '../characters';
import { closing, credit, todayText } from '../flow';
import { CHECK_ROUND, wordsToCheck } from '../lib/goals';
import { dayRecord } from '../lib/plan';
import { buildWordSession } from '../lib/scheduler';
import { canSpeak } from '../lib/speech';
import { save, state } from '../lib/store';
import type { Word } from '../lib/types';
import { checkedProgress, inLessonOrder, type CheckResult } from '../lib/wordCheck';
import { activeWords, showMeanings } from '../lib/words';
import { paint } from '../look';
import { linger, stage, wait } from '../stage';
import { askToStop, button, foldOut, h, plural, wordRow } from '../ui';
import { meaningChoices } from './answers';

/** Drawings of the characters are loaded this many words ahead, and the first word waits this long for them. */
const AHEAD = 6;
const PATIENCE = 400;
/** One tap per word takes about four seconds. */
const WORDS_A_MINUTE = 15;
/** This much of a round has to be done for the step of the day. */
const ENOUGH = 0.7;

type Found = Record<CheckResult, Word[]>;

/** One tap per word, so that nothing known is taught again. */
export function wordCheckScreen(): HTMLElement {
  const all = inLessonOrder(state, wordsToCheck(state, todayText()));
  const queue = all.slice(0, CHECK_ROUND);
  const total = queue.length;
  const found: Found = { known: [], reading: [], study: [] };
  const answered = () => found.known.length + found.reading.length + found.study.length;
  const { view, progress, show } = stage(stop);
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

  const drawAhead = () => readyToDraw(queue.slice(0, AHEAD).map((w) => w.hanzi));

  function next(): void {
    const word = queue.shift();
    void drawAhead();
    if (word) check(word);
    else finish();
  }

  function check(word: Word): void {
    const answer = (choice: Word | null, helped = false) => {
      const right = choice === word;
      const result: CheckResult = !right ? 'study' : helped ? 'reading' : 'known';
      const today = todayText();
      found[result].push(word);
      state.progress[word.id] = checkedProgress(result, today);
      const day = dayRecord(state, today);
      day.answered++;
      if (right) day.correct++;
      save();
      progress(answered(), total);

      const voice = reveal(choice);
      if (right) return void linger(body, next, { voice, said: word.hanzi });
      const nextButton = button('Next', next, 'primary next');
      dontKnow.replaceWith(h('p', { class: 'visually-hidden', role: 'status' }, `The answer is ${showMeanings(word)}`), nextButton);
      nextButton.focus({ preventScroll: true });
    };

    const { prompt, options, reveal } = meaningChoices(word, activeWords(state), answer);
    const dontKnow = button('I don’t know', () => answer(null), 'quiet');
    const body = h('div', { class: 'tap' }, prompt, h('div', { class: 'answer options' }, ...options, dontKnow));
    show(body);
  }

  void Promise.race([drawAhead(), wait(PATIENCE)]).then(() => view.isConnected && next());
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
