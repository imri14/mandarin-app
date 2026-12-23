import { go } from '../app';
import type { Feedback, Question } from '../lib/questions';
import type { Pick } from '../lib/scheduler';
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
      h('span', { class: 'typed' }, typed === '?' ? 'You skipped it' : `You ${question.input === 'choice' ? 'chose' : 'typed'}: ${typed}`),
    ),
    speakerButton(feedback.say),
  );
}

export function summaryView(results: Result[], retry: (picks: Pick[]) => void): HTMLElement {
  const wrong = results.filter((r) => r.feedback.outcome === 'wrong');
  const tones = results.filter((r) => r.feedback.outcome === 'almost');
  const right = results.length - wrong.length;
  const again: Pick[] = [...wrong, ...tones].map(({ question }) => ({ mode: question.mode, itemId: question.itemId }));
  return h(
    'div',
    { class: 'summary' },
    h('h1', {}, 'Session done'),
    h('p', { class: 'score' }, `${right} of ${results.length}`),
    h('p', { class: 'muted' }, tones.length ? `${plural(tones.length, 'answer')} had the wrong tone but still counted.` : wrong.length ? 'The ones you missed come back soon.' : 'No mistakes this time.'),
    again.length > 0 && button(`Retry ${plural(again.length, 'mistake')}`, () => retry(again), 'primary'),
    button('Done', () => go('today'), again.length ? '' : 'primary'),
    wrong.length > 0 && h('section', {}, h('h2', {}, 'Got wrong'), h('ul', { class: 'words' }, ...wrong.map(resultRow))),
    tones.length > 0 && h('section', {}, h('h2', {}, 'Wrong tone'), h('ul', { class: 'words' }, ...tones.map(resultRow))),
  );
}
