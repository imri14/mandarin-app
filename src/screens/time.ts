import { todayText } from '../flow';
import { addDays, shortDate, toDate } from '../lib/dates';
import { state } from '../lib/store';
import { lastDays, sayTime, secondsOf, weeksOfTime, type TimeOfDay } from '../lib/time';
import { foldOut, h } from '../ui';
import { longDate } from './month';

/** A day of so many seconds fills the height, or a longer one if there is any. */
const FULL = 30 * 60;
const said = ({ seconds, rough }: TimeOfDay): string => (rough ? `about ${sayTime(seconds)}` : sayTime(seconds));

/** 21 to 27 December, or 28 December to 3 January. */
function weekName(monday: string): string {
  const sunday = addDays(monday, 6);
  return `${monday.slice(0, 7) === sunday.slice(0, 7) ? toDate(monday).getDate() : shortDate(monday)} to ${shortDate(sunday)}`;
}

/** How long each day was, in the last week and before. */
export function practiceTime(): HTMLElement {
  const today = todayText();
  const days = lastDays(state, today);
  const full = Math.max(FULL, ...days.map((d) => d.seconds));
  const week = days.reduce((n, d) => n + d.seconds, 0);
  const weeks = weeksOfTime(state);
  const name = (day: string) => toDate(day).toLocaleDateString('en-GB', { weekday: 'short' });
  const minutes = (seconds: number) => (seconds >= 60 ? String(Math.floor(seconds / 60)) : '');
  return h('div', {},
    h('div', { class: 'row between' }, h('h2', {}, 'Practice today'), h('strong', {}, sayTime(secondsOf(state.days[today])))),
    h('ol', { class: 'week' }, ...days.map((d) =>
      h('li', { class: d.day === today ? 'now' : '', 'aria-label': `${longDate(d.day)}: ${said(d)}` },
        h('span', { class: 'column', 'aria-hidden': 'true' }, h('b', {}, minutes(d.seconds)), h('i', { class: d.rough ? 'unproven' : 'sure', style: `height:${(100 * d.seconds) / full}%` })),
        h('span', { 'aria-hidden': 'true' }, name(d.day))))),
    h('p', { class: 'muted' }, [
      `Minutes of real practice. ${sayTime(week)} in the last 7 days.`,
      days.some((d) => d.rough) && 'Pale days are an estimate, from before the app measured the time.',
    ].filter(Boolean).join(' ')),
    weeks.length > 0 && foldOut('All days', ...weeks.map(({ monday, seconds, days }) =>
      h('section', { class: 'times' },
        h('div', { class: 'row between' }, h('h2', {}, weekName(monday)), h('strong', {}, sayTime(seconds))),
        h('ul', {}, ...days.map((d) => h('li', { class: 'row between' }, h('span', {}, longDate(d.day).replace(/ [^ ]+$/, '')), h('span', {}, said(d)))))))));
}
