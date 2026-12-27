import { app, go } from '../app';
import { begun, credit, dayName, dayView, flowerAfter, freeNow, goBack, minutesLeft, moreNow, notNow, startPart, todayText } from '../flow';
import { cardsNow, MINUTES, SET } from '../lib/cards';
import { toDate } from '../lib/dates';
import { startsIn, stepDone, stepMinutes, type Step } from '../lib/goals';
import type { More } from '../lib/more';
import { dayCounts, dayRecord, flowersSoFar, MONTH_DAYS, phase, weekday } from '../lib/plan';
import { canSpeak, speak } from '../lib/speech';
import { state } from '../lib/store';
import { dayTime } from '../lib/time';
import { monthDayWays, weekdayWays } from '../lib/timesAndDates';
import type { Part } from '../lib/types';
import { unsureWords } from '../lib/weak';
import { flower, glyph, lookOf, paint, tile } from '../look';
import { restOf } from '../rounds';
import { button, h, icon, ICONS, plural, SPEAKER, type Child } from '../ui';
import { meterLine } from './meter';
import { walkLine } from './walk';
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
  button: HTMLButtonElement;
  /** For a step that cannot be done now. */
  other?: HTMLButtonElement;
}

/** Shown when the last backup is old, because the progress is nowhere else. */
function backupLine(today: string): HTMLElement | null {
  const since = state.lastExport ?? Object.keys(state.days).sort()[0];
  if (!since || toDate(today).getTime() - toDate(since).getTime() < 14 * 86_400_000) return null;
  return h('p', { class: 'aside' }, h('span', {}, 'No backup for two weeks.'), button('Save one', () => go('settings'), 'small'));
}

/** Always one tap away, for as long as they like at any time of the day: practice from the weak points, new words, and those that are not known for sure. */
function freeLines(today: string, free: More | null): Child[] {
  const line = (part: Part, title: string, about: string, open: () => void) => {
    const look = lookOf(part, today);
    return h('button', { type: 'button', class: `quick hue ${look.colour}`, onclick: open },
      tile(look), h('span', {}, h('strong', {}, title), h('span', { class: 'muted' }, about)), icon(ICONS.next));
  };
  const fresh = cardsNow(state, today).length;
  const unsure = unsureWords(state).length;
  return [
    free && line('free', free.title, restOf('free', today) ? 'Go on where you stopped' : `As long as you like. Now: ${free.brief}`, () => startPart('free')),
    fresh > 0 && line('cards', 'Learn new words', `${fresh} flashcards, ${MINUTES} min`, () => go('cards')),
    unsure > 0 && line('study', 'Words you don’t know 100%', `${plural(unsure, 'word')}${unsure > SET ? `, ${SET} at a time` : ''}`, () => go('unsure')),
  ];
}

/** Set by the build, see vite.config.ts. */
declare const VERSION: number;

/** The day as a list. The app knows what comes next, so one button is enough. Whoever wants another step first taps it, or puts this one off. */
export function todayScreen(): HTMLElement {
  const today = todayText();
  const plan = state.plan!;
  if (!plan.reached.includes('welcome')) return welcome();
  const view = h('div', { class: 'home' });

  const draw = () => {
    const over = phase(plan, today) === 'over';
    const { steps, next, waiting } = dayView(today);
    const day = dayRecord(state, today);
    const counts = dayCounts(day);
    app.counted = counts;

    /** One useful thing, for when everything is done or has to wait. */
    const onTop = (): Now => {
      const { part, title, why, brief = why, minutes } = moreNow(today);
      if (waiting.length) return { title, line: `${why}.`, picture: glyph(lookOf(part, today).char), button: button(`Start · ${minutes} min`, () => startPart(part, true)), other: goBack(draw, 'other') };
      return { title: `${dayName(today)} done`, line: `${dayTime(state, today).text}. Next: ${brief}.`, picture: flower(), button: button(`${part === 'free' ? 'Keep practising' : title} · ${minutes} min`, () => startPart(part, true)) };
    };
    const now: Now = over
      ? { title: 'Your month is over', line: 'See how it went. Then the next one starts.', picture: glyph('月'), button: button('Look back', () => go('lookback')) }
      : next
        ? { title: next.title, line: next.what, picture: glyph(lookOf(next.part, today).char), button: button(`${begun(next) ? 'Go on' : 'Start'} · ${minutesLeft(next)} min`, () => startPart(next.part)), other: notNow(next, draw, 'other') }
        : onTop();
    paint(over || !(next || waiting.length) ? 'red' : lookOf(next?.part ?? moreNow(today).part, today).colour, true);

    const own = steps.filter((s) => s.part !== 'lesson');
    const left = own.filter((s) => !stepDone(s));
    const minutes = left.reduce((n, s) => n + minutesLeft(s), 0);
    const lesson = steps.some((s) => s.part === 'lesson' && !stepDone(s));

    /** The lesson happens outside the app, so it is ticked by hand. */
    const tick = (s: Step) => button(stepDone(s) ? 'Undo' : 'Done', () => {
      credit('lesson', stepDone(s) ? -1 : 1);
      draw();
    }, 'small', { 'aria-label': stepDone(s) ? 'I had no lesson yet' : 'I had my lesson' });
    const row = (s: Step): HTMLElement => {
      const inside = [tile(lookOf(s.part, today), stepDone(s)), s.title];
      return h('li', { class: `hue ${lookOf(s.part, today).colour} ${s === next && !over ? 'now' : stepDone(s) ? 'done' : 'later'}`, 'aria-current': s === next ? 'step' : undefined },
        s.part === 'lesson'
          ? h('div', { class: 'step' }, ...inside, h('span', { class: 'end' }, tick(s)))
          : stepDone(s)
            ? h('div', { class: 'step' }, ...inside, h('span', { class: 'visually-hidden' }, ', done'))
            : h('button', { type: 'button', class: 'step', onclick: () => startPart(s.part) }, ...inside, h('span', { class: 'end' }, `${minutesLeft(s)} min`, icon(ICONS.next))));
    };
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
        VERSION > 0 && h('p', { class: 'version' }, `Version ${VERSION}`),
        h('header', { class: 'top' },
          dateLine(today),
          h('a', { href: '#plan', class: 'flowers', 'aria-label': `Your month and your words. ${plural(flowersSoFar(state), 'red flower')} so far` }, flower(), String(flowersSoFar(state)))),
        h('h1', {}, now.title),
        h('p', {}, now.line),
        now.button,
        now.other),
      h('div', { class: 'sheet' },
        // When the colour field has it already, it is not here a second time.
        ...freeLines(today, !over && !next && moreNow(today).part === 'free' ? null : freeNow(today)),
        !over && open && h('h2', { class: 'length' }, waiting.length ? `${plural(waiting.length, 'step')} ${waiting.length > 1 ? 'wait' : 'waits'} for later` : `${plural(left.length, 'step')}${left.length < own.length ? ' left' : ''}${lesson ? ' and your lesson' : ''}${left.length > 1 ? ', in any order' : ''}${lesson ? '' : `, ${minutes} min`}`),
        !over && h('ol', { class: 'path', 'aria-label': 'Today' }, ...list),
        walkLine(),
        meterLine(),
        backupLine(today)));
  };
  draw();
  return view;
}
