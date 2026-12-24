import { closing, todayText } from '../flow';
import { stepsFor } from '../lib/goals';
import type { Feedback, Question } from '../lib/questions';
import type { Outcome, Pick } from '../lib/scheduler';
import { canSpeak } from '../lib/speech';
import { state } from '../lib/store';
import type { Part, Word } from '../lib/types';
import { showMeanings } from '../lib/words';
import { button, foldOut, h, plural, py, speakerButton, wordRow, zh } from '../ui';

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

export const ANSWERED: Partial<Record<Question['input'], string>> = { choice: 'chose', options: 'chose', tiles: 'built', tones: 'tapped' };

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
      h('span', { class: 'note bad' }, typed === '?' ? 'You skipped it' : `You ${ANSWERED[input] ?? 'typed'}: ${typed}`),
    ),
    speakerButton(say),
  );
}

/** The end of a round, with the mistakes and the new words folded away. */
export function summaryView(results: Result[], taught: Word[], part: Part, retry: (picks: Pick[]) => void): HTMLElement {
  const missed = results.filter((r) => r.outcome !== 'correct');
  const right = results.filter((r) => r.outcome !== 'wrong').length;
  // The tones by ear are random, so there is nothing to repeat.
  const again: Pick[] = missed.filter((r) => r.mode !== 'tones').map(({ mode, itemId }) => ({ mode, itemId }));
  const name = stepsFor(state, todayText(), canSpeak()).find((s) => s.part === part)?.title;
  const score = [taught.length && plural(taught.length, 'new word'), results.length && `${right} of ${results.length} right`].filter(Boolean).join(', ');
  return closing(
    part,
    name && !taught.length ? `${name}: ${score}` : score,
    [
      missed.length > 0 && foldOut('Your mistakes',
        h('ul', { class: 'words' }, ...missed.map(resultRow)),
        again.length > 0 && button('Practise these again', () => retry(again), 'wide')),
      taught.length > 0 && foldOut('Your new words', h('ul', { class: 'words' }, ...taught.map((w) => wordRow(w.hanzi, w.pinyin, showMeanings(w))))),
    ],
    right < results.length / 2,
  );
}
