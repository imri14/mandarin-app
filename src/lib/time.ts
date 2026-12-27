import { addDays, weekStart } from './dates';
import { dayRecord } from './plan';
import type { Day, State } from './types';

/** Seconds without a tap or a letter that still count. After that, the phone probably lies on the table. */
export const PAUSE = 60;
/** Writing on paper and talking take longer than that without a tap. */
export const LONG_PAUSE = 180;

/** What a finished step was said to take, for the days before the app measured the time. A lesson with the tutor is not in it. */
const estimate = (day: Day): number => 60 * Math.max(0, (day.minutes ?? 0) - lessonMinutes(day));
const lessonMinutes = (day: Day): number => 50 * (day.done?.lesson ?? 0);

/** Adds seconds of practice. The first ones of a day that began before the app measured time come on top of an estimate. */
export function addPractice(state: State, seconds: number, today: string): void {
  const day = dayRecord(state, today);
  if (day.time === undefined) {
    day.time = estimate(day);
    if (day.time) day.rough = true;
  }
  day.time += seconds;
}
/** Adds seconds of listening without the hands, also with the phone locked. They count as time, but earn no flower. */
export function addListening(state: State, seconds: number, today: string): void {
  const day = dayRecord(state, today);
  day.heard = (day.heard ?? 0) + seconds;
}

/** Seconds of practice in the app and of listening. */
export const secondsOf = (day: Day | undefined): number => (day ? (day.time ?? estimate(day)) + (day.heard ?? 0) : 0);
/** Whether this is an estimate, at least in part. */
export const isRough = (day: Day | undefined): boolean => !!day && (day.rough ?? (day.time === undefined && estimate(day) > 0));

/** 45 min, 1 h, 1 h 5 min. */
export function sayTime(seconds: number): string {
  const all = Math.floor(seconds / 60);
  const [hours, minutes] = [Math.floor(all / 60), all % 60];
  return [hours && `${hours} h`, (minutes || !hours) && `${minutes} min`].filter(Boolean).join(' ');
}

/** With lessons, and with about 30 hours from before the app. */
export const hoursSoFar = (state: State): number => 30 + Object.values(state.days).reduce((n, d) => n + secondsOf(d) + 60 * lessonMinutes(d), 0) / 3600;

/** How much of the time that the plan has for a day is done. */
export function dayTime(state: State, today: string): { full: boolean; text: string } {
  const seconds = secondsOf(state.days[today]);
  const { minutes } = state.plan!;
  const goal = minutes === 60 ? 'your hour' : `your ${minutes} minutes`;
  const full = seconds >= 60 * minutes;
  return { full, text: full ? `${sayTime(seconds)} today, so ${goal} ${minutes === 60 ? 'is' : 'are'} full` : `${sayTime(seconds)} of ${goal} so far` };
}

export interface TimeOfDay {
  day: string;
  seconds: number;
  rough: boolean;
}
export const timeOn = (state: State, day: string): TimeOfDay => ({ day, seconds: secondsOf(state.days[day]), rough: isRough(state.days[day]) });
/** Today and the six days before it. */
export const lastDays = (state: State, today: string): TimeOfDay[] => Array.from({ length: 7 }, (_, i) => timeOn(state, addDays(today, i - 6)));

/** Every week with some practice, and its days, newest first. */
export function weeksOfTime(state: State): { monday: string; seconds: number; days: TimeOfDay[] }[] {
  const days = Object.keys(state.days).sort().reverse().map((day) => timeOn(state, day)).filter((d) => d.seconds >= 60);
  const mondays = [...new Set(days.map((d) => weekStart(d.day)))];
  return mondays.map((monday) => {
    const own = days.filter((d) => weekStart(d.day) === monday);
    return { monday, days: own, seconds: own.reduce((n, d) => n + d.seconds, 0) };
  });
}

export interface Watch {
  /** Practice begins, on a screen where a pause of so many seconds is normal. */
  start: (pause: number) => void;
  /** A tap or a letter: the time since the last one was practice, up to that pause. */
  sign: () => void;
  stop: () => void;
}
/** Measures practice by what the learner does. `now` is in milliseconds. */
export function watch(add: (seconds: number) => void, now = (): number => performance.now()): Watch {
  let last: number | null = null;
  let longest = PAUSE;
  const sign = () => {
    if (last === null) return;
    const time = now();
    add(Math.min(longest, Math.max(0, time - last) / 1000));
    last = time;
  };
  return {
    sign,
    start(pause) {
      sign();
      longest = pause;
      last = now();
      add(0);
    },
    stop() {
      sign();
      last = null;
    },
  };
}
