import 'server-only';
import { and, desc, eq, lte } from 'drizzle-orm';
import { getDb, schema as s } from '@/db';

/** The books are kept in US dollars. */
export const BASE = 'USD';
/** Currencies the accountant works with. */
export const CURRENCIES = ['USD', 'CNY', 'SAR', 'SDG'] as const;
export type Currency = (typeof CURRENCIES)[number];
export const isCurrency = (v: string): v is Currency => (CURRENCIES as readonly string[]).includes(v);

/** Saudi calendar day (YYYY-MM-DD) of a moment. */
export const ksaDay = (d: Date = new Date()) => new Date(d.getTime() + 3 * 3600_000).toISOString().slice(0, 10);
export const isDay = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

type Db = Awaited<ReturnType<typeof getDb>>;

/**
 * Dollars for one unit of `currency` on `day`: the rate entered for that day, else the latest earlier one.
 * Returns null when the accountant has entered no rate yet (the caller asks for one).
 */
export async function rateOn(currency: string, day: string, db?: Db): Promise<number | null> {
  if (currency === BASE) return 1;
  const d = db ?? (await getDb());
  const [row] = await d.select({ rate: s.exchangeRates.rateUsd }).from(s.exchangeRates)
    .where(and(eq(s.exchangeRates.currency, currency), lte(s.exchangeRates.day, day)))
    .orderBy(desc(s.exchangeRates.day)).limit(1);
  const r = row ? Number(row.rate) : NaN;
  return r > 0 ? r : null;
}

/** Value in dollars of an amount at a given rate. */
export const toUsd = (amount: number, rate: number) => round2(amount * rate);
