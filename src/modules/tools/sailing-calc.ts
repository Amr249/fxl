// Container price from the price board's available sailings (modules/pricing). Pure: used by the portal calculator,
// and mirrored in plain JS by the website (fxl-site/calculator.js). Keep the two in step.
//
// Assumptions (recorded in the Plane wiki page of the price board): the 20GP / 40HQ price, the port fee and the
// trucking fee are per container; the ACD fee is per shipment. Amounts stay in the currency the board holds:
// nothing is converted, so a total can have a part in USD and a part in CNY.

export type Money = { amount: number; cur: string };
export type Sailing = {
  dest: string; load: string; carrier: string; departOn: string; arriveOn: string | null; days: number | null;
  p20: Money | null; p40: Money | null; acd: Money | null; trucking: Money | null; port: Money | null;
};
export type PortNames = Record<string, { ar: string; en: string; zh: string }>;
/** `loads` and `dests` are every port the calculators offer, priced or not. */
export type PriceFeed = { ports: PortNames; loads: string[]; dests: string[]; sailings: Sailing[] };
export type Size = '20' | '40';
export type FeeKey = 'sea' | 'acd' | 'port' | 'trucking';
export type Range = [number, number];
export type Quote = {
  options: { sailing: Sailing; freight: Money }[]; // by sailing day
  lines: { key: FeeKey; cur: string; range: Range }[];
  total: { cur: string; range: Range }[];
  days: Range | null;
};

const priceOf = (s: Sailing, size: Size) => (size === '20' ? s.p20 : s.p40);

/** Accepts Western or Arabic-Indic digits, and Arabic or Latin decimal / thousands marks. Negative or bad → 0. */
export function toNumber(t: string) {
  const s = t.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٫]/g, '.').replace(/[,٬\s]/g, '');
  return Math.max(0, parseFloat(s) || 0);
}

export function quote(feed: Sailing[], q: { size: Size; dest: string; load: string; n: number }): Quote {
  const n = Math.min(999, Math.max(1, Math.round(q.n) || 1));
  const picked = feed.filter((s) => s.dest === q.dest && (!q.load || s.load === q.load) && priceOf(s, q.size))
    .sort((a, b) => a.departOn.localeCompare(b.departOn));
  const lines = new Map<string, { key: FeeKey; cur: string; range: Range }>();
  const totals = new Map<string, Range>();
  const widen = (r: Range | undefined, v: number): Range => (r ? [Math.min(r[0], v), Math.max(r[1], v)] : [v, v]);

  for (const s of picked) {
    const parts: [FeeKey, Money | null, number][] = [['sea', priceOf(s, q.size), n], ['acd', s.acd, 1], ['port', s.port, n], ['trucking', s.trucking, n]];
    const sum = new Map<string, number>();
    for (const [key, m, k] of parts) {
      if (!m) continue;
      const v = m.amount * k;
      const id = `${key}:${m.cur}`;
      lines.set(id, { key, cur: m.cur, range: widen(lines.get(id)?.range, v) });
      sum.set(m.cur, (sum.get(m.cur) ?? 0) + v);
    }
    // a currency this sailing does not charge in counts as 0 for it, so the range stays honest across sailings
    for (const cur of new Set([...sum.keys(), ...totals.keys()])) totals.set(cur, widen(totals.get(cur), sum.get(cur) ?? 0));
  }
  if (picked.length > 1) for (const [cur, r] of totals) if (!picked.every((s) => [priceOf(s, q.size), s.acd, s.port, s.trucking].some((m) => m?.cur === cur))) totals.set(cur, [0, r[1]]);

  const days = picked.map((s) => s.days).filter((d): d is number => d != null);
  return {
    options: picked.map((s) => ({ sailing: s, freight: { amount: priceOf(s, q.size)!.amount * n, cur: priceOf(s, q.size)!.cur } })),
    lines: [...lines.values()],
    total: [...totals].map(([cur, range]) => ({ cur, range })).sort((a, b) => (a.cur === 'USD' ? -1 : b.cur === 'USD' ? 1 : a.cur.localeCompare(b.cur))),
    days: days.length ? [Math.min(...days), Math.max(...days)] : null,
  };
}

export const fmtAmount = (n: number) => new Intl.NumberFormat('en-US').format(Math.round(n));
export const fmtRange = ([lo, hi]: Range) => (Math.abs(hi - lo) < 1 ? fmtAmount(lo) : `${fmtAmount(lo)} – ${fmtAmount(hi)}`);
