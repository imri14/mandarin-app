import { go } from '../app';
import { whatNext } from '../flow';
import type { Feedback, Question } from '../lib/questions';
import type { Pick } from '../lib/scheduler';
import type { Part, Word } from '../lib/types';
import { showMeanings } from '../lib/words';
import { button, h, plural, py, speakerButton, zh } from '../ui';

export interface Result {
  question: Question;
  feedback: Feedback;
  typed: string;
}

function resultRow({ question, feedback, typed }: Result): HTMLElement {
  const { hanzi, pinyin, english } = feedback.answer;
  return h(
    'li',
    { class: 'word' },
    h(
      'div',
      {},
      hanzi && zh(hanzi),
      pinyin && py(pinyin),
      h('span', { class: 'muted' }, english ?? question.text ?? ''),
      h('span', { class: 'typed' }, typed === '?' ? 'You skipped it' : `You ${ANSWERED[question.input] ?? 'typed'}: ${typed}`),
    ),
    speakerButton(feedback.say),
  );
}

export const ANSWERED: Partial<Record<Question['input'], string>> = { choice: 'chose', options: 'chose', tiles: 'built', tones: 'tapped' };

const newRow = (w: Word): HTMLElement =>
  h('li', { class: 'word' }, h('div', {}, zh(w.hanzi), py(w.pinyin), h('span', { class: 'muted' }, showMeanings(w))), speakerButton(w.hanzi));

/** With a part, the round was long enough to count for the goals of the day. */
export function summaryView(results: Result[], taught: Word[], part: Part | null, retry: (picks: Pick[]) => void): HTMLElement {
  const wrong = results.filter((r) => r.feedback.outcome === 'wrong');
  const tones = results.filter((r) => r.feedback.outcome === 'almost');
  const right = results.length - wrong.length;
  // The tones by ear are random, so there is nothing to repeat.
  const again: Pick[] = [...wrong, ...tones].filter((r) => r.question.mode !== 'tones').map(({ question }) => ({ mode: question.mode, itemId: question.itemId }));
  return h(
    'div',
    { class: 'summary' },
    h('h1', {}, part ? 'Round done' : 'So far'),
    results.length > 0 && h('p', { class: 'score' }, `${right} of ${results.length}`),
    h('p', { class: 'muted' },
      tones.length ? `${plural(tones.length, 'answer')} had the wrong tone but still counted.` : wrong.length ? 'The ones you missed come back soon.' : results.length ? 'No mistakes this time.' : ''),
    part ? whatNext(part) : button('Back to today', () => go('today'), 'primary'),
    again.length > 0 && button(`Retry ${plural(again.length, 'mistake')}`, () => retry(again)),
    taught.length > 0 && h('section', {}, h('h2', {}, plural(taught.length, 'new word')), h('ul', { class: 'words' }, ...taught.map(newRow))),
    wrong.length > 0 && h('section', {}, h('h2', {}, 'Got wrong'), h('ul', { class: 'words' }, ...wrong.map(resultRow))),
    tones.length > 0 && h('section', {}, h('h2', {}, 'Wrong tone'), h('ul', { class: 'words' }, ...tones.map(resultRow))),
  );
}
