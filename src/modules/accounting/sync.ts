import 'server-only';
import { and, asc, eq, gt, inArray, isNotNull, isNull, notInArray, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { getDb, schema as s } from '@/db';
import { ksaDay, rateOn, toUsd } from '@/modules/finance/fx';
import { closedMonths } from './periods';
import { ensureChart, insertEntry, reverseEntry, settle, type LineIn, type SystemAccounts } from './posting';
import type { Db } from './repo';
import { round2 } from './shared';

// Automatic journal entries: every money document becomes one balanced entry, once.
// The unique index on (source, source_id) makes this safe to run from many requests at the same time and as often as wanted.
//
// A document that changes after it was posted (edited, un-approved, rejected, voided, deleted) is followed by the books:
// its entry is cancelled by a reversing entry and, when the document still counts, a new entry is written with the new figures.
// The cancelled entry keeps its figures; only its source_id becomes `<document id>#<its entry no>` in the same transaction,
// which frees (source, document id) for the new entry. So an entry whose source_id is exactly the document id is always the live one.

export type WaitingDoc = { source: string; id: string; no: string; day: string; currency: string };
export type SyncResult = {
  /** Entries written by this run. */
  posted: number;
  /** Documents not posted because no exchange rate exists for their currency on or before their day. */
  waiting: WaitingDoc[];
  /** Documents dated in a closed month that were never posted (reopen the month to post them). */
  closedSkipped: number;
  /** True when a batch limit was hit: run again to post the rest. */
  more: boolean;
};

const BATCH = 150; // documents of each kind per run, so one request never runs too long
const AUTO = ['invoice', 'payment', 'entry', 'supplier_payment', 'transfer']; // sources that follow a document
const je = s.journalEntries;
const jl = s.journalLines;

/** Left join that finds the live journal entry of a document; rows where it is null are not posted yet. */
const posted = (source: string, idText: SQL) => and(eq(je.source, source), eq(je.sourceId, idText));
/** Live (not cancelled) automatic entries of one kind. */
const live = (source: string) => and(eq(je.source, source), sql`position('#' in ${je.sourceId}) = 0`);
const uuid = (id: string) => sql`${id}::uuid`;

type EntryIn = Parameters<typeof insertEntry>[1];
/** What to do with a document: write this entry, leave it (closed month / no rate yet), or nothing to write. */
type Plan = { t: 'post'; e: EntryIn } | { t: 'closed' } | { t: 'wait'; doc: WaitingDoc } | { t: 'none' };
const NONE: Plan = { t: 'none' };
/** A live entry that no longer matches its document. `docId` is null when the document is gone. */
type Stale = { entryId: string; entryNo: string; day: string; memo: string; sourceId: string | null; docId: string | null };
const staleCols = (docId: SQL<string | null>) => ({ entryId: je.id, entryNo: je.entryNo, day: je.day, memo: je.memo, sourceId: je.sourceId, docId });

type Ctx = {
  db: Db;
  sys: SystemAccounts;
  out: SyncResult;
  rate: (currency: string, day: string) => Promise<number | null>;
  open: (day: string) => boolean;
  post: (e: EntryIn) => Promise<void>;
  cashFor: (currency: string) => string;
};

export async function syncJournal(): Promise<SyncResult> {
  const db = await getDb();
  const sys = await ensureChart(db);
  const closed = await closedMonths(db);
  const out: SyncResult = { posted: 0, waiting: [], closedSkipped: 0, more: false };
  const rates = new Map<string, number | null>();
  const rate = async (currency: string, day: string) => {
    const k = `${currency}|${day}`;
    if (!rates.has(k)) rates.set(k, await rateOn(currency, day, db));
    return rates.get(k) ?? null;
  };
  const cash = (await db.select({ id: s.accounts.id, code: s.accounts.code, currency: s.accounts.currency, systemKey: s.accounts.systemKey })
    .from(s.accounts).where(and(eq(s.accounts.isCash, true), eq(s.accounts.active, true))).orderBy(asc(s.accounts.code)));
  /** Where money in a currency lands when the document names no account: the first cash/bank account of that currency, else the main cash box. */
  const cashFor = (currency: string) => cash.find((a) => a.currency === currency)?.id ?? sys.cash_main.id;
  const open = (day: string) => !closed.has(day.slice(0, 7));
  const post = async (e: EntryIn) => {
    const lines = settle(e.lines);
    if (!lines) throw new Error(`automatic entry does not balance (${e.source} ${e.sourceId})`);
    const row = await db.transaction((tx) => insertEntry(tx, { ...e, lines }));
    if (row) out.posted++;
  };
  const c: Ctx = { db, sys, out, rate, open, post, cashFor };

  await releaseCancelled(db);
  // each kind: first follow the documents that changed since they were posted, then post the new ones
  await syncInvoices(c);
  await syncPayments(c); // after invoices: a payment is booked at the rate of its invoice's live entry
  await syncFinEntries(c);
  await syncSupplierPayments(c);
  await syncTransfers(c);
  return out;
}

/**
 * Keeps the rule "source_id = document id means live": an automatic entry that already has a reversal but still holds
 * its document's id (voided invoices reversed before this rule existed) gives the id back, so the document can be posted again.
 */
async function releaseCancelled(db: Db) {
  await db.update(je).set({ sourceId: sql`${je.sourceId} || '#' || ${je.entryNo}` })
    .where(and(inArray(je.source, AUTO), sql`position('#' in ${je.sourceId}) = 0`, sql`exists (select 1 from ${je} r where r.reversed_id = ${je.id})`));
}

/** Posts documents that have no entry yet. */
async function postNew<R>(c: Ctx, rows: R[], plan: (r: R) => Promise<Plan> | Plan) {
  if (rows.length === BATCH) c.out.more = true;
  for (const r of rows) {
    const p = await plan(r);
    if (p.t === 'closed') c.out.closedSkipped++;
    else if (p.t === 'wait') c.out.waiting.push(p.doc);
    else if (p.t === 'post') await c.post(p.e);
  }
}

/**
 * Follows documents that changed after posting: cancels the old entry (on its own day, or today when that month is closed)
 * and writes the new one, all in one transaction. A document that no longer counts is only cancelled.
 * When the new entry cannot be written yet (its month is closed, or no rate) the old entry stays untouched, so the books never lose the document.
 */
async function repair<R>(c: Ctx, stale: Stale[], load: (ids: string[]) => Promise<R[]>, key: (r: R) => string, plan: (r: R) => Promise<Plan> | Plan) {
  if (stale.length === BATCH) c.out.more = true;
  if (!stale.length) return;
  const ids = [...new Set(stale.map((x) => x.docId).filter((v): v is string => !!v))];
  const docs = new Map((ids.length ? await load(ids) : []).map((r) => [key(r), r]));
  const today = ksaDay();
  const seen = new Set<string>();
  for (const x of stale) {
    if (seen.has(x.entryId) || !x.sourceId) continue;
    seen.add(x.entryId);
    const doc = x.docId ? docs.get(x.docId) : undefined;
    const p = doc ? await plan(doc) : NONE; // not loaded = gone or no longer counts
    if (p.t === 'closed') { c.out.closedSkipped++; continue; }
    if (p.t === 'wait') { c.out.waiting.push(p.doc); continue; }
    const day = c.open(x.day) ? x.day : c.open(today) ? today : null;
    if (!day) { c.out.closedSkipped++; continue; }
    const lines = p.t === 'post' ? settle(p.e.lines) : null;
    if (p.t === 'post' && !lines) throw new Error(`automatic entry does not balance (${p.e.source} ${p.e.sourceId})`);
    c.out.posted += await c.db.transaction(async (tx) => {
      const rev = await reverseEntry(tx, x.entryId, { day, memo: x.memo });
      if (!rev) return 0; // another request cancelled it first
      await tx.update(je).set({ sourceId: `${x.sourceId}#${x.entryNo}` }).where(eq(je.id, x.entryId));
      if (p.t !== 'post' || !lines) return 1;
      return (await insertEntry(tx, { ...p.e, lines })) ? 2 : 1;
    });
  }
}

// ---------------------------------------------------------------- invoices
/** Approved invoice: the customer owes us (debit receivable), we earned revenue of its kind (credit). */
async function syncInvoices(c: Ctx) {
  const inv = s.invoices;
  const { sys } = c;
  const rows = (where: SQL) => c.db.select({ id: inv.id, no: inv.invoiceNo, customerId: inv.customerId, currency: inv.currency, total: inv.total, kind: inv.kind, issuedAt: inv.issuedAt })
    .from(inv).leftJoin(je, posted('invoice', sql`${inv.id}::text`))
    .where(and(where, notInArray(inv.status, ['draft', 'void']), gt(inv.total, '0'))).orderBy(asc(inv.issuedAt)).limit(BATCH);
  const plan = async (r: Awaited<ReturnType<typeof rows>>[number]): Promise<Plan> => {
    const day = ksaDay(r.issuedAt);
    if (!c.open(day)) return { t: 'closed' };
    const rt = await c.rate(r.currency, day);
    if (!rt) return { t: 'wait', doc: { source: 'invoice', id: r.id, no: r.no, day, currency: r.currency } };
    const amount = Number(r.total);
    const usd = toUsd(amount, rt);
    if (usd <= 0) return NONE;
    const revenue = r.kind === 'shipping' ? sys.revenue_shipping : r.kind === 'purchase' ? sys.revenue_purchase : sys.revenue_other;
    const base = { amount, currency: r.currency, rate: rt, usd };
    return { t: 'post', e: {
      day, memo: r.no, source: 'invoice', sourceId: r.id,
      lines: [{ ...base, accountId: sys.receivable.id, side: 'debit', customerId: r.customerId }, { ...base, accountId: revenue.id, side: 'credit' }],
    } };
  };

  // posted, then voided / returned to draft / deleted, or its total, currency, kind or customer edited
  const dr = alias(jl, 'dr');
  const cr = alias(jl, 'cr');
  const stale = await c.db.select(staleCols(sql<string | null>`${inv.id}::text`)).from(je)
    .leftJoin(dr, and(eq(dr.entryId, je.id), gt(dr.debit, '0'))).leftJoin(cr, and(eq(cr.entryId, je.id), gt(cr.credit, '0')))
    .leftJoin(inv, eq(je.sourceId, sql`${inv.id}::text`))
    .where(and(live('invoice'), sql`(${inv.id} is null or ${inv.status} in ('draft', 'void') or ${inv.total} <= 0
      or abs(${dr.amount} - ${inv.total}) > 0.01 or ${dr.currency} <> ${inv.currency} or ${dr.customerId} is distinct from ${inv.customerId}
      or ${cr.accountId} <> (case ${inv.kind} when 'shipping' then ${uuid(sys.revenue_shipping.id)} when 'purchase' then ${uuid(sys.revenue_purchase.id)} else ${uuid(sys.revenue_other.id)} end))`))
    .limit(BATCH);
  await repair(c, stale, (ids) => rows(inArray(inv.id, ids)), (r) => r.id, plan);
  await postNew(c, await rows(isNull(je.id)), plan);
}

// ---------------------------------------------------------------- customer payments
/**
 * Confirmed customer payment: money in (debit cash), the customer owes less (credit receivable).
 * The receivable is credited at the rate the invoice was posted with, so a paid invoice leaves nothing behind;
 * the difference between the two rates goes to exchange differences.
 */
async function syncPayments(c: Ctx) {
  const p = s.payments;
  const { sys } = c;
  const rows = async (where: SQL) => {
    const list = await c.db.select({
      id: p.id, invoiceId: p.invoiceId, customerId: p.customerId, amount: p.amount, currency: p.currency, paidAt: p.paidAt, createdAt: p.createdAt,
      no: s.invoices.invoiceNo, invoiceCurrency: s.invoices.currency,
    }).from(p).innerJoin(s.invoices, eq(s.invoices.id, p.invoiceId)).leftJoin(je, posted('payment', sql`${p.id}::text`))
      .where(and(where, eq(p.status, 'paid'), gt(p.amount, '0'))).orderBy(asc(p.createdAt)).limit(BATCH);
    if (!list.length) return [];
    // the rate each invoice was posted with (its live entry)
    const invRates = new Map<string, number>();
    const posts = await c.db.select({ sourceId: je.sourceId, rate: jl.rate }).from(je).innerJoin(jl, eq(jl.entryId, je.id))
      .where(and(eq(je.source, 'invoice'), inArray(je.sourceId, [...new Set(list.map((r) => r.invoiceId))]), gt(jl.debit, '0')));
    for (const x of posts) if (x.sourceId) invRates.set(x.sourceId, Number(x.rate));
    return list.map((r) => ({ ...r, invRate: invRates.get(r.invoiceId) }));
  };
  const plan = async (r: Awaited<ReturnType<typeof rows>>[number]): Promise<Plan> => {
    const day = ksaDay(r.paidAt ?? r.createdAt);
    if (!c.open(day)) return { t: 'closed' };
    const rt = await c.rate(r.currency, day);
    if (!rt) return { t: 'wait', doc: { source: 'payment', id: r.id, no: r.no, day, currency: r.currency } };
    const amount = Number(r.amount);
    const usdIn = toUsd(amount, rt);
    if (usdIn <= 0) return NONE;
    const invRate = r.currency === r.invoiceCurrency ? r.invRate ?? rt : rt;
    const usdOwed = toUsd(amount, invRate);
    const diff = round2(usdIn - usdOwed); // more dollars than booked = gain (credit), fewer = loss (debit)
    const lines: LineIn[] = [
      { accountId: c.cashFor(r.currency), side: 'debit', usd: usdIn, amount, currency: r.currency, rate: rt },
      { accountId: sys.receivable.id, side: 'credit', usd: usdOwed, amount, currency: r.currency, rate: invRate, customerId: r.customerId },
    ];
    if (diff !== 0) lines.push({ accountId: sys.fx_difference.id, side: diff > 0 ? 'credit' : 'debit', usd: Math.abs(diff), amount: Math.abs(diff), currency: 'USD', rate: 1 });
    return { t: 'post', e: { day, memo: r.no, source: 'payment', sourceId: r.id, lines } };
  };

  // posted, then no longer paid (rejected / failed / deleted), or its amount, currency or customer changed.
  // Compared on the receivable line in the payment's own currency, so a later change of rates or cash accounts never re-posts it.
  const cr = alias(jl, 'cr');
  const stale = await c.db.select(staleCols(sql<string | null>`${p.id}::text`)).from(je)
    .leftJoin(cr, and(eq(cr.entryId, je.id), eq(cr.accountId, sys.receivable.id), gt(cr.credit, '0')))
    .leftJoin(p, eq(je.sourceId, sql`${p.id}::text`))
    .where(and(live('payment'), sql`(${p.id} is null or ${p.status} <> 'paid' or ${p.amount} <= 0
      or abs(${cr.amount} - ${p.amount}) > 0.01 or ${cr.currency} <> ${p.currency} or ${cr.customerId} is distinct from ${p.customerId})`))
    .limit(BATCH);
  await repair(c, stale, (ids) => rows(inArray(p.id, ids)), (r) => r.id, plan);
  await postNew(c, await rows(isNull(je.id)), plan);
}

// ---------------------------------------------------------------- revenues and expenses
/** Approved expense: debit its category's account, credit the cash account it was paid from. Approved revenue: the other way round. */
async function syncFinEntries(c: Ctx) {
  const f = s.finEntries;
  const cat = s.finCategories;
  const { sys } = c;
  const rows = (where: SQL) => c.db.select({
    id: f.id, no: f.entryNo, kind: f.kind, day: f.day, amount: f.amount, currency: f.currency, rate: f.rate, amountUsd: f.amountUsd, cashAccountId: f.cashAccountId,
    costType: f.costType, containerId: f.containerId, party: f.party, description: f.description, categoryAccountId: cat.accountId,
  }).from(f).leftJoin(cat, eq(cat.id, f.categoryId)).leftJoin(je, posted('entry', sql`${f.id}::text`))
    .where(and(where, eq(f.status, 'approved'), gt(f.amountUsd, '0'))).orderBy(asc(f.day)).limit(BATCH);
  const plan = (r: Awaited<ReturnType<typeof rows>>[number]): Plan => {
    if (!c.open(r.day)) return { t: 'closed' };
    const base = { amount: Number(r.amount), currency: r.currency, rate: Number(r.rate), usd: Number(r.amountUsd) };
    const cashId = r.cashAccountId ?? sys.cash_main.id;
    const expense = r.kind === 'expense';
    const other = r.categoryAccountId ?? (expense ? (r.costType || r.containerId ? sys.shipping_costs.id : sys.general_expenses.id) : sys.revenue_other.id);
    if (other === cashId) return NONE; // a category tied to the cash account itself: nothing to post
    const note = [r.party, r.description].filter(Boolean).join(' · ');
    return { t: 'post', e: {
      day: r.day, memo: `${r.no} ${r.description}`.trim(), source: 'entry', sourceId: r.id,
      lines: expense
        ? [{ ...base, accountId: other, side: 'debit', note }, { ...base, accountId: cashId, side: 'credit' }]
        : [{ ...base, accountId: cashId, side: 'debit' }, { ...base, accountId: other, side: 'credit', note }],
    } };
  };

  // posted, then un-approved / rejected / deleted, or its day, amount, currency, dollars, category account or cash account changed
  const dr = alias(jl, 'dr');
  const cr = alias(jl, 'cr');
  const other = sql`coalesce(${cat.accountId}, case when ${f.kind} = 'expense'
    then (case when coalesce(${f.costType}, '') <> '' or ${f.containerId} is not null then ${uuid(sys.shipping_costs.id)} else ${uuid(sys.general_expenses.id)} end)
    else ${uuid(sys.revenue_other.id)} end)`;
  const stale = await c.db.select(staleCols(sql<string | null>`${f.id}::text`)).from(je)
    .leftJoin(dr, and(eq(dr.entryId, je.id), gt(dr.debit, '0'))).leftJoin(cr, and(eq(cr.entryId, je.id), gt(cr.credit, '0')))
    .leftJoin(f, eq(je.sourceId, sql`${f.id}::text`)).leftJoin(cat, eq(cat.id, f.categoryId))
    .where(and(live('entry'), sql`(${f.id} is null or ${f.status} <> 'approved' or ${f.amountUsd} <= 0 or ${je.day} <> ${f.day}
      or abs(${dr.amount} - ${f.amount}) > 0.01 or ${dr.currency} <> ${f.currency} or abs(${dr.debit} - ${f.amountUsd}) > 0.01
      or (case when ${f.kind} = 'expense' then ${dr.accountId} else ${cr.accountId} end) <> ${other}
      or (case when ${f.kind} = 'expense' then ${cr.accountId} else ${dr.accountId} end) <> coalesce(${f.cashAccountId}, ${uuid(sys.cash_main.id)}))`))
    .limit(BATCH);
  await repair(c, stale, (ids) => rows(inArray(f.id, ids)), (r) => r.id, plan);
  await postNew(c, await rows(isNull(je.id)), plan);
}

// ---------------------------------------------------------------- supplier payments
/** Money paid to a supplier for a purchase order: debit supplier payments, credit cash. */
async function syncSupplierPayments(c: Ctx) {
  const sp = s.supplierPayments;
  const { sys } = c;
  const rows = (where: SQL) => c.db.select({ id: sp.id, amount: sp.amount, currency: sp.currency, paidAt: sp.paidAt, reference: sp.reference, orderNo: s.orders.orderNo })
    .from(sp).innerJoin(s.orders, eq(s.orders.id, sp.orderId)).leftJoin(je, posted('supplier_payment', sql`${sp.id}::text`))
    .where(and(where, eq(sp.status, 'paid'), gt(sp.amount, '0'))).orderBy(asc(sp.paidAt)).limit(BATCH);
  const plan = async (r: Awaited<ReturnType<typeof rows>>[number]): Promise<Plan> => {
    const day = ksaDay(r.paidAt);
    if (!c.open(day)) return { t: 'closed' };
    const rt = await c.rate(r.currency, day);
    if (!rt) return { t: 'wait', doc: { source: 'supplier_payment', id: String(r.id), no: r.orderNo, day, currency: r.currency } };
    const amount = Number(r.amount);
    const usd = toUsd(amount, rt);
    if (usd <= 0) return NONE;
    const base = { amount, currency: r.currency, rate: rt, usd };
    return { t: 'post', e: {
      day, memo: [r.orderNo, r.reference].filter(Boolean).join(' · '), source: 'supplier_payment', sourceId: String(r.id),
      lines: [{ ...base, accountId: sys.supplier_costs.id, side: 'debit' }, { ...base, accountId: c.cashFor(r.currency), side: 'credit' }],
    } };
  };

  // posted, then no longer paid or deleted (with its order), or its amount or currency changed
  const dr = alias(jl, 'dr');
  const stale = await c.db.select(staleCols(sql<string | null>`${sp.id}::text`)).from(je)
    .leftJoin(dr, and(eq(dr.entryId, je.id), gt(dr.debit, '0'))).leftJoin(sp, eq(je.sourceId, sql`${sp.id}::text`))
    .where(and(live('supplier_payment'), sql`(${sp.id} is null or ${sp.status} <> 'paid' or ${sp.amount} <= 0
      or abs(${dr.amount} - ${sp.amount}) > 0.01 or ${dr.currency} <> ${sp.currency})`))
    .limit(BATCH);
  await repair(c, stale, (ids) => rows(inArray(sp.id, ids.map(Number))), (r) => String(r.id), plan);
  await postNew(c, await rows(isNull(je.id)), plan);
}

// ---------------------------------------------------------------- transfers
/**
 * Transfer between two cash/bank accounts, in two steps:
 * sent → debit transfers in transit, credit the sending account;
 * received → debit the receiving account, credit transfers in transit with what was sent, the difference to exchange differences.
 */
async function syncTransfers(c: Ctx) {
  const t = s.finTransfers;
  const { sys } = c;
  const dr = alias(jl, 'dr');
  const cr = alias(jl, 'cr');

  // ---- sent side
  const sentRows = (where: SQL) => c.db.select({ id: t.id, no: t.transferNo, from: t.fromAccountId, day: t.sentOn, amount: t.sentAmount, currency: t.sentCurrency, rate: t.sentRate })
    .from(t).leftJoin(je, posted('transfer', sql`${t.id}::text`)).where(and(where, gt(t.sentAmount, '0'))).orderBy(asc(t.sentOn)).limit(BATCH);
  const sentPlan = async (r: Awaited<ReturnType<typeof sentRows>>[number]): Promise<Plan> => {
    if (!c.open(r.day)) return { t: 'closed' };
    const rt = Number(r.rate) > 0 && (r.currency === 'USD' || Number(r.rate) !== 1) ? Number(r.rate) : await c.rate(r.currency, r.day);
    if (!rt) return { t: 'wait', doc: { source: 'transfer', id: r.id, no: r.no, day: r.day, currency: r.currency } };
    const amount = Number(r.amount);
    const base = { amount, currency: r.currency, rate: rt, usd: toUsd(amount, rt) };
    if (base.usd <= 0) return NONE;
    return { t: 'post', e: {
      day: r.day, memo: r.no, source: 'transfer', sourceId: r.id,
      lines: [{ ...base, accountId: sys.transfers_in_transit.id, side: 'debit' }, { ...base, accountId: r.from, side: 'credit' }],
    } };
  };
  // posted, then deleted, or its day, amount, currency, sending account or (when the transfer carries its own rate) dollars changed
  const staleSent = await c.db.select(staleCols(sql<string | null>`${t.id}::text`)).from(je)
    .leftJoin(dr, and(eq(dr.entryId, je.id), gt(dr.debit, '0'))).leftJoin(cr, and(eq(cr.entryId, je.id), gt(cr.credit, '0')))
    .leftJoin(t, eq(je.sourceId, sql`${t.id}::text`))
    .where(and(live('transfer'), sql`position(':' in ${je.sourceId}) = 0`, sql`(${t.id} is null or ${t.sentAmount} <= 0 or ${je.day} <> ${t.sentOn}
      or abs(${dr.amount} - ${t.sentAmount}) > 0.01 or ${dr.currency} <> ${t.sentCurrency} or ${cr.accountId} <> ${t.fromAccountId}
      or (${t.sentRate} > 0 and (${t.sentCurrency} = 'USD' or ${t.sentRate} <> 1) and abs(${dr.debit} - round(${t.sentAmount} * ${t.sentRate}, 2)) > 0.01))`))
    .limit(BATCH);
  await repair(c, staleSent, (ids) => sentRows(inArray(t.id, ids)), (r) => r.id, sentPlan);
  await postNew(c, await sentRows(isNull(je.id)), sentPlan);

  // ---- received side: only once the sent side is in the books, so the transit account is cleared with the same dollars
  const sent = alias(je, 'sent_entry');
  const sentDr = alias(jl, 'sent_dr');
  const gotRows = (where: SQL) => c.db.select({
    id: t.id, no: t.transferNo, to: t.toAccountId, sentOn: t.sentOn, receivedOn: t.receivedOn, amount: t.receivedAmount, currency: t.receivedCurrency, rate: t.receivedRate,
    sentCurrency: t.sentCurrency, sentEntryId: sent.id,
  }).from(t).innerJoin(sent, and(eq(sent.source, 'transfer'), eq(sent.sourceId, sql`${t.id}::text`)))
    .leftJoin(je, posted('transfer', sql`${t.id}::text || ':in'`))
    .where(and(where, inArray(t.status, ['matched', 'mismatch']), isNotNull(t.receivedAmount), gt(t.receivedAmount, '0'))).limit(BATCH);
  const gotPlan = async (r: Awaited<ReturnType<typeof gotRows>>[number]): Promise<Plan> => {
    const day = r.receivedOn ?? r.sentOn;
    const currency = r.currency ?? r.sentCurrency;
    if (!c.open(day)) return { t: 'closed' };
    const rt = r.rate && Number(r.rate) > 0 ? Number(r.rate) : await c.rate(currency, day);
    if (!rt) return { t: 'wait', doc: { source: 'transfer', id: r.id, no: r.no, day, currency } };
    const [sentLine] = await c.db.select({ debit: jl.debit, amount: jl.amount, currency: jl.currency, rate: jl.rate })
      .from(jl).where(and(eq(jl.entryId, r.sentEntryId), gt(jl.debit, '0'))).limit(1);
    if (!sentLine) return NONE;
    const amount = Number(r.amount);
    const usdIn = toUsd(amount, rt);
    const usdSent = Number(sentLine.debit);
    if (usdIn <= 0) return NONE;
    const diff = round2(usdIn - usdSent);
    const lines: LineIn[] = [
      { accountId: r.to, side: 'debit', usd: usdIn, amount, currency, rate: rt },
      { accountId: sys.transfers_in_transit.id, side: 'credit', usd: usdSent, amount: Number(sentLine.amount), currency: sentLine.currency, rate: Number(sentLine.rate) },
    ];
    if (diff !== 0) lines.push({ accountId: sys.fx_difference.id, side: diff > 0 ? 'credit' : 'debit', usd: Math.abs(diff), amount: Math.abs(diff), currency: 'USD', rate: 1 });
    return { t: 'post', e: { day, memo: r.no, source: 'transfer', sourceId: `${r.id}:in`, lines } };
  };
  // posted, then the transfer was deleted or is no longer received, its sent entry was cancelled or re-posted with other dollars,
  // or the received day, amount, currency, account or (when the transfer carries its own rate) dollars changed
  const transit = alias(jl, 'transit');
  const staleGot = await c.db.select(staleCols(sql<string | null>`${t.id}::text`)).from(je)
    .leftJoin(dr, and(eq(dr.entryId, je.id), gt(dr.debit, '0'), sql`${dr.accountId} <> ${uuid(sys.fx_difference.id)}`))
    .leftJoin(transit, and(eq(transit.entryId, je.id), gt(transit.credit, '0'), eq(transit.accountId, sys.transfers_in_transit.id)))
    .leftJoin(t, eq(je.sourceId, sql`${t.id}::text || ':in'`))
    .leftJoin(sent, and(eq(sent.source, 'transfer'), eq(sent.sourceId, sql`${t.id}::text`)))
    .leftJoin(sentDr, and(eq(sentDr.entryId, sent.id), gt(sentDr.debit, '0')))
    .where(and(live('transfer'), sql`${je.sourceId} like '%:in'`, sql`(${t.id} is null or ${sent.id} is null or ${t.status} not in ('matched', 'mismatch')
      or ${t.receivedAmount} is null or ${t.receivedAmount} <= 0 or ${je.day} <> coalesce(${t.receivedOn}, ${t.sentOn})
      or abs(${dr.amount} - ${t.receivedAmount}) > 0.01 or ${dr.currency} <> coalesce(${t.receivedCurrency}, ${t.sentCurrency}) or ${dr.accountId} <> ${t.toAccountId}
      or abs(${transit.credit} - ${sentDr.debit}) > 0.01
      or (${t.receivedRate} > 0 and abs(${dr.debit} - round(${t.receivedAmount} * ${t.receivedRate}, 2)) > 0.01))`))
    .limit(BATCH);
  await repair(c, staleGot, (ids) => gotRows(inArray(t.id, ids)), (r) => r.id, gotPlan);
  await postNew(c, await gotRows(isNull(je.id)), gotPlan);
}

/** For pages: run the sync and never throw. */
export async function runSync(): Promise<{ result: SyncResult | null; error: string | null }> {
  try {
    return { result: await syncJournal(), error: null };
  } catch (e) {
    console.error('accounting sync failed', e);
    return { result: null, error: e instanceof Error ? e.message : 'sync failed' };
  }
}
