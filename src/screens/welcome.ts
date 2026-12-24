import { go } from '../app';
import { todayText } from '../flow';
import { uncheckedCount } from '../lib/goals';
import { MONTH_DAYS, phase } from '../lib/plan';
import { addDays } from '../lib/dates';
import { save, state } from '../lib/store';
import { button, h, icon, plural } from '../ui';
import { lessonDayPicker, longDate, shortDate } from './month';

const POINTS: [string, string, string][] = [
  ['M5 6.5h14M5 12h14M5 17.5h9', 'Clear goals for every day', 'One button takes you through them, one after the other.'],
  ['M12 7.5V12l3 2M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16', 'An hour, or 15 minutes', 'On a busy day, switch to the short version. It counts too.'],
  ['M5 12.5l4.5 4.5L19 7.5', 'Nothing is lost', 'Your words and your progress are all still here.'],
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
  const lastDay = addDays(plan.start, MONTH_DAYS);
  return h('div', { class: 'welcome' },
    h('h1', {}, 'Your month of Mandarin'),
    h('p', {}, phase(plan, today) === 'warmup'
      ? `It starts on ${longDate(plan.start)}. Until then you warm up with the words you know. On ${shortDate(lastDay)} you look back and decide how to go on.`
      : `It starts today and runs for ${MONTH_DAYS} days. On ${shortDate(lastDay)} you look back and decide how to go on.`),
    h('ul', { class: 'points' }, ...POINTS.map(([path, title, text]) => h('li', {}, icon(path), h('div', {}, h('strong', {}, title), h('p', { class: 'muted' }, text))))),
    h('h2', {}, 'When do you have a lesson?'),
    h('p', { class: 'muted' }, 'Tap the days, or skip this. You can change it in Settings.'),
    lessonDayPicker(save),
    unchecked
      ? button(`Start with the word check: ${plural(unchecked, 'word')}`, start('check'), 'primary next')
      : button('See today’s goals', start('today'), 'primary next'),
    unchecked > 0 && button('Look around first', start('today'), 'quiet'));
}
