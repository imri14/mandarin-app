import { app, go, startSession } from './app';
import { buildNumbers } from './lib/byEar';
import { dayOf } from './lib/dates';
import { DRILLS } from './lib/drills';
import { dayCounts, dayNumber, dayRecord, drillKinds, finishPart, phase, unitOf } from './lib/plan';
import { goalDone, goalMinutes, goalsFor, isShortDay, newMilestones, nextStep, recallMode, type Goal } from './lib/goals';
import { MODE_NAMES } from './lib/questions';
import { buildKnownSession, buildListening, buildModeSession, buildSession, streak, type Pick } from './lib/scheduler';
import { canSpeak } from './lib/speech';
import { save, state } from './lib/store';
import type { Mode, Part } from './lib/types';
import { button, confetti, h, icon, ICONS, plural, ring } from './ui';

export const todayText = (): string => dayOf(new Date());

/** Opens whatever finishes a part of the day. */
export function startPart(part: Part): void {
  const today = todayText();
  const listen = canSpeak();
  const round = (mode: Mode) => startSession(MODE_NAMES[mode], buildModeSession(state, mode, today), part);
  switch (part) {
    case 'check':
      return go('check');
    case 'known': {
      const known = buildKnownSession(state, today, listen);
      return startSession('Words you know', known.length ? known : buildSession(state, today, listen), part);
    }
    case 'session':
      return startSession('Words', buildSession(state, today, listen), part);
    case 'listening':
      return listen ? startSession('Tones and listening', buildListening(state, today), part) : round('meaning');
    case 'recall':
      return round(recallMode(today));
    case 'numbers':
      return startSession('Numbers', numbersRound(today), part);
    case 'dialogue':
      return go('listen');
    case 'talk':
      return go('talk');
    case 'record':
      return go('record');
    case 'write':
      return go('write');
    default:
      return go('today');
  }
}

/** Eight of this week's numbers, half of them by ear, then three sentences that use them. */
export function numbersRound(today: string): Pick[] {
  const { plan } = state;
  const kinds = plan && phase(plan, today) !== 'warmup' ? drillKinds(unitOf(plan)) : DRILLS;
  return [...buildNumbers(state, kinds, canSpeak(), 8), ...buildModeSession(state, 'build', today, Math.random, 3)];
}

/** Writes down a finished part and shows what comes next. */
export function finish(part: Part, line?: string, times = 1): void {
  credit(part, times);
  app.finished = { part, ...(line ? { line } : {}) };
  go('done');
}

/** Only writes it down, for a part that has its own closing page. */
export function credit(part: Part, times = 1): void {
  finishPart(state, part, todayText(), times);
  save();
}

export interface DayView {
  goals: Goal[];
  done: number;
  complete: boolean;
}
export function dayView(today: string): DayView {
  const goals = goalsFor(state, today, canSpeak());
  const done = goals.filter(goalDone).length;
  return { goals, done, complete: done === goals.length };
}

/** The end of a round: what is done, how far the day is, and one button for the next thing. */
export function whatNext(part: Part): HTMLElement {
  const today = todayText();
  const { goals, done, complete } = dayView(today);
  const next = nextStep(goals);
  const goal = goals.find((g) => g.steps.some((s) => s.part === part));
  const cheers = newMilestones(state, today);
  save();
  const run = streak(state, today);
  const sameGoal = next && goal && next.goal.id === goal.id;
  const title = complete ? 'All goals done for today' : goal && goalDone(goal) ? `${goal.title}: done` : 'Well done';
  const plan = state.plan!;
  return h(
    'section',
    { class: `next-up ${complete ? 'complete' : ''}` },
    complete && confetti(),
    h('div', { class: 'row' },
      ring(done, goals.length, complete ? icon(ICONS.check) : `${done}/${goals.length}`),
      h('div', {},
        h('p', { class: 'big' }, title),
        h('p', { class: 'muted' },
          complete
            ? [phase(plan, today) === 'warmup' ? 'Warm-up day finished' : `Day ${dayNumber(plan, today)} finished`, run > 1 && `${run} days in a row`].filter(Boolean).join('. ') + '.'
            : dayCounts(dayRecord(state, today))
              ? `${plural(goals.length - done, 'goal')} left. Today already counts.`
              : `${plural(goals.length - done, 'goal')} left today.`))),
    ...cheers.map((c) => h('p', { class: 'cheer' }, icon(ICONS.star), c)),
    next
      ? button(`Next: ${sameGoal ? next.step.label : next.goal.title}, ${sameGoal ? next.step.minutes : goalMinutes(next.goal)} min`, () => startPart(next.step.part), 'primary')
      : button('See your day', () => go('today'), 'primary'),
    next && button('Back to today', () => go('today'), 'quiet'),
  );
}

export const setShort = (short: boolean): void => {
  dayRecord(state, todayText()).short = short;
  save();
};
export const shortToday = (): boolean => isShortDay(state, todayText());
