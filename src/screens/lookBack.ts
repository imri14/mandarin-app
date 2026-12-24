import { go } from '../app';
import { todayText } from '../flow';
import { weekStart } from '../lib/dates';
import { monthTargets } from '../lib/goals';
import { daysDone, MONTH_DAYS, MONTH_GOAL, phase } from '../lib/plan';
import { loadRecording } from '../lib/recorder';
import { save, state } from '../lib/store';
import { button, h, plural } from '../ui';
import { monthGrid, targetRow } from './month';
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
  return h('div', {},
    h('h1', {}, 'Your month'),
    h('p', { class: 'score' }, `${days} of ${MONTH_DAYS}`),
    h('p', { class: 'muted' }, `days done. ${MONTH_GOAL} is a good month.`),
    monthGrid(today),
    h('section', {}, h('h2', {}, 'What you aimed for'), h('ul', { class: 'targets' }, ...monthTargets(state, today).map(targetRow))),
    h('section', {}, h('h2', {}, 'Hear the difference'),
      h('p', { class: 'muted' }, 'Record two minutes about yourself again, then play both.'),
      recordings,
      button('Record two minutes', () => go('record'))),
    over && h('section', {}, h('h2', {}, 'How do you want to go on?'),
      h('p', { class: 'muted' }, `With ${plural(days, 'day')}, “${best.title}” fits best. A new month starts today.`),
      h('div', { class: 'options' }, ...CHOICES.map((c) => h('button', { type: 'button', class: c === best ? 'best' : '', onclick: choose(c.minutes) }, h('strong', {}, c.title), h('span', { class: 'muted' }, c.why))))),
    button('Back', () => go('today'), 'quiet'));
}
