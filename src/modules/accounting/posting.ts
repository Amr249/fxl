import 'server-only';
import { getDb, schema as s } from '@/db';
import { randomDigits } from '@/lib/crypto';
import { accountingRepo, type Conn } from './repo';
import { round2, SYSTEM_KEYS, type AccountRow, type SystemKey } from './shared';

// The standard accounts automatic entries post to. Created the first time the books are used; the accountant may rename and re-code them.
const SEED: Record<SystemKey, { code: string; nameAr: string; nameEn: string; type: string; isCash?: boolean; currency?: string; country?: string }> = {
  cash_main: { code: '1100', nameAr: 'الصندوق الرئيسي', nameEn: 'Main cash', type: 'asset', isCash: true, currency: 'USD', country: 'SA' },
  receivable: { code: '1200', nameAr: 'ذمم العملاء', nameEn: 'Customers receivable', type: 'asset' },
  transfers_in_transit: { code: '1300', nameAr: 'حوالات في الطريق', nameEn: 'Transfers in transit', type: 'asset' },
  payables: { code: '2100', nameAr: 'ذمم الموردين والدائنين', nameEn: 'Suppliers payable', type: 'liability' },
  equity_opening: { code: '3100', nameAr: 'رأس المال والأرصدة الافتتاحية', nameEn: 'Capital and opening balances', type: 'equity' },
  revenue_shipping: { code: '4100', nameAr: 'إيرادات الشحن', nameEn: 'Shipping revenue', type: 'revenue' },
  revenue_purchase: { code: '4200', nameAr: 'إيرادات الشراء والتوريد', nameEn: 'Purchasing revenue', type: 'revenue' },
  revenue_other: { code: '4900', nameAr: 'إيرادات أخرى', nameEn: 'Other revenue', type: 'revenue' },
  shipping_costs: { code: '5100', nameAr: 'تكاليف الشحن والتخليص', nameEn: 'Shipping and clearance costs', type: 'expense' },
  supplier_costs: { code: '5200', nameAr: 'مدفوعات الموردين', nameEn: 'Supplier payments', type: 'expense' },
  general_expenses: { code: '5300', nameAr: 'مصروفات عمومية وإدارية', nameEn: 'General expenses', type: 'expense' },
  fx_difference: { code: '5900', nameAr: 'فروقات العملة', nameEn: 'Exchange differences', type: 'expense' },
};

export type SystemAccounts = Record<SystemKey, AccountRow>;

/** The system accounts, creating the missing ones (the whole standard chart when the books are empty). Safe to call often. */
export async function ensureChart(db?: Conn): Promise<SystemAccounts> {
  const d = db ?? (await getDb());
  const load = async () => (await accountingRepo.accounts(d));
  let all = await load();
  const have = new Set(all.map((a) => a.systemKey).filter(Boolean));
  const missing = SYSTEM_KEYS.filter((k) => !have.has(k));
  if (missing.length) {
    const codes = new Set(all.map((a) => a.code));
    for (const k of missing) {
      const def = SEED[k];
      let code = def.code;
      while (codes.has(code)) code = String(Number(code) + 1); // the accountant already used this code
      codes.add(code);
      await d.insert(s.accounts).values({
        code, nameAr: def.nameAr, nameEn: def.nameEn, type: def.type, isCash: def.isCash ?? false, currency: def.currency ?? null, country: def.country ?? null, systemKey: k,
      }).onConflictDoNothing();
    }
    all = await load();
  }
  const out = {} as SystemAccounts;
  for (const a of all) if (a.systemKey && (SYSTEM_KEYS as readonly string[]).includes(a.systemKey)) out[a.systemKey as SystemKey] = a;
  for (const k of SYSTEM_KEYS) if (!out[k]) throw new Error(`system account missing: ${k}`);
  return out;
}

export type LineIn = {
  accountId: string; side: 'debit' | 'credit'; usd: number; amount: number; currency: string; rate: number; customerId?: string | null; note?: string | null;
};

/** Dollars on the debit side minus dollars on the credit side. */
export const imbalance = (lines: LineIn[]) => round2(lines.reduce((a, l) => a + (l.side === 'debit' ? l.usd : -l.usd), 0));

/**
 * Makes the entry balance to the cent by putting a small rounding remainder on the last line.
 * Returns null when the difference is larger than `tolerance` dollars (a real mistake, not rounding).
 */
export function settle(lines: LineIn[], tolerance = 0.02): LineIn[] | null {
  const out = lines.map((l) => ({ ...l, usd: round2(l.usd) }));
  const diff = imbalance(out);
  if (diff === 0) return out;
  if (Math.abs(diff) > tolerance + 1e-9 || !out.length) return null;
  const last = out[out.length - 1];
  last.usd = round2(last.side === 'debit' ? last.usd - diff : last.usd + diff);
  return last.usd > 0 ? out : null;
}

const yymm = (day: string) => day.slice(2, 4) + day.slice(5, 7);

/**
 * Writes one journal entry with its lines. Call inside a transaction.
 * Returns null when an entry for the same (source, sourceId) already exists, so automatic posting can run many times.
 * Throws when the lines do not balance to the cent: callers balance them first (see `settle`).
 */
export async function insertEntry(tx: Conn, e: {
  day: string; memo: string; source: string; sourceId?: string | null; reversedId?: string | null; createdBy?: string | null; lines: LineIn[];
}): Promise<{ id: string; entryNo: string } | null> {
  const lines = e.lines.filter((l) => round2(l.usd) > 0);
  if (lines.length < 2 || imbalance(lines) !== 0) throw new Error(`journal entry does not balance (${e.source} ${e.sourceId ?? ''})`);
  for (let i = 0; i < 20; i++) {
    const entryNo = `JE-${yymm(e.day)}-${randomDigits(i < 10 ? 4 : 6)}`;
    const [row] = await tx.insert(s.journalEntries).values({
      entryNo, day: e.day, memo: e.memo.slice(0, 500), source: e.source, sourceId: e.sourceId ?? null, reversedId: e.reversedId ?? null, createdBy: e.createdBy ?? null,
    }).onConflictDoNothing().returning({ id: s.journalEntries.id, entryNo: s.journalEntries.entryNo });
    if (!row) {
      if (e.sourceId && (await accountingRepo.sourceExists(tx, e.source, e.sourceId))) return null; // already posted
      continue; // the number was taken: try another
    }
    await tx.insert(s.journalLines).values(lines.map((l) => ({
      entryId: row.id, accountId: l.accountId, debit: l.side === 'debit' ? round2(l.usd).toFixed(2) : '0', credit: l.side === 'credit' ? round2(l.usd).toFixed(2) : '0',
      currency: l.currency, amount: round2(l.amount).toFixed(2), rate: String(l.rate), customerId: l.customerId ?? null, note: l.note?.slice(0, 300) || null,
    })));
    return row;
  }
  throw new Error('could not allocate a journal entry number');
}

/** Cancels an entry with a new one that swaps its sides. Returns null when it was already cancelled. */
export async function reverseEntry(tx: Conn, entryId: string, o: { day: string; memo: string; createdBy?: string | null }) {
  const lines = await accountingRepo.rawLines(entryId, tx);
  if (lines.length < 2) return null;
  return insertEntry(tx, {
    day: o.day, memo: o.memo, source: 'reversal', sourceId: entryId, reversedId: entryId, createdBy: o.createdBy ?? null,
    lines: lines.map((l) => {
      const wasDebit = Number(l.debit) > 0;
      return {
        accountId: l.accountId, side: wasDebit ? 'credit' as const : 'debit' as const, usd: Number(wasDebit ? l.debit : l.credit),
        amount: Number(l.amount), currency: l.currency, rate: Number(l.rate), customerId: l.customerId, note: l.note,
      };
    }),
  });
}
