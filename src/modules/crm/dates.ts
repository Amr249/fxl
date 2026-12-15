// Follow-up dates are calendar days in Saudi Arabia (UTC+3, no daylight saving), whatever the server's time zone is.
const KSA = 3 * 3_600_000;

/** "YYYY-MM-DD" of a moment, as a day in Saudi Arabia. */
export const ksaDay = (d: Date) => new Date(d.getTime() + KSA).toISOString().slice(0, 10);
/** A follow-up day is stored as noon in Saudi Arabia, so it shows as the same day in any time zone. */
export const ksaNoon = (day: string) => new Date(`${day}T12:00:00+03:00`);
/** Last moment of today in Saudi Arabia: a follow-up at or before it is due. */
export const endOfKsaToday = (now = new Date()) => new Date(`${ksaDay(now)}T23:59:59.999+03:00`);

/** 'overdue' before today, 'today' during today (the whole Saudi day), null otherwise. */
export function dueState(at: Date | null | undefined, now = new Date()): 'overdue' | 'today' | null {
  if (!at) return null;
  const day = ksaDay(at);
  const today = ksaDay(now);
  return day < today ? 'overdue' : day === today ? 'today' : null;
}
