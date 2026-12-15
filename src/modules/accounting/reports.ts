import { searchQ, searchRows } from '@/lib/search';
import 'server-only';
import { ksaDay } from '@/modules/finance/fx';
import type { ModDict } from './i18n';
import { accountingRepo, type LedgerLine } from './repo';
import { accountName, debitNature, isDay, isUuid, natural, round2, type AccountRow } from './shared';

// Reads of the books. Everything is in US dollars. Nothing here writes: pages call syncJournal() first.

export type BalanceRow = AccountRow & { debit: number; credit: number; /** in the account's natural direction */ balance: number };

/** Every account with its debit and credit totals and balance for entries dated from..to (both optional, inclusive). */
export async function accountBalances(f: { from?: string; to?: string } = {}): Promise<BalanceRow[]> {
  const [accounts, sums] = await Promise.all([accountingRepo.accounts(), accountingRepo.sums(f)]);
  return accounts.map((a) => {
    const x = sums.get(a.id) ?? { debit: 0, credit: 0 };
    return { ...a, debit: round2(x.debit), credit: round2(x.credit), balance: round2(natural(a.type, x.debit, x.credit)) };
  });
}

export type IncomeStatement = {
  from: string; to: string; revenues: BalanceRow[]; expenses: BalanceRow[]; totalRevenue: number; totalExpense: number; netProfit: number;
};
/** Revenues, expenses and net profit in dollars for a period (inclusive days). */
export async function incomeStatement(from: string, to: string): Promise<IncomeStatement> {
  const rows = await accountBalances({ from, to });
  const revenues = rows.filter((r) => r.type === 'revenue' && (r.debit || r.credit));
  const expenses = rows.filter((r) => r.type === 'expense' && (r.debit || r.credit));
  const totalRevenue = round2(revenues.reduce((a, r) => a + r.balance, 0));
  const totalExpense = round2(expenses.reduce((a, r) => a + r.balance, 0));
  return { from, to, revenues, expenses, totalRevenue, totalExpense, netProfit: round2(totalRevenue - totalExpense) };
}

export type BalanceSheet = {
  asOf: string; assets: BalanceRow[]; liabilities: BalanceRow[]; equity: BalanceRow[];
  totalAssets: number; totalLiabilities: number; /** equity accounts only */ equityAccounts: number;
  /** profit of earlier years, not yet moved to an equity account */ retained: number; /** profit from 1 January of the year to the date */ currentProfit: number;
  totalEquity: number; difference: number; balanced: boolean;
};
/** Assets, liabilities and equity as of a day. Profit to date is shown inside equity so the statement balances. */
export async function balanceSheet(asOf: string): Promise<BalanceSheet> {
  const yearStart = `${asOf.slice(0, 4)}-01-01`;
  const [rows, before] = await Promise.all([accountBalances({ to: asOf }), accountingRepo.sums({ before: yearStart })]);
  const pick = (type: string) => rows.filter((r) => r.type === type && (r.debit || r.credit));
  const sum = (list: BalanceRow[]) => round2(list.reduce((a, r) => a + r.balance, 0));
  const assets = pick('asset'), liabilities = pick('liability'), equity = pick('equity');
  const profitToDate = round2(sum(rows.filter((r) => r.type === 'revenue')) - sum(rows.filter((r) => r.type === 'expense')));
  let retained = 0;
  for (const r of rows) {
    const x = before.get(r.id);
    if (!x) continue;
    if (r.type === 'revenue') retained += x.credit - x.debit;
    if (r.type === 'expense') retained -= x.debit - x.credit;
  }
  retained = round2(retained);
  const totalAssets = sum(assets), totalLiabilities = sum(liabilities), equityAccounts = sum(equity);
  const totalEquity = round2(equityAccounts + profitToDate);
  const difference = round2(totalAssets - totalLiabilities - totalEquity);
  return {
    asOf, assets, liabilities, equity, totalAssets, totalLiabilities, equityAccounts, retained, currentProfit: round2(profitToDate - retained),
    totalEquity, difference, balanced: difference === 0,
  };
}

export type TrialRow = { account: AccountRow; openDebit: number; openCredit: number; debit: number; credit: number; closeDebit: number; closeCredit: number };
export type TrialBalance = { from: string; to: string; rows: TrialRow[]; totals: Omit<TrialRow, 'account'>; balanced: boolean };
const sides = (net: number) => (net >= 0 ? [round2(net), 0] : [0, round2(-net)]);
/** Per account: opening balance before `from`, movement inside the period, closing balance. Debit and credit totals must match. */
export async function trialBalance(from: string, to: string): Promise<TrialBalance> {
  const [accounts, opening, period] = await Promise.all([accountingRepo.accounts(), accountingRepo.sums({ before: from }), accountingRepo.sums({ from, to })]);
  const rows: TrialRow[] = [];
  const totals = { openDebit: 0, openCredit: 0, debit: 0, credit: 0, closeDebit: 0, closeCredit: 0 };
  for (const account of accounts) {
    const o = opening.get(account.id), p = period.get(account.id);
    if (!o && !p) continue;
    const openNet = (o?.debit ?? 0) - (o?.credit ?? 0);
    const debit = round2(p?.debit ?? 0), credit = round2(p?.credit ?? 0);
    const [openDebit, openCredit] = sides(openNet);
    const [closeDebit, closeCredit] = sides(openNet + debit - credit);
    const row = { account, openDebit, openCredit, debit, credit, closeDebit, closeCredit };
    rows.push(row);
    for (const k of Object.keys(totals) as (keyof typeof totals)[]) totals[k] = round2(totals[k] + row[k]);
  }
  return { from, to, rows, totals, balanced: totals.openDebit === totals.openCredit && totals.debit === totals.credit && totals.closeDebit === totals.closeCredit };
}

export type Ledger = {
  account: AccountRow; from: string; to: string; opening: number; closing: number; totalDebit: number; totalCredit: number;
  lines: (LedgerLine & { balance: number })[];
};
/** Lines of one account in a period with a running balance (in the account's natural direction). Optional customer filter. */
export async function ledger(f: { accountId: string; from: string; to: string; customerId?: string }): Promise<Ledger | null> {
  const account = await accountingRepo.account(f.accountId);
  if (!account) return null;
  const [open, lines] = await Promise.all([
    accountingRepo.sums({ before: f.from, accountId: f.accountId, customerId: f.customerId }),
    accountingRepo.ledgerLines(f),
  ]);
  const o = open.get(f.accountId) ?? { debit: 0, credit: 0 };
  const sign = debitNature(account.type) ? 1 : -1;
  const opening = round2(sign * (o.debit - o.credit));
  let balance = opening, totalDebit = 0, totalCredit = 0;
  const out = lines.map((l) => {
    balance = round2(balance + sign * (l.debit - l.credit));
    totalDebit += l.debit; totalCredit += l.credit;
    return { ...l, balance };
  });
  return { account, from: f.from, to: f.to, opening, closing: balance, totalDebit: round2(totalDebit), totalCredit: round2(totalCredit), lines: out };
}

export type CashBalance = { account: AccountRow; /** in the account's own currency */ own: number; usd: number; /** lines recorded in another currency, not counted in `own` */ otherLines: number };
/** Cash boxes and bank accounts with their balance in their own currency and in dollars, up to a day (default: today). */
export async function cashBalances(to?: string): Promise<CashBalance[]> {
  const [accounts, sums, byCur] = await Promise.all([accountingRepo.accounts(), accountingRepo.sums({ to }), accountingRepo.currencySums(to)]);
  return accounts.filter((a) => a.isCash).map((account) => {
    const x = sums.get(account.id) ?? { debit: 0, credit: 0 };
    const mine = byCur.filter((c) => c.accountId === account.id);
    const cur = account.currency ?? 'USD';
    return {
      account, usd: round2(x.debit - x.credit),
      own: round2(mine.filter((c) => c.currency === cur).reduce((a, c) => a + c.net, 0)),
      otherLines: mine.filter((c) => c.currency !== cur).reduce((a, c) => a + c.lines, 0),
    };
  });
}

// ---------------------------------------------------------------- one model for the screen, the print view and the CSV file
export type Cell = string | number | null | { t: string; ltr?: boolean; href?: string };
export type ReportRow = { cells: Cell[]; kind?: 'section' | 'total' };
export type Report = { title: string; sub: string; head: string[]; rows: ReportRow[]; warnings: string[] };
export type ReportKind = 'ledger' | 'trial' | 'income' | 'balance';
export const REPORT_KINDS: ReportKind[] = ['ledger', 'trial', 'income', 'balance'];
export type ReportQuery = { from: string; to: string; account?: string; customer?: string; /** words searched in the rows of the ledger / trial balance */ q?: string };

/** Reads from/to/account/customer from a query string; the default period is the current month to today. */
export function reportQuery(sp: { from?: string; to?: string; account?: string; customer?: string; q?: string }): ReportQuery {
  const today = ksaDay();
  const to = sp.to && isDay(sp.to) ? sp.to : today;
  let from = sp.from && isDay(sp.from) ? sp.from : `${to.slice(0, 7)}-01`;
  if (from > to) from = to;
  return { from, to, account: sp.account && isUuid(sp.account) ? sp.account : undefined, customer: sp.customer?.trim().slice(0, 40) || undefined, q: searchQ(sp.q) };
}
export const queryString = (q: ReportQuery, extra: Record<string, string> = {}) =>
  new URLSearchParams({ from: q.from, to: q.to, ...(q.account ? { account: q.account } : {}), ...(q.customer ? { customer: q.customer } : {}), ...(q.q ? { q: q.q } : {}), ...extra }).toString();

const code = (a: AccountRow): Cell => ({ t: a.code, ltr: true });

export async function buildReport(kind: ReportKind, q: ReportQuery, t: ModDict, locale: string): Promise<Report | null> {
  const period = `${q.from} → ${q.to}`;
  if (kind === 'ledger') {
    if (!q.account) return null;
    const customer = q.customer ? await accountingRepo.customerByCode(q.customer) : null;
    const l = await ledger({ accountId: q.account, from: q.from, to: q.to, customerId: customer?.id });
    if (!l) return null;
    const warnings = q.customer && !customer ? [t.errors.customer] : [];
    return {
      title: `${t.ledger.title} · ${l.account.code} ${accountName(l.account, locale)}`, sub: customer ? `${period} · ${customer.code} ${customer.name}` : period, warnings,
      head: [t.col.date, t.col.entryNo, t.col.memo, t.col.customer, t.col.debit, t.col.credit, t.col.balance],
      rows: [
        { kind: 'section', cells: [q.from, null, t.ledger.opening, null, null, null, l.opening] },
        // A search keeps the matching lines only. Each keeps its own balance (the balance after that line in the full
        // ledger), and the opening row and the totals / closing row stay those of the whole period.
        ...searchRows(l.lines, q.q, (x) => [x.entryNo, x.memo, x.note, t.source[x.source as keyof typeof t.source], x.customerCode, x.customerName, x.day]).map((x): ReportRow => ({
          cells: [x.day, { t: x.entryNo, ltr: true, href: `/${locale}/staff/accounting/journal/${x.entryId}` }, [t.source[x.source as keyof typeof t.source] ?? x.source, x.memo, x.note].filter(Boolean).join(' · '),
            x.customerCode ? `${x.customerCode} ${x.customerName ?? ''}`.trim() : null, x.debit || null, x.credit || null, x.balance],
        })),
        { kind: 'total', cells: [q.to, null, t.ledger.closing, null, l.totalDebit, l.totalCredit, l.closing] },
      ],
    };
  }
  if (kind === 'trial') {
    const tb = await trialBalance(q.from, q.to);
    const n = (r: Omit<TrialRow, 'account'>): Cell[] => [r.openDebit || null, r.openCredit || null, r.debit || null, r.credit || null, r.closeDebit || null, r.closeCredit || null];
    return {
      title: t.trial.title, sub: period, warnings: tb.balanced ? [] : [t.trial.unbalanced],
      head: [t.col.code, t.col.account, t.trial.openDebit, t.trial.openCredit, t.trial.debit, t.trial.credit, t.trial.closeDebit, t.trial.closeCredit],
      rows: [
        // a search keeps the matching accounts; the totals row is still the total of every account
        ...searchRows(tb.rows, q.q, (r) => [r.account.code, r.account.nameAr, r.account.nameEn]).map((r): ReportRow => ({ cells: [code(r.account), accountName(r.account, locale), ...n(r)] })),
        { kind: 'total', cells: [null, t.total, tb.totals.openDebit, tb.totals.openCredit, tb.totals.debit, tb.totals.credit, tb.totals.closeDebit, tb.totals.closeCredit] },
      ],
    };
  }
  const line = (r: BalanceRow): ReportRow => ({ cells: [code(r), accountName(r, locale), r.balance] });
  if (kind === 'income') {
    const is = await incomeStatement(q.from, q.to);
    return {
      title: t.statements.income, sub: period, warnings: [], head: [t.col.code, t.col.account, t.col.amountUsd],
      rows: [
        { kind: 'section', cells: [null, t.type.revenue, null] }, ...is.revenues.map(line), { kind: 'total', cells: [null, t.statements.totalRevenue, is.totalRevenue] },
        { kind: 'section', cells: [null, t.type.expense, null] }, ...is.expenses.map(line), { kind: 'total', cells: [null, t.statements.totalExpense, is.totalExpense] },
        { kind: 'total', cells: [null, is.netProfit >= 0 ? t.statements.netProfit : t.statements.netLoss, is.netProfit] },
      ],
    };
  }
  const bs = await balanceSheet(q.to);
  return {
    title: t.statements.balance, sub: `${t.statements.asOf} ${q.to}`, warnings: bs.balanced ? [] : [`${t.statements.unbalanced} (${bs.difference.toFixed(2)} USD)`],
    head: [t.col.code, t.col.account, t.col.amountUsd],
    rows: [
      { kind: 'section', cells: [null, t.type.asset, null] }, ...bs.assets.map(line), { kind: 'total', cells: [null, t.statements.totalAssets, bs.totalAssets] },
      { kind: 'section', cells: [null, t.type.liability, null] }, ...bs.liabilities.map(line), { kind: 'total', cells: [null, t.statements.totalLiabilities, bs.totalLiabilities] },
      { kind: 'section', cells: [null, t.type.equity, null] }, ...bs.equity.map(line),
      { cells: [null, t.statements.retained, bs.retained] }, { cells: [null, t.statements.currentProfit, bs.currentProfit] },
      { kind: 'total', cells: [null, t.statements.totalEquity, bs.totalEquity] },
      { kind: 'total', cells: [null, t.statements.liabilitiesAndEquity, round2(bs.totalLiabilities + bs.totalEquity)] },
    ],
  };
}

const csvCell = (c: Cell) => {
  const v = c === null ? '' : typeof c === 'number' ? c.toFixed(2) : typeof c === 'string' ? c : c.t;
  const safe = /^[=+\-@\t\r]/.test(v) && typeof c !== 'number' ? `'${v}` : v; // spreadsheets must not run a cell as a formula
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
/** The report as CSV text with a UTF-8 BOM, so Excel opens Arabic correctly. */
export const reportCsv = (r: Report) =>
  '﻿' + [[r.title], [r.sub], [], r.head, ...r.rows.map((x) => x.cells)].map((row) => (row as Cell[]).map(csvCell).join(',')).join('\r\n') + '\r\n';
