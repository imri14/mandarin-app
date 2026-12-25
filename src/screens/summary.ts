import { closing, todayText } from '../flow';
import { stepsFor } from '../lib/goals';
import type { Feedback, Question } from '../lib/questions';
import type { Outcome, Pick } from '../lib/scheduler';
import { canSpeak } from '../lib/speech';
import { state } from '../lib/store';
import type { Part, Word } from '../lib/types';
import { showMeanings } from '../lib/words';
import { foldOut, h, plural, py, speakerButton, wordRow, zh } from '../ui';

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
      pinyin && py(pinyin),
      h('span', { class: 'muted' }, english ?? text ?? ''),
      h('span', { class: 'note bad' }, typed === '?' ? 'You skipped it' : `You ${ANSWERED[input] ?? 'wrote'}: ${typed}`),
    ),
    speakerButton(say),
  );
}

/** How many of the weak words went right both times. */
function weakResult(results: Result[]): string {
  const words = new Set(results.map((r) => r.itemId));
  const missed = new Set(results.filter((r) => r.outcome !== 'correct').map((r) => r.itemId));
  const right = words.size - missed.size;
  return missed.size ? `${right} of your ${words.size} weak words went well. The others come back tomorrow.` : `All ${words.size} weak words went well.`;
}

/** The end of a round, with the mistakes and the new words folded away. */
export function summaryView(results: Result[], taught: Word[], part: Part): HTMLElement {
  const missed = results.filter((r) => r.outcome !== 'correct');
  const right = results.filter((r) => r.outcome !== 'wrong').length;
  const name = stepsFor(state, todayText(), canSpeak()).find((s) => s.part === part)?.title;
  const score = [taught.length && plural(taught.length, 'new word'), results.length && `${right} of ${results.length} right`].filter(Boolean).join(', ');
  return closing(
    part,
    part === 'weak' ? weakResult(results) : name && !taught.length ? `${name}: ${score}` : score,
    [
      missed.length > 0 && foldOut('Your mistakes',
        h('ul', { class: 'words' }, ...missed.map(resultRow))),
      taught.length > 0 && foldOut('Your new words', h('ul', { class: 'words' }, ...taught.map((w) => wordRow(w.hanzi, w.pinyin, showMeanings(w))))),
    ],
    right < results.length / 2,
  );
}
