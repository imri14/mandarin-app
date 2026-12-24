/** Dates are YYYY-MM-DD strings in the phone's own time zone, so they sort and compare as text. */
export function dayOf(date: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

/** Noon avoids trouble on days when the clocks change. */
export const toDate = (day: string): Date => new Date(`${day}T12:00:00`);

/** Such as 24 December. */
export const shortDate = (day: string): string => toDate(day).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });

export function addDays(day: string, n: number): string {
  const d = toDate(day);
  d.setDate(d.getDate() + n);
  return dayOf(d);
}

/** The Monday of the week that a day is in. */
export const weekStart = (day: string): string => addDays(day, -((toDate(day).getDay() + 6) % 7));
