// Every period boundary of the performance pages is computed here, in Saudi time (UTC+3, no DST).
const SA = 3 * 3_600_000;
const DAY = 86_400_000;

export const PERIODS = ['today', 'week', 'month'] as const;
export type Period = (typeof PERIODS)[number];
/** `from` included, `to` excluded. */
export type Range = { from: Date; to: Date };

/** A date whose UTC fields read as the Saudi wall clock. */
const wall = (now: Date) => new Date(now.getTime() + SA);
/** Saudi midnight of the given Saudi calendar day, as a real instant. */
const midnight = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d) - SA);

export const isPeriod = (v: unknown): v is Period => (PERIODS as readonly unknown[]).includes(v);

/** Today, this week (starts on Sunday) or this month, in Saudi time. */
export function periodRange(p: Period, now = new Date()): Range {
  const w = wall(now);
  const [y, m, d] = [w.getUTCFullYear(), w.getUTCMonth(), w.getUTCDate()];
  if (p === 'month') return { from: midnight(y, m, 1), to: midnight(y, m + 1, 1) };
  if (p === 'week') {
    const from = midnight(y, m, d - w.getUTCDay());
    return { from, to: new Date(from.getTime() + 7 * DAY) };
  }
  const from = midnight(y, m, d);
  return { from, to: new Date(from.getTime() + DAY) };
}

/** "YYYY-MM" of the current Saudi month. */
export const currentMonth = (now = new Date()) => wall(now).toISOString().slice(0, 7);

/** The Saudi calendar month "YYYY-MM"; null when the text is not a month. */
export function monthRange(ym: string): Range | null {
  const r = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(ym);
  if (!r) return null;
  const [y, m] = [Number(r[1]), Number(r[2]) - 1];
  return { from: midnight(y, m, 1), to: midnight(y, m + 1, 1) };
}

/** The current month and the ones before it, newest first, for the month filter. */
export function lastMonths(n = 12, now = new Date()) {
  const w = wall(now);
  return Array.from({ length: n }, (_, i) => new Date(Date.UTC(w.getUTCFullYear(), w.getUTCMonth() - i, 1)).toISOString().slice(0, 7));
}

/** "ديسمبر 2026" / "December 2026", Latin digits. */
export function monthLabel(ym: string, locale: string) {
  const [y, m] = ym.split('-').map(Number);
  return new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'ar-u-nu-latn-ca-gregory', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, 1)));
}

/** The given month and the ones before it, newest first. */
export function monthsUpTo(ym: string, n: number) {
  const [y, m] = ym.split('-').map(Number);
  return Array.from({ length: n }, (_, i) => new Date(Date.UTC(y, m - 1 - i, 1)).toISOString().slice(0, 7));
}
