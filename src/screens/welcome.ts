import { go } from '../app';
import { todayText } from '../flow';
import { uncheckedCount } from '../lib/goals';
import { phase } from '../lib/plan';
import { save, state } from '../lib/store';
import { flower, paint, tile, type Look } from '../look';
import { button, h } from '../ui';
import { lessonDayPicker, longDate } from './month';

const POINTS: [Look, string][] = [
  [{ char: '月', colour: 'violet' }, 'Every day has a short list. Do it in any order you like.'],
  [{ char: '词', colour: 'blue' }, 'The app picks the words you need most. You only press Start.'],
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
      h('p', {}, phase(plan, today) === 'warmup' ? `It starts on ${longDate(plan.start)}. Until then you check the words you know and learn the first new ones.` : 'It starts today.')),
    h('div', { class: 'sheet' },
      h('ul', { class: 'points' },
        ...POINTS.map(([look, text]) => h('li', {}, tile(look), text)),
        h('li', {}, h('span', { class: 'tile plain hue red' }, flower()), 'Each day you practise gives you a red flower.')),
      h('h2', {}, 'When do you have a lesson?'),
      lessonDayPicker(save),
      unchecked ? button('Start with the word check', start('check'), 'primary next') : button('Start', start('today'), 'primary next')));
}
