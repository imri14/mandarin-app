import { app, go } from '../app';
import { begun, credit, dayName, dayView, flowerAfter, minutesLeft, startPart, todayText } from '../flow';
import { toDate } from '../lib/dates';
import { startsIn, stepDone, stepMinutes, type Step } from '../lib/goals';
import { dayCounts, dayRecord, flowersSoFar, MONTH_DAYS, phase, weekday } from '../lib/plan';
import { canSpeak, speak } from '../lib/speech';
import { state } from '../lib/store';
import { monthDayWays, weekdayWays } from '../lib/timesAndDates';
import { flower, glyph, lookOf, paint, tile } from '../look';
import { button, h, icon, plural, SPEAKER } from '../ui';
import { meterLine } from './meter';
import { longDate } from './month';
import { welcome } from './welcome';

/** Today's date in Chinese. A tap says it, and shows how to read it. */
function dateLine(today: string): HTMLElement {
  const date = toDate(today);
  const [day, name] = [monthDayWays(date.getMonth() + 1, date.getDate()).answers[0]!, weekdayWays(weekday(today)).answers[0]!];
  const chinese = h('span', { lang: 'zh-CN' }, `${day.hanzi}，${name.hanzi}`, canSpeak() && icon(SPEAKER));
  const reading = h('span', { hidden: true }, `${day.pinyin}, ${name.pinyin}`);
  const english = h('span', { hidden: true }, longDate(today));
  const place = phase(state.plan!, today) === 'month' ? `${dayName(today)} of ${MONTH_DAYS}` : phase(state.plan!, today) === 'warmup' ? `Your month starts ${startsIn(state, today)}` : 'Your month is over';
  return h('button', { type: 'button', class: 'date', 'aria-label': `${place}. ${longDate(today)}. Hear it in Chinese`, onclick: () => {
    void speak(`${day.hanzi}，${name.hanzi}`);
    reading.hidden = english.hidden = !reading.hidden;
  } }, h('strong', {}, place), chinese, reading, english);
}

/** What the colour field at the top is about, with its button. */
interface Now {
  title: string;
  line: string;
  picture: SVGElement;
  button?: HTMLButtonElement;
}

/** Shown when the last backup is old, because the progress is nowhere else. */
function backupLine(today: string): HTMLElement | null {
  const since = state.lastExport ?? Object.keys(state.days).sort()[0];
  if (!since || toDate(today).getTime() - toDate(since).getTime() < 14 * 86_400_000) return null;
  return h('p', { class: 'aside' }, h('span', {}, 'No backup for two weeks.'), button('Save one', () => go('settings'), 'small'));
}

/** The day as a list to look at. The app knows what comes next, so there is one button and nothing to choose. */
export function todayScreen(): HTMLElement {
  const today = todayText();
  const plan = state.plan!;
  if (!plan.reached.includes('welcome')) return welcome();
  const view = h('div', { class: 'home' });

  const draw = () => {
    const over = phase(plan, today) === 'over';
    const { steps, next } = dayView(today);
    const day = dayRecord(state, today);
    const counts = dayCounts(day);
    app.counted = counts;

    const now: Now = over
      ? { title: 'Your month is over', line: 'See how it went. Then the next one starts.', picture: glyph('月'), button: button('Look back', () => go('lookback')) }
      : next
        ? { title: next.title, line: next.what, picture: glyph(lookOf(next.part, today).char), button: button(`${begun(next) ? 'Go on' : 'Start'} · ${minutesLeft(next)} min`, () => startPart(next.part)) }
        : { title: `${dayName(today)} done`, line: 'See you tomorrow!', picture: flower(), button: button('More weak words', () => startPart('weak')) };
    paint(next && !over ? lookOf(next.part, today).colour : 'red', true);

    const own = steps.filter((s) => s.part !== 'lesson');
    const left = own.filter((s) => !stepDone(s));
    const minutes = left.reduce((n, s) => n + minutesLeft(s), 0);
    const lesson = steps.some((s) => s.part === 'lesson' && !stepDone(s));

    /** The lesson happens outside the app, so it is ticked by hand. */
    const tick = (s: Step) => button(stepDone(s) ? 'Undo' : 'Done', () => {
      credit('lesson', stepDone(s) ? -1 : 1);
      draw();
    }, 'small', { 'aria-label': stepDone(s) ? 'I had no lesson yet' : 'I had my lesson' });
    const row = (s: Step): HTMLElement =>
      h('li', { class: `step hue ${lookOf(s.part, today).colour} ${s === next && !over ? 'now' : stepDone(s) ? 'done' : 'later'}`, 'aria-current': s === next ? 'step' : undefined },
        tile(lookOf(s.part, today), stepDone(s)), s.title,
        stepDone(s) && h('span', { class: 'visually-hidden' }, ', done'),
        s.part === 'lesson' ? h('span', { class: 'end' }, tick(s)) : !stepDone(s) && h('span', { class: 'end' }, `${minutesLeft(s)} min`));
    const line = h('li', { class: `counts ${counts ? 'yes' : ''}` }, flower(counts ? '' : 'grey'), counts ? 'You have today’s flower' : 'Here you get today’s flower');
    // What is done moves into one row, so that the list gets shorter all day. In the end it is there once more, all ticked.
    const open = left.length > 0;
    const finished = open ? own.filter(stepDone) : [];
    // One tick alone would look lost, so the first one keeps its name.
    const folded = finished.length > 1 ? finished : [];
    const rows = steps.filter((s) => !folded.includes(s));
    const list = rows.map(row);
    if (!open) list.splice(flowerAfter(rows.map(stepMinutes)) + 1, 0, line);
    else if (!counts) list.splice(flowerAfter(rows.map((s) => (stepDone(s) ? 0 : minutesLeft(s))), day.minutes) + 1, 0, line);
    else if (!folded.length) list.splice(rows.findIndex(stepDone) + 1, 0, line);
    if (folded.length) {
      list.unshift(h('li', { class: 'finished', 'aria-label': `Done: ${folded.map((s) => s.title).join(', ')}` }, ...folded.map((s) => tile(lookOf(s.part, today), true)), counts && flower()));
    }

    view.replaceChildren(
      h('section', { class: 'banner' },
        now.picture,
        h('header', { class: 'top' },
          dateLine(today),
          h('a', { href: '#plan', class: 'flowers', 'aria-label': `Your month and your words. ${plural(flowersSoFar(state), 'red flower')} so far` }, flower(), String(flowersSoFar(state)))),
        h('h1', {}, now.title),
        h('p', {}, now.line),
        now.button),
      h('div', { class: 'sheet' },
        !over && open && h('h2', { class: 'length' }, `${plural(left.length, 'step')}${left.length < own.length ? ' left' : ''}${lesson ? ' and your lesson' : `, ${minutes} min`}`),
        !over && h('ol', { class: 'path', 'aria-label': 'Today, in order' }, ...list),
        meterLine(),
        backupLine(today)));
  };
  draw();
  return view;
}
