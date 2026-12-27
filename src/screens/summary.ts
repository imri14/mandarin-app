import { closing, todayText } from '../flow';
import { stepsFor } from '../lib/goals';
import type { Feedback, Question } from '../lib/questions';
import type { Outcome, Pick } from '../lib/scheduler';
import { canSpeak } from '../lib/speech';
import { state } from '../lib/store';
import { dayTime } from '../lib/time';
import type { Part, Word } from '../lib/types';
import { levelOf } from '../lib/wordCheck';
import { showMeanings } from '../lib/words';
import { foldOut, h, mixed, plural, py, speakerButton, wordRow, zh } from '../ui';
import { wordMeter } from './meter';

/** One answer, as plain data, because an unfinished round is saved with its answers. */
export interface Result extends Pick {
  input: Question['input'];
  /** What was asked, if it was not Chinese. */
  text?: string | undefined;
  typed: string;
  outcome: Outcome;
  answer: Feedback['answer'];
  say: string;
}

export const ANSWERED: Partial<Record<Question['input'], string>> = { choice: 'chose', options: 'chose', tones: 'tapped' };

function resultRow({ input, text, typed, answer: { hanzi, pinyin, english }, say }: Result): HTMLElement {
  return h(
    'li',
    { class: 'word' },
    h(
      'div',
      {},
      hanzi && zh(hanzi),
      pinyin && py(pinyin, '', hanzi),
      h('span', { class: 'muted' }, english ?? text ?? ''),
      h('span', { class: 'note bad' }, ...mixed(typed === '?' ? 'You skipped it' : `You ${ANSWERED[input] ?? 'wrote'}: ${typed}`)),
    ),
    speakerButton(say),
  );
}

/** How many of the weak words went right both times. */
function weakResult(all: Result[]): string {
  const results = all.filter((r) => r.mode !== 'mixup');
  const words = new Set(results.map((r) => r.itemId));
  const missed = new Set(results.filter((r) => r.outcome !== 'correct').map((r) => r.itemId));
  const right = words.size - missed.size;
  return missed.size ? `${right} of your ${words.size} weak words went well. The others come back tomorrow.` : `All ${words.size} weak words went well.`;
}

const wordList = (words: Word[]): HTMLElement => h('ul', { class: 'words' }, ...words.map((w) => wordRow(w.hanzi, w.pinyin, showMeanings(w))));

/** How many of the known words are really known. */
function weeklyResult(asked: number, back: number): string {
  if (!back) return asked === 1 ? 'The word is really in.' : `All ${asked} words are really in.`;
  return `${asked - back} of ${plural(asked, 'word')} ${asked - back === 1 ? 'is' : 'are'} really in. ${back === 1 ? 'The other one goes' : `The other ${back} go`} back to practice.`;
}

/** The end of a round, with the mistakes and the new words folded away. */
export function summaryView(results: Result[], taught: Word[], part: Part): HTMLElement {
  const missed = results.filter((r) => r.outcome !== 'correct');
  const right = results.filter((r) => r.outcome !== 'wrong').length;
  const name = stepsFor(state, todayText(), canSpeak()).find((s) => s.part === part)?.title;
  const score = [taught.length && plural(taught.length, 'new word'), results.length && `${right} of ${results.length} right`].filter(Boolean).join(', ');
  const back = part === 'weekly' ? state.words.filter((w) => results.some((r) => r.itemId === w.id) && levelOf(state.progress[w.id]) !== 'known') : [];
  return closing(
    part,
    part === 'weekly' ? weeklyResult(results.length, back.length) : part === 'weak' ? weakResult(results) : part === 'free' ? `${score}. ${dayTime(state, todayText()).text}.` : name && !taught.length ? `${name}: ${score}` : score,
    [
      part === 'weekly' && h('section', { class: 'meters' }, wordMeter()),
      back.length > 0 && foldOut(`${plural(back.length, 'word')} back to practice`, wordList(back)),
      missed.length > 0 && foldOut('Your mistakes',
        h('ul', { class: 'words' }, ...missed.map(resultRow))),
      taught.length > 0 && foldOut('Your new words', wordList(taught)),
    ],
    right < results.length / 2,
  );
}
