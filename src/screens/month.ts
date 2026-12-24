import { addDays, toDate, weekStart } from '../lib/dates';
import { dayCounts, monthDays, type MonthDay } from '../lib/plan';
import type { Target } from '../lib/goals';
import { state } from '../lib/store';
import { flower } from '../look';
import { button, h, icon, ICONS } from '../ui';

export const longDate = (day: string): string => toDate(day).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
export const shortDate = (day: string): string => toDate(day).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });

const NAMES: Record<MonthDay['state'], string> = { full: 'red flower', done: 'red flower', saved: 'rest day', missed: 'no practice', today: 'today', later: 'to come' };
const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** The week before the first month, from the first day on which something was done. */
function warmUp(today: string): MonthDay[] {
  const { start, month } = state.plan!;
  const from = addDays(weekStart(start), -7);
  const days = Array.from({ length: 14 }, (_, i) => addDays(from, i)).filter((day) => day < start);
  const first = days.findIndex((day) => day === today || dayCounts(state.days[day]));
  if (month > 1 || first < 0) return [];
  return days.slice(first).map((day) => ({ day, state: dayCounts(state.days[day]) ? 'done' : day === today ? 'today' : day < today ? 'missed' : 'later' }));
}

/** The month on trial as a garden: every day to come is a pale flower, and turns red once it is done. */
export function monthGrid(today: string): HTMLElement {
  const days = [...warmUp(today), ...monthDays(state, today)];
  // The columns are the days of the week, so the first row may start later.
  const gap = (toDate(days[0]!.day).getDay() + 6) % 7;
  const inside = (day: string, s: MonthDay['state'], i: number) => {
    const date = toDate(day);
    const month = (!i || date.getDate() === 1) && h('small', {}, date.toLocaleDateString('en-GB', { month: 'short' }));
    if (s === 'full' || s === 'done') return [month, flower()];
    return [month, (s === 'today' || s === 'later') && flower('pale'), h('b', {}, String(date.getDate()))];
  };
  return h('div', {},
    h('div', { class: 'weekdays', 'aria-hidden': 'true' }, ...WEEKDAYS.map((name) => h('span', {}, name[0]!))),
    h('ol', { class: 'days' }, ...days.map(({ day, state: s }, i) =>
      h('li', { class: `${s} ${day === today ? 'now' : ''}`.trim(), style: i === 0 && gap ? `grid-column-start:${gap + 1}` : undefined, 'aria-label': `${shortDate(day)}: ${NAMES[s]}` },
        ...inside(day, s, i)))),
    days.some((d) => d.state === 'saved') && h('p', { class: 'legend' }, 'Green is a rest day.'));
}

/** A target with a bar, or a tick once it is reached. */
export function targetRow({ title, have, need, note }: Target): HTMLElement {
  const reached = have >= need;
  return h('li', { class: 'target' },
    h('div', { class: 'row between' }, h('span', {}, title), reached ? icon(ICONS.check) : h('strong', {}, need > 1 ? `${have} of ${need}` : 'Not yet')),
    need > 1 && h('progress', { max: need, value: Math.min(have, need), 'aria-label': title }),
    note && h('p', { class: 'muted' }, note));
}
export const targetList = (targets: Target[]): HTMLElement => h('ul', { class: 'targets' }, ...targets.map(targetRow));

/** Any days with a lesson, tapped on and off. */
export function lessonDayPicker(changed: () => void): HTMLElement {
  const plan = state.plan!;
  const row = h('div', { class: 'daypick', role: 'group', 'aria-label': 'Lesson days' });
  const draw = () => row.replaceChildren(...WEEKDAYS.map((name, i) => button(name.slice(0, 2), () => {
    const day = i + 1;
    plan.lessonDays = plan.lessonDays.includes(day) ? plan.lessonDays.filter((d) => d !== day) : [...plan.lessonDays, day].sort();
    changed();
    draw();
  }, '', { 'aria-label': name, 'aria-pressed': String(plan.lessonDays.includes(i + 1)) })));
  draw();
  return row;
}
