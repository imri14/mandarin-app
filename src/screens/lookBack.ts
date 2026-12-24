import { go } from '../app';
import { todayText } from '../flow';
import { weekStart } from '../lib/dates';
import { monthTargets } from '../lib/goals';
import { daysDone, MONTH_DAYS, MONTH_GOAL, phase } from '../lib/plan';
import { loadRecording } from '../lib/recorder';
import { save, state } from '../lib/store';
import { flower, paint } from '../look';
import { button, foldOut, h, pageHead } from '../ui';
import { monthGrid, targetList } from './month';
import { player } from './take';
import { meId } from './talk';

/** How to go on, by the number of days done. */
const CHOICES = [
  { from: 24, minutes: 60, title: 'Keep the hour', why: 'It works. Add listening while you walk or drive.' },
  { from: 14, minutes: 30, title: 'Half an hour a day', why: 'Ten minutes each for words, listening and talking.' },
  { from: 0, minutes: 15, title: '15 minutes a day', why: 'Small enough for every day. Keep your lessons.' },
];

export function lookBackScreen(): HTMLElement {
  const today = todayText();
  const plan = state.plan!;
  const days = daysDone(state, today);
  const best = CHOICES.find((c) => days >= c.from)!;
  const choose = (minutes: number) => () => {
    Object.assign(plan, { minutes, start: today, since: weekStart(today), month: plan.month + 1 });
    save();
    go('today');
  };
  const recordings = h('div', {});
  for (const [month, name] of [[plan.month, 'At the start'], [plan.month + 1, 'Today']] as const) {
    const slot = h('div', {});
    recordings.append(slot);
    void loadRecording(meId(month)).then((sound) => sound && slot.append(h('p', { class: 'muted' }, name), player(sound, name)));
  }
  const over = phase(plan, today) === 'over';
  paint('red', true);
  return h('div', {},
    h('section', { class: 'banner' },
      flower(),
      pageHead('', 'plan'),
      h('h1', {}, `${days} of ${MONTH_DAYS} days`),
      h('p', {}, `${MONTH_GOAL} make a good month.`)),
    h('div', { class: 'sheet' },
      monthGrid(today),
      h('section', {}, h('h2', {}, 'Hear the difference'),
        h('p', { class: 'muted' }, 'Record two minutes about yourself again, then play both.'),
        recordings,
        button('Record two minutes', () => go('record'), 'wide')),
      h('section', {}, foldOut('What you aimed for', targetList(monthTargets(state, today)))),
      over && h('section', {}, h('h2', {}, 'How do you want to go on?'),
        h('p', { class: 'muted' }, 'A new month starts today.'),
        h('div', { class: 'options' }, ...CHOICES.map((c) => h('button', { type: 'button', class: c === best ? 'primary' : '', onclick: choose(c.minutes) }, c.title, h('span', { class: 'note' }, c === best ? `Fits you best. ${c.why}` : c.why)))))));
}
