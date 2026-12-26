import { addDays, dayOf } from './dates';
import { secondsOf } from './time';
import type { Day, State } from './types';

/** One notification. `at` is the phone's own time, such as 2026-12-30T19:00. */
export interface Reminder {
  at: string;
  title: string;
  body: string;
}

/** Only the iPhone app has this, because a page cannot send notifications while it is closed. */
type Phone = { remind?: (list: Reminder[]) => Promise<boolean> };
const phone = (): Phone | undefined => (globalThis as { phone?: Phone }).phone;
export const canRemind = (): boolean => !!phone()?.remind;
/** The phone forgets the reminders it had and takes these. Says whether it may show them. */
export const sendReminders = async (list: Reminder[]): Promise<boolean> => (await phone()?.remind?.(list)) ?? false;

const USUAL = '19:00';
const OFF = 'off';
const isTime = (text: string | undefined): text is string => /^([01]\d|2[0-3]):[0-5]\d$/.test(text ?? '');

/** The time of the reminder, or null if there is none. */
export const reminderTime = (state: State): string | null => (state.reminder === OFF ? null : isTime(state.reminder) ? state.reminder : USUAL);
export function setReminder(state: State, time: string | null): void {
  state.reminder = time === null ? OFF : isTime(time) ? time : reminderTime(state) ?? USUAL;
}

/** A minute in the app, or a step that is done, such as the lesson. */
export const practised = (day: Day | undefined): boolean => secondsOf(day) >= 60 || Object.values(day?.done ?? {}).some((n) => n > 0);

/** The phone cannot ask the app what was practised, so every day gets its own reminder, and opening the app writes them anew. Whoever stays away for so long hears no more. */
export const DAYS_AHEAD = 14;

/** The reminders from now on. Today has none after some practice. `first` is what comes next today. */
export function remindersFrom(state: State, now: Date, first?: { title: string; minutes: number } | null): Reminder[] {
  const time = reminderTime(state);
  if (!time) return [];
  const today = dayOf(now);
  const clock = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  return Array.from({ length: DAYS_AHEAD }, (_, i) => addDays(today, i))
    .filter((day) => day !== today || (time > clock && !practised(state.days[today])))
    .map((day, i, all) => ({
      at: `${day}T${time}`,
      title: 'Time for Chinese',
      body: day === today && first
        ? `First today: ${first.title}, ${first.minutes} min.`
        : i === all.length - 1
          ? 'Your words are waiting. This is the last reminder until you open the app again.'
          : 'Your words are waiting. Ten minutes are a good start.',
    }));
}
