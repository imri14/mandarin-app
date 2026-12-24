import { go } from '../app';
import { todayText } from '../flow';
import { uncheckedCount } from '../lib/goals';
import { phase } from '../lib/plan';
import { save, state } from '../lib/store';
import { flower, paint, tile, type Look } from '../look';
import { button, h } from '../ui';
import { lessonDayPicker, longDate } from './month';

const POINTS: [Look, string][] = [
  [{ char: '词', colour: 'blue' }, 'Every day is a short list. Do it from top to bottom.'],
  [{ char: '说', colour: 'green' }, 'Little time? 15 minutes are enough.'],
];

/** Shown once, before the first day with the plan. */
export function welcome(): HTMLElement {
  const today = todayText();
  const plan = state.plan!;
  const unchecked = uncheckedCount(state, today);
  const start = (screen: string) => () => {
    plan.reached.push('welcome');
    save();
    go(screen);
  };
  paint('red', true);
  return h('div', {},
    h('section', { class: 'banner hello' },
      flower(),
      h('h1', {}, 'Your month of Mandarin'),
      h('p', {}, phase(plan, today) === 'warmup' ? `It starts on ${longDate(plan.start)}. Until then you warm up with the words you know.` : 'It starts today.')),
    h('div', { class: 'sheet' },
      h('ul', { class: 'points' },
        ...POINTS.map(([look, text]) => h('li', {}, tile(look), text)),
        h('li', {}, h('span', { class: 'tile plain hue red' }, flower()), 'Each day you practise gives you a red flower.')),
      h('h2', {}, 'When do you have a lesson?'),
      lessonDayPicker(save),
      unchecked ? button('Start with the word check', start('check'), 'primary next') : button('Start', start('today'), 'primary next'),
      unchecked > 0 && button('Look around first', start('today'), 'quiet')));
}
