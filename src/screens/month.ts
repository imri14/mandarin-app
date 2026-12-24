import { toDate } from '../lib/dates';
import { daysDone, MONTH_DAYS, MONTH_GOAL, monthDays, type MonthDay } from '../lib/plan';
import type { Target } from '../lib/goals';
import { state } from '../lib/store';
import { button, h, icon, ICONS } from '../ui';

export const longDate = (day: string): string => toDate(day).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
export const shortDate = (day: string): string => toDate(day).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });

const NAMES: Record<MonthDay['state'], string> = { full: 'full day', done: 'short day', saved: 'emergency day', missed: 'missed', today: 'today', later: 'to come' };
const LEGEND: MonthDay['state'][] = ['full', 'done', 'saved'];

export const monthLine = (today: string): HTMLElement =>
  h('p', { class: 'muted' }, `${daysDone(state, today)} of ${MONTH_DAYS} days done. ${MONTH_GOAL} is a good month.`);

/** The month on trial, one square a day. */
export function monthGrid(today: string): HTMLElement {
  const days = monthDays(state, today);
  // The columns are the days of the week, so the first row may start later.
  const gap = (toDate(days[0]!.day).getDay() + 6) % 7;
  return h('div', {},
    h('ol', { class: 'month' }, ...days.map(({ day, state: s }, i) =>
      h('li', { class: `${s} ${day === today ? 'now' : ''}`, style: i === 0 && gap ? `grid-column-start:${gap + 1}` : undefined, 'aria-label': `${shortDate(day)}: ${NAMES[s]}` }, String(toDate(day).getDate())))),
    h('p', { class: 'legend' }, ...LEGEND.map((s) => h('span', {}, h('i', { class: s }), NAMES[s]))));
}

/** A target with a bar, or a tick once it is reached. */
export function targetRow({ title, have, need, note }: Target): HTMLElement {
  const reached = have >= need;
  return h('li', { class: `target ${reached ? 'done' : ''}` },
    h('div', { class: 'row between' }, h('span', {}, title), reached ? icon(ICONS.check) : h('strong', {}, need > 1 ? `${have} of ${need}` : 'Not yet')),
    need > 1 && h('progress', { max: need, value: Math.min(have, need), 'aria-label': title }),
    note && h('p', { class: 'muted' }, note));
}

const LETTERS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** Any days with a lesson, tapped on and off. */
export function lessonDayPicker(changed: () => void): HTMLElement {
  const plan = state.plan!;
  const row = h('div', { class: 'daypick', role: 'group', 'aria-label': 'Lesson days' });
  const draw = () => row.replaceChildren(...LETTERS.map((name, i) => button(name.slice(0, 2), () => {
    const day = i + 1;
    plan.lessonDays = plan.lessonDays.includes(day) ? plan.lessonDays.filter((d) => d !== day) : [...plan.lessonDays, day].sort();
    changed();
    draw();
  }, '', { 'aria-label': name, 'aria-pressed': String(plan.lessonDays.includes(i + 1)) })));
  draw();
  return row;
}
