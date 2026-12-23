import 'server-only';
import { and, asc, count, desc, eq, gt, ilike, inArray, isNotNull, isNull, lt, lte, ne, notInArray, or, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { z } from 'zod';
import { getDb, schema as s } from '@/db';
import { ksaDay as dayOf } from '@/modules/crm/dates';
import { canSeeAcdValues } from '@/modules/acd/access';
import { ACD_FILTERS, ACD_UNDECIDED } from '@/modules/acd/i18n';
import { acdRepo } from '@/modules/acd/repo';
import { accountingRepo } from '@/modules/accounting/repo';
import { reportQuery, trialBalance, type TrialRow } from '@/modules/accounting/reports';
import { ACCOUNT_TYPES, debitNature, natural } from '@/modules/accounting/shared';
import { overdueDebts } from '@/modules/billing/accounts';
import { containerToday, containersRepo } from '@/modules/containers/repo';
import { CONTAINER_FILTERS, capacityOf, cleanNumber, isLate, shares, spaceLeft } from '@/modules/containers/rules';
import { canAssign, canOpenCustomer } from '@/modules/crm/access';
import { dueState, endOfKsaToday, ksaDay } from '@/modules/crm/dates';
import { STAGES } from '@/modules/crm/i18n';
import { crmRepo } from '@/modules/crm/repo';
import { customersAdminRepo } from '@/modules/customers/repo';
import { seesMoney } from '@/modules/files/access';
import { orderProfit, profitRows, profitTotals, type OrderProfit } from '@/modules/finance/profit';
import { ORDER_STATUSES, SHIPMENT_STAGES } from '@/modules/orders/machine';
import { ORDER_TYPES } from '@/modules/orders/schema';
import { errorRate, myOpsKpis, onTimeRate, opsTeam } from '@/modules/performance/ops';
import { PERIODS, currentMonth, monthRange, periodRange } from '@/modules/performance/period';
import { perfRepo } from '@/modules/performance/repo';
import { employeeReview, metricUnit, reviewFacts, reviewRepo } from '@/modules/performance/review';
import { commissionFor, myKpis, teamPerformance } from '@/modules/performance/service';
import { canMovePurchase, canSeePurchasePrices } from '@/modules/purchasing/access';
import { PURCHASE_STAGES } from '@/modules/purchasing/i18n';
import { purchasingRepo } from '@/modules/purchasing/repo';
import { quoteState } from '@/modules/quotes/service';
import { financeHome } from '@/modules/reports/home';
import { reportsRepo } from '@/modules/reports/repo';
import { REPORT_KINDS, financeReport, rateBook, type Amount } from '@/modules/reports/service';
import { staffRepo } from '@/modules/staff/repo';
import { taskTitle, tasksDict } from '@/modules/tasks/i18n';
import { tasksRepo, taskToday } from '@/modules/tasks/repo';
import { checkWhere, expectedCbm, receivedCbm } from '@/modules/warehouse/repo';
import { opsRepo } from '@/modules/warehouse/ops-repo';
import { CBM_STATES, GOODS_MATCH, PERMITS, RECEIPT_CONDITIONS, RECEIPT_STATUSES } from '@/modules/warehouse/schema';
import { analyse, analystArgs, catalog } from './analyst';
import { listArticles } from './articles';
import { containersSummary, countCustomers, countOrders, orderIdByNo, overdueTasksByAssignee } from './stats';

// The data tools of the staff assistant. The model reads the database only through these, and every tool scopes
// its own query to the employee (`me`), exactly as the panels do. Nothing here writes.
//
// Scoping rules (the same as the pages):
//  - support (sales): customers they own (customers.owner_id = me.id); a sales manager (team lead) may also open the
//    customers nobody owns, in the customers tools only. Orders, quotes, tickets and shipments: own customers only.
//  - ops: everything operational, never money (no prices, quote / invoice amounts, payments, costs, goods values).
//  - admin (the owner): both sets, unscoped, with money, plus the analytics tools: finance reports, profit, debts, the books,
//    team performance and commission, counts, staff and the audit log. The whole system.
//  - finance: the accounting analytics tools only (finance reports, profit, debts, the books), as on the accountant's pages.
//  - anything else: no tools.

export type AssistantUser = { id: string; role: string; teamLead?: boolean | null; name: string };
export type AssistantTool = {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  run: (me: AssistantUser, args: Record<string, unknown>) => Promise<unknown>;
};

type Me = { id: string; role: string; teamLead: boolean; name: string };
type Role = 'support' | 'ops' | 'admin' | 'finance';

const SALES: Role[] = ['support', 'admin'];
const OPS: Role[] = ['ops', 'admin'];
const BOTH: Role[] = ['support', 'ops', 'admin'];
const ADMIN: Role[] = ['admin'];
const FIN: Role[] = ['finance', 'admin'];

const { customers, orders, quotes, invoices, shipments, shipmentEvents, tickets, staffTasks, staffUsers, customerNotes } = s;
const { warehouseReceipts: wr, warehouseConsolidations: wc, warehouseReceiptLines: wl, acdCertificates: acd } = s;
const assignee = alias(staffUsers, 'assignee');
const owner = alias(staffUsers, 'owner');
const forOrder = alias(orders, 'for_order');

// ---------------------------------------------------------------- helpers

const iso = (d: Date | string | null | undefined) => (d == null ? null : d instanceof Date ? d.toISOString() : String(d));
const num = (v: string | number | null | undefined) => (v == null ? null : Number(v));
const cut = (v: string | null | undefined, n = 240) => (!v ? null : v.length > n ? `${v.slice(0, n)}…` : v);
const esc = (q: string) => q.replace(/[%_\\]/g, (m) => '\\' + m);
const like = (q: string) => `%${esc(q.trim())}%`;
const capped = <T>(items: T[], total: number) => ({ total, truncated: total > items.length, items });
const take = (limit: number | undefined) => Math.min(50, Math.max(1, limit ?? 20));
const NOT_FOUND = { error: 'not_found' } as const;
const NOT_ALLOWED = { error: 'not_allowed' } as const;

/** Customers the employee may open in the customers panel: all (admin), their own, and for the sales manager the unowned ones. */
const openable = (me: Me): SQL | undefined =>
  me.role === 'admin' ? undefined : canAssign(me) ? or(eq(customers.ownerId, me.id), isNull(customers.ownerId)) : eq(customers.ownerId, me.id);
/** Orders, quotes, tickets, shipments: a sales employee gets those of their own customers only (ownerScope / ticketOwnerScope). */
const owned = (me: Me): SQL | undefined => (me.role === 'support' ? eq(customers.ownerId, me.id) : undefined);

const startOfKsaToday = () => new Date(`${ksaDay(new Date())}T00:00:00+03:00`);
const endOfKsaDay = (day: string) => new Date(`${day}T23:59:59.999+03:00`);

const text = (max = 80) => z.string().trim().min(1).max(max);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const limit = z.number().int().min(1).max(200).optional().describe('Maximum rows to return. Default 20, at most 50.');

type Def = { roles: Role[]; tool: AssistantTool };

/** Builds a tool: role check, argument validation and error handling are the same for all of them. */
function tool<S extends z.ZodType>(o: { name: string; description: string; roles: Role[]; args: S; run: (me: Me, a: z.output<S>) => Promise<unknown> }): Def {
  const parameters = z.toJSONSchema(o.args, { io: 'input' }) as Record<string, unknown>;
  delete parameters.$schema;
  return {
    roles: o.roles,
    tool: {
      name: o.name,
      description: o.description,
      parameters,
      async run(user, raw) {
        const me: Me = { id: user.id, role: user.role, teamLead: !!user.teamLead, name: user.name };
        if (!(o.roles as string[]).includes(me.role)) return NOT_ALLOWED;
        // models send null or '' for a filter they do not use
        const given = Object.fromEntries(Object.entries(raw ?? {}).filter(([, v]) => v !== null && v !== undefined && v !== ''));
        const parsed = o.args.safeParse(given);
        if (!parsed.success) return { error: 'bad_arguments', details: parsed.error.issues.slice(0, 5).map((i) => `${i.path.join('.') || 'arguments'}: ${i.message}`) };
        try {
          return await o.run(me, parsed.data);
        } catch (e) {
          console.error(`[assistant] tool ${o.name} failed`, e);
          return { error: 'failed' };
        }
      },
    },
  };
}

/** A quote as the customer file shows it: a discounted quote waiting for (or refused by) management never reached the customer. */
const quoteStatus = (q: { status: string; validUntil: Date | null; approval: string }) =>
  q.approval === 'pending' ? 'waiting_discount_approval' : q.approval === 'rejected' ? 'discount_refused' : quoteState(q);

/** An ACD certificate; the declared values only for whoever the ACD module shows them to. */
function acdView(me: Me, c: { status: string; by: string | null; certificateNo: string | null; assigneeId: string | null; assignee?: string | null; goodsValue: string | null; freightValue: string | null; currency: string; approvedAt: Date | null; updatedAt: Date }) {
  return {
    status: c.status, obtainedBy: c.by, certificateNo: c.certificateNo, assignee: c.assignee ?? null, handledByMe: c.assigneeId === me.id,
    approvedAt: iso(c.approvedAt), updatedAt: iso(c.updatedAt),
    ...(canSeeAcdValues(me, c) ? { goodsValue: num(c.goodsValue), freightValue: num(c.freightValue), currency: c.currency } : {}),
  };
}

// ---------------------------------------------------------------- sales tools (support, admin)

const searchCustomers = tool({
  name: 'search_customers',
  description: 'Lists the customers of the employee in the sales panel (a sales employee: only the customers they own), filtered by name / account code / phone / company, CRM stage, seriousness, follow-up date or an unanswered quote. Use it for "my customers", "who do I follow up today", "customers at stage X". Returns no phone or email; use get_customer for one customer.',
  roles: SALES,
  args: z.strictObject({
    q: text().optional().describe('Part of the name, company, account code or phone number.'),
    stage: z.enum(STAGES).optional().describe('CRM stage.'),
    seriousness: z.enum(['serious', 'not_serious', 'unrated']).optional(),
    follow_up: z.enum(['due', 'today', 'overdue', 'upcoming', 'none']).optional().describe('due = today or earlier, today = today only, overdue = before today, upcoming = after today, none = no follow-up date.'),
    follow_up_from: day.optional().describe('Follow-up date on or after this day (YYYY-MM-DD, Saudi time).'),
    follow_up_to: day.optional().describe('Follow-up date on or before this day (YYYY-MM-DD, Saudi time).'),
    open_quote: z.boolean().optional().describe('true = only customers with a quote they have not answered.'),
    scope: z.enum(['mine', 'unassigned', 'all']).optional().describe('mine = customers I own; unassigned = customers nobody owns (management and the sales manager only); all = every customer I may open. Default: mine for sales, all for management.'),
    limit,
  }),
  async run(me, a) {
    const db = await getDb();
    const scope = a.scope ?? (me.role === 'admin' ? 'all' : 'mine');
    if (scope === 'unassigned' && !canAssign(me)) return NOT_ALLOWED;
    const conds: (SQL | undefined)[] = [scope === 'unassigned' ? isNull(customers.ownerId) : scope === 'mine' ? eq(customers.ownerId, me.id) : openable(me)];
    if (a.q) {
      const l = like(a.q);
      const digits = a.q.replace(/\D/g, '').replace(/^0+/, '');
      conds.push(or(ilike(customers.fullName, l), ilike(customers.companyName, l), ilike(customers.accountCode, l), ilike(customers.phone, l), ilike(customers.email, l),
        ...(digits.length >= 4 ? [ilike(customers.phone, `%${digits}%`)] : [])));
    }
    if (a.stage) conds.push(eq(customers.stage, a.stage));
    if (a.seriousness) conds.push(a.seriousness === 'unrated' ? isNull(customers.seriousness) : eq(customers.seriousness, a.seriousness));
    if (a.follow_up === 'due') conds.push(lte(customers.followUpAt, endOfKsaToday()));
    if (a.follow_up === 'today') conds.push(lte(customers.followUpAt, endOfKsaToday()), sql`${customers.followUpAt} >= ${startOfKsaToday()}`);
    if (a.follow_up === 'overdue') conds.push(lt(customers.followUpAt, startOfKsaToday()));
    if (a.follow_up === 'upcoming') conds.push(gt(customers.followUpAt, endOfKsaToday()));
    if (a.follow_up === 'none') conds.push(isNull(customers.followUpAt));
    if (a.follow_up_from) conds.push(sql`${customers.followUpAt} >= ${new Date(`${a.follow_up_from}T00:00:00+03:00`)}`);
    if (a.follow_up_to) conds.push(lte(customers.followUpAt, endOfKsaDay(a.follow_up_to)));
    if (a.open_quote) conds.push(sql`exists (select 1 from ${orders} where ${orders.customerId} = ${customers.id} and ${orders.status} = 'quote_ready')`);
    const where = and(...conds);
    const byDate = !!(a.follow_up && a.follow_up !== 'none') || !!a.follow_up_from || !!a.follow_up_to;
    const [rows, [{ n }]] = await Promise.all([
      db.select({
        id: customers.id, accountCode: customers.accountCode, name: customers.fullName, company: customers.companyName, country: customers.country, phone: customers.phone, email: customers.email,
        stage: customers.stage, seriousness: customers.seriousness, followUpAt: customers.followUpAt, aiScore: customers.aiScore, status: customers.status,
        ownerId: customers.ownerId, owner: owner.name,
        orders: sql<number>`(select count(*)::int from ${orders} where ${orders.customerId} = ${customers.id} and ${orders.status} <> 'draft')`,
      }).from(customers).leftJoin(owner, eq(owner.id, customers.ownerId)).where(where)
        .orderBy(byDate ? asc(customers.followUpAt) : desc(customers.createdAt), asc(customers.id)).limit(take(a.limit)),
      db.select({ n: count() }).from(customers).where(where),
    ]);
    return capped(rows.map((c) => ({
      id: c.id, link: `/staff/customers/${c.id}`, accountCode: c.accountCode, name: c.name, company: c.company, country: c.country, phone: c.phone, email: c.email, stage: c.stage, seriousness: c.seriousness,
      followUpOn: c.followUpAt ? ksaDay(c.followUpAt) : null, followUpState: dueState(c.followUpAt), aiScore: c.aiScore, orders: Number(c.orders),
      ...(c.status === 'blocked' ? { blocked: true } : {}),
      ...(me.role === 'admin' || canAssign(me) ? { owner: c.ownerId ? c.owner : null } : {}),
    })), n);
  },
});

const getCustomer = tool({
  name: 'get_customer',
  description: 'One customer file from the sales panel: contact details (phone, email), CRM stage, seriousness, follow-up date, latest notes, and the customer\'s orders, quotes (with totals), invoices (status and total), shipments (status), tickets and open tasks. Only for a customer the employee may open; anything else is not_found. Give customer_id or account_code (find them with search_customers).',
  roles: SALES,
  args: z.strictObject({
    customer_id: z.string().regex(/^[0-9a-f-]{36}$/i).optional(),
    account_code: text(40).optional(),
  }).refine((a) => !!a.customer_id || !!a.account_code),
  async run(me, a) {
    const db = await getDb();
    const [found] = await db.select({ id: customers.id, ownerId: customers.ownerId }).from(customers)
      .where(and(a.customer_id ? eq(customers.id, a.customer_id) : ilike(customers.accountCode, esc(a.account_code!)), openable(me))).limit(1);
    if (!found || !canOpenCustomer(me, found.ownerId)) return NOT_FOUND;
    const id = found.id;
    const [d, qs, sh, notes, tasks, [own]] = await Promise.all([
      customersAdminRepo.detail(id),
      crmRepo.quotes(id),
      db.select({ trackingNo: shipments.trackingNo, stage: shipments.stage, eta: shipments.eta, orderNo: orders.orderNo }).from(shipments)
        .innerJoin(orders, eq(orders.id, shipments.orderId)).where(eq(orders.customerId, id)).orderBy(desc(shipments.createdAt), desc(shipments.id)).limit(200),
      db.select({ body: customerNotes.body, createdAt: customerNotes.createdAt, by: staffUsers.name }).from(customerNotes)
        .leftJoin(staffUsers, eq(staffUsers.id, customerNotes.staffId)).where(eq(customerNotes.customerId, id)).orderBy(desc(customerNotes.createdAt)).limit(5),
      tasksRepo.forCustomer(id),
      found.ownerId ? db.select({ name: staffUsers.name }).from(staffUsers).where(eq(staffUsers.id, found.ownerId)).limit(1) : Promise.resolve([] as { name: string }[]),
    ]);
    if (!d) return NOT_FOUND;
    const c = d.customer;
    const td = tasksDict('en');
    const some = <T, R>(rows: T[], n: number, f: (r: T) => R) => ({ total: rows.length, items: rows.slice(0, n).map(f) });
    return {
      id: c.id, link: `/staff/customers/${c.id}`, accountCode: c.accountCode, name: c.fullName, company: c.companyName, country: c.country, phone: c.phone, email: c.email,
      language: c.locale, blocked: c.status === 'blocked', joinedAt: iso(c.createdAt), source: c.source,
      stage: c.stage, seriousness: c.seriousness, followUpOn: c.followUpAt ? ksaDay(c.followUpAt) : null, followUpState: dueState(c.followUpAt),
      owner: own?.name ?? null, ownedByMe: c.ownerId === me.id,
      aiScore: c.aiScore, aiNextStep: cut(c.aiNextStep),
      notes: notes.map((x) => ({ at: iso(x.createdAt), by: x.by, text: cut(x.body, 300) })),
      orders: some(d.orders, 15, (o) => ({ orderNo: o.orderNo, type: o.type, status: o.status, submittedAt: iso(o.submittedAt ?? o.createdAt) })),
      quotes: some(qs, 10, (q) => ({ orderNo: q.orderNo, version: q.version, total: num(q.total), currency: q.currency, validUntil: iso(q.validUntil), status: quoteStatus(q), sentAt: iso(q.createdAt) })),
      invoices: some(d.invoices, 10, (i) => ({
        invoiceNo: i.invoiceNo, status: i.status, total: num(i.total), currency: i.currency, dueDate: iso(i.dueDate), issuedAt: iso(i.issuedAt),
        ...(me.role === 'admin' ? { amountPaid: num(i.amountPaid) } : {}),
      })),
      shipments: some(sh, 10, (x) => ({ trackingNo: x.trackingNo, status: x.stage, eta: iso(x.eta), orderNo: x.orderNo })),
      tickets: some(d.tickets, 5, (k) => ({ ticketNo: k.ticketNo, subject: cut(k.subject, 120), status: k.status, lastMessageAt: iso(k.lastMessageAt) })),
      openTasks: tasks.map((k) => ({ title: taskTitle(td, k), dueOn: k.dueOn, assignee: k.assignee })),
    };
  },
});

const listQuotes = tool({
  name: 'list_quotes',
  description: 'Quotes sent on the orders of the employee\'s customers, newest first, with total and currency, validity date and status (sent, accepted, rejected, expired, waiting for a discount approval). Use it for "which quotes are still unanswered" or "quotes accepted lately". Does not return quote lines, costs or profit.',
  roles: SALES,
  args: z.strictObject({
    status: z.enum(['sent', 'accepted', 'rejected', 'expired', 'waiting_discount_approval']).optional().describe('sent = reached the customer, still valid, not answered.'),
    q: text().optional().describe('Part of the order number, customer name or account code.'),
    limit,
  }),
  async run(me, a) {
    const db = await getDb();
    const now = new Date();
    const reached = notInArray(quotes.approval, ['pending', 'rejected']);
    const conds: (SQL | undefined)[] = [owned(me)];
    if (a.status === 'sent') conds.push(eq(quotes.status, 'sent'), reached, or(isNull(quotes.validUntil), gt(quotes.validUntil, now)));
    if (a.status === 'expired') conds.push(eq(quotes.status, 'sent'), reached, lt(quotes.validUntil, now));
    if (a.status === 'accepted' || a.status === 'rejected') conds.push(eq(quotes.status, a.status));
    if (a.status === 'waiting_discount_approval') conds.push(eq(quotes.approval, 'pending'));
    if (a.q) { const l = like(a.q); conds.push(or(ilike(orders.orderNo, l), ilike(customers.fullName, l), ilike(customers.accountCode, l), ilike(customers.companyName, l))); }
    const where = and(...conds);
    const [rows, [{ n }]] = await Promise.all([
      db.select({
        orderId: orders.id, orderNo: orders.orderNo, customer: customers.fullName, accountCode: customers.accountCode, version: quotes.version, total: quotes.total, discount: quotes.discount,
        currency: quotes.currency, validUntil: quotes.validUntil, status: quotes.status, approval: quotes.approval, createdAt: quotes.createdAt, respondedAt: quotes.respondedAt,
      }).from(quotes).innerJoin(orders, eq(orders.id, quotes.orderId)).innerJoin(customers, eq(customers.id, orders.customerId))
        .where(where).orderBy(desc(quotes.createdAt), desc(quotes.id)).limit(take(a.limit)),
      db.select({ n: count() }).from(quotes).innerJoin(orders, eq(orders.id, quotes.orderId)).innerJoin(customers, eq(customers.id, orders.customerId)).where(where),
    ]);
    return capped(rows.map((q) => ({
      orderNo: q.orderNo, link: `/staff/orders/${q.orderId}`, customer: q.customer, accountCode: q.accountCode, version: q.version, total: num(q.total), currency: q.currency,
      ...(Number(q.discount) > 0 ? { discount: num(q.discount) } : {}),
      validUntil: iso(q.validUntil), status: quoteStatus(q), sentAt: iso(q.createdAt), answeredAt: iso(q.respondedAt),
    })), n);
  },
});

const listTickets = tool({
  name: 'list_tickets',
  description: 'Support tickets of the employee\'s customers (a sales employee: only customers they own): number, subject, category, status, customer and last message time. "open" tickets wait for FXL, "answered" wait for the customer. Does not return the messages.',
  roles: SALES,
  args: z.strictObject({
    status: z.enum(['active', 'open', 'answered', 'resolved', 'closed', 'all']).optional().describe('active = open + answered (default).'),
    assigned: z.enum(['me', 'none']).optional().describe('me = tickets assigned to me, none = assigned to nobody.'),
    q: text().optional().describe('Part of the ticket number, subject, customer name, account code or order number.'),
    limit,
  }),
  async run(me, a) {
    const db = await getDb();
    const st = a.status ?? 'active';
    const conds: (SQL | undefined)[] = [owned(me)];
    if (st === 'active') conds.push(inArray(tickets.status, ['open', 'answered']));
    else if (st !== 'all') conds.push(eq(tickets.status, st));
    if (a.assigned === 'me') conds.push(eq(tickets.assignedTo, me.id));
    if (a.assigned === 'none') conds.push(isNull(tickets.assignedTo));
    if (a.q) { const l = like(a.q); conds.push(or(ilike(tickets.ticketNo, l), ilike(tickets.subject, l), ilike(customers.fullName, l), ilike(customers.accountCode, l), ilike(customers.companyName, l), ilike(orders.orderNo, l))); }
    const where = and(...conds);
    const [rows, [{ n }]] = await Promise.all([
      db.select({
        id: tickets.id, ticketNo: tickets.ticketNo, subject: tickets.subject, category: tickets.category, status: tickets.status, lastMessageAt: tickets.lastMessageAt, createdAt: tickets.createdAt,
        customer: customers.fullName, accountCode: customers.accountCode, orderNo: orders.orderNo, assignee: assignee.name,
      }).from(tickets).innerJoin(customers, eq(customers.id, tickets.customerId)).leftJoin(orders, eq(orders.id, tickets.orderId)).leftJoin(assignee, eq(assignee.id, tickets.assignedTo))
        .where(where)
        .orderBy(sql`case ${tickets.status} when 'open' then 0 when 'answered' then 1 when 'resolved' then 2 else 3 end`, sql`case when ${tickets.status} = 'open' then ${tickets.lastMessageAt} end asc nulls last`, desc(tickets.lastMessageAt))
        .limit(take(a.limit)),
      db.select({ n: count() }).from(tickets).innerJoin(customers, eq(customers.id, tickets.customerId)).leftJoin(orders, eq(orders.id, tickets.orderId)).where(where),
    ]);
    return capped(rows.map(({ id, ...r }) => ({ ...r, link: `/staff/tickets/${id}`, subject: cut(r.subject, 120), lastMessageAt: iso(r.lastMessageAt), createdAt: iso(r.createdAt) })), n);
  },
});

const mySalesKpis = tool({
  name: 'my_sales_kpis',
  description: 'The employee\'s own sales figures for today, this week or this month (Saudi time): new customers, replies, quotes sent, follow-ups, serious customers, confirmed orders and the total of accepted quotes per currency. Only the employee\'s own figures: no team table, no commission, no costs or profit.',
  roles: SALES,
  args: z.strictObject({ period: z.enum(PERIODS).optional().describe('Default: today.') }),
  async run(me, a) {
    const period = a.period ?? 'today';
    const r = periodRange(period);
    const { sales, ...counts } = await myKpis(me.id, r);
    return { period, from: iso(r.from), to: iso(r.to), ...counts, acceptedQuotesTotal: sales };
  },
});

// ---------------------------------------------------------------- shared tools (scoped by role inside)

const listOrders = tool({
  name: 'list_orders',
  description: 'Orders (requests) with number, type, status, customer, and the hand-over to operations and purchase stage when there is one. A sales employee gets only orders of customers they own; operations and management get all orders. Filter by status (e.g. awaiting_pricing, needs_action), type, customer, purchase stage, or the orders handed to operations. Returns no prices or amounts; use get_order for one order.',
  roles: BOTH,
  args: z.strictObject({
    status: z.enum(ORDER_STATUSES).optional().describe('awaiting_pricing = waiting for a quote; needs_action = waiting for the customer to fix something; quote_ready = quote sent, not answered; accepted / processing = being worked on.'),
    type: z.enum(ORDER_TYPES).optional(),
    q: text().optional().describe('Part of the order number, customer name, company or account code.'),
    account_code: text(40).optional().describe('Exact customer account code.'),
    purchase_stage: z.enum(PURCHASE_STAGES).optional().describe('Stage of a buy-on-behalf order.'),
    handed_to_me: z.boolean().optional().describe('Operations and management only: open orders handed to me or to operations with nobody named.'),
    limit,
  }),
  async run(me, a) {
    const db = await getDb();
    if (a.handed_to_me && me.role === 'support') return NOT_ALLOWED;
    const conds: (SQL | undefined)[] = [owned(me)];
    if (a.status) conds.push(eq(orders.status, a.status));
    else conds.push(ne(orders.status, 'draft'));
    if (a.type) conds.push(eq(orders.type, a.type));
    if (a.q) { const l = like(a.q); conds.push(or(ilike(orders.orderNo, l), ilike(customers.fullName, l), ilike(customers.accountCode, l), ilike(customers.companyName, l))); }
    if (a.account_code) conds.push(ilike(customers.accountCode, esc(a.account_code)));
    if (a.purchase_stage) conds.push(eq(s.purchaseDetails.purchaseStage, a.purchase_stage));
    if (a.handed_to_me) conds.push(isNotNull(orders.handoffDept), or(eq(orders.assignedStaffId, me.id), isNull(orders.assignedStaffId)), notInArray(orders.status, ['completed', 'cancelled']));
    const where = and(...conds);
    const [rows, [{ n }]] = await Promise.all([
      db.select({
        id: orders.id, orderNo: orders.orderNo, type: orders.type, status: orders.status, submittedAt: orders.submittedAt, updatedAt: orders.updatedAt,
        customer: customers.fullName, accountCode: customers.accountCode, company: customers.companyName,
        handoffDept: orders.handoffDept, handoffAt: orders.handoffAt, assignedStaffId: orders.assignedStaffId, assignee: assignee.name, purchaseStage: s.purchaseDetails.purchaseStage,
      }).from(orders).innerJoin(customers, eq(customers.id, orders.customerId))
        .leftJoin(s.purchaseDetails, eq(s.purchaseDetails.orderId, orders.id)).leftJoin(assignee, eq(assignee.id, orders.assignedStaffId))
        .where(where).orderBy(a.handed_to_me ? desc(orders.handoffAt) : a.status ? asc(orders.updatedAt) : desc(orders.updatedAt), asc(orders.id)).limit(take(a.limit)),
      db.select({ n: count() }).from(orders).innerJoin(customers, eq(customers.id, orders.customerId)).leftJoin(s.purchaseDetails, eq(s.purchaseDetails.orderId, orders.id)).where(where),
    ]);
    return capped(rows.map((o) => ({
      orderNo: o.orderNo, link: `/staff/orders/${o.id}`, type: o.type, status: o.status, customer: o.customer, accountCode: o.accountCode, company: o.company,
      submittedAt: iso(o.submittedAt), updatedAt: iso(o.updatedAt),
      ...(o.handoffDept ? { handedTo: o.handoffDept, handedAt: iso(o.handoffAt), assignee: o.assignee, assignedToMe: o.assignedStaffId === me.id } : {}),
      ...(o.purchaseStage ? { purchaseStage: o.purchaseStage } : {}),
    })), n);
  },
});

const getOrder = tool({
  name: 'get_order',
  description: 'One order by its order number (e.g. SH-2611-0001): type, status and latest status changes, customer, shipping summary, hand-over to operations, purchase stage and items, quotes, shipments. Sales and management also get quote totals and invoice status; operations get no amounts but get the warehouse receiving summary and the ACD certificate status. A sales employee gets not_found for an order of a customer they do not own.',
  roles: BOTH,
  args: z.strictObject({ order_no: text(40).describe('The full order number.') }),
  async run(me, a) {
    const db = await getDb();
    const money = seesMoney(me.role);
    const ops = me.role === 'ops' || me.role === 'admin';
    const [o] = await db.select({
      id: orders.id, orderNo: orders.orderNo, type: orders.type, status: orders.status, notes: orders.notes, submittedAt: orders.submittedAt, updatedAt: orders.updatedAt,
      costTotal: orders.costTotal, handoffDept: orders.handoffDept, handoffNote: orders.handoffNote, handoffAt: orders.handoffAt, assignedStaffId: orders.assignedStaffId, assignee: assignee.name,
      customerId: customers.id, customer: customers.fullName, accountCode: customers.accountCode, company: customers.companyName, country: customers.country,
    }).from(orders).innerJoin(customers, eq(customers.id, orders.customerId)).leftJoin(assignee, eq(assignee.id, orders.assignedStaffId))
      .where(and(ilike(orders.orderNo, esc(a.order_no)), owned(me))).limit(1);
    if (!o) return NOT_FOUND;
    const [[ship], [pd], items, history, qs, inv, sh, match, cert, paid] = await Promise.all([
      db.select({ mode: s.shippingDetails.mode, seaMethod: s.shippingDetails.seaMethod, delivery: s.shippingDetails.delivery, destCountry: s.shippingDetails.destCountry, consolidation: s.shippingDetails.isConsolidation, cargo: s.shippingDetails.cargoDescription })
        .from(s.shippingDetails).where(eq(s.shippingDetails.orderId, o.id)).limit(1),
      db.select({ stage: s.purchaseDetails.purchaseStage, needShipping: s.purchaseDetails.needShipping, inspection: s.purchaseDetails.inspection, destCountry: s.purchaseDetails.destCountry, budget: s.purchaseDetails.budget, currency: s.purchaseDetails.currency })
        .from(s.purchaseDetails).where(eq(s.purchaseDetails.orderId, o.id)).limit(1),
      o.type === 'purchase'
        ? db.select({ name: s.purchaseItems.name, qty: s.purchaseItems.qty, factoryName: s.purchaseItems.factoryName, unitPrice: s.purchaseItems.unitPrice, priceCurrency: s.purchaseItems.priceCurrency, targetPrice: s.purchaseItems.targetPrice })
          .from(s.purchaseItems).where(eq(s.purchaseItems.orderId, o.id)).orderBy(asc(s.purchaseItems.id)).limit(30)
        : [],
      db.select({ to: s.orderStatusHistory.toStatus, at: s.orderStatusHistory.createdAt, note: s.orderStatusHistory.note }).from(s.orderStatusHistory)
        .where(eq(s.orderStatusHistory.orderId, o.id)).orderBy(desc(s.orderStatusHistory.createdAt), desc(s.orderStatusHistory.id)).limit(6),
      db.select({ version: quotes.version, total: quotes.total, discount: quotes.discount, currency: quotes.currency, validUntil: quotes.validUntil, status: quotes.status, approval: quotes.approval, createdAt: quotes.createdAt })
        .from(quotes).where(eq(quotes.orderId, o.id)).orderBy(desc(quotes.version), desc(quotes.id)).limit(5),
      money
        ? db.select({ invoiceNo: invoices.invoiceNo, status: invoices.status, total: invoices.total, amountPaid: invoices.amountPaid, currency: invoices.currency, dueDate: invoices.dueDate })
          .from(invoices).where(and(eq(invoices.orderId, o.id), ne(invoices.status, 'draft'))).orderBy(desc(invoices.issuedAt)).limit(5)
        : [],
      db.select({ trackingNo: shipments.trackingNo, stage: shipments.stage, eta: shipments.eta, mode: shipments.mode }).from(shipments).where(eq(shipments.orderId, o.id)).orderBy(asc(shipments.createdAt)).limit(10),
      ops ? opsRepo.orderMatch(o.id) : null,
      ops ? acdRepo.byOrder(o.id) : null,
      o.type === 'purchase' ? purchasingRepo.invoicePaid(o.id) : null,
    ]);
    return {
      orderNo: o.orderNo, link: `/staff/orders/${o.id}`, type: o.type, status: o.status, submittedAt: iso(o.submittedAt), updatedAt: iso(o.updatedAt),
      customer: { name: o.customer, accountCode: o.accountCode, company: o.company, country: o.country },
      customerNotes: cut(o.notes, 300),
      statusHistory: history.map((h) => ({ status: h.to, at: iso(h.at), note: cut(h.note, 160) })),
      ...(ship ? { shipping: { mode: ship.mode, seaMethod: ship.seaMethod, delivery: ship.delivery, destCountry: ship.destCountry, consolidation: ship.consolidation, cargo: cut(ship.cargo, 200) } } : {}),
      ...(o.handoffDept ? { handover: { department: o.handoffDept, assignee: o.assignee, assignedToMe: o.assignedStaffId === me.id, at: iso(o.handoffAt), note: cut(o.handoffNote, 300) } } : {}),
      ...(o.type === 'purchase' && pd ? {
        purchase: {
          stage: pd.stage, invoicePaid: paid, shipAfterBuying: pd.needShipping, inspection: pd.inspection, destCountry: pd.destCountry,
          ...(money ? { budget: num(pd.budget), currency: pd.currency } : {}),
          items: items.map((i) => ({
            name: i.name, qty: i.qty,
            ...(canMovePurchase(me) ? { factory: i.factoryName } : {}),
            ...(money ? { targetPrice: num(i.targetPrice) } : {}),
            ...(canSeePurchasePrices(me) ? { unitPrice: num(i.unitPrice), priceCurrency: i.priceCurrency } : {}),
          })),
        },
      } : {}),
      // operations: version and status only, never the totals
      quotes: qs.map((q) => ({
        version: q.version, status: quoteStatus(q), sentAt: iso(q.createdAt),
        ...(money ? { total: num(q.total), currency: q.currency, validUntil: iso(q.validUntil), ...(Number(q.discount) > 0 ? { discount: num(q.discount) } : {}) } : {}),
      })),
      ...(money ? {
        invoices: inv.map((i) => ({
          invoiceNo: i.invoiceNo, status: i.status, total: num(i.total), currency: i.currency, dueDate: iso(i.dueDate),
          ...(me.role === 'admin' ? { amountPaid: num(i.amountPaid) } : {}),
        })),
      } : {}),
      shipments: sh.map((x) => ({ trackingNo: x.trackingNo, status: x.stage, eta: iso(x.eta), mode: x.mode })),
      ...(match && match.complete !== null ? { warehouse: { expectedCartons: match.expectedCartons, receivedCartons: match.receivedCartons, receipts: match.receipts, complete: match.complete } } : {}),
      ...(cert ? { acd: acdView(me, cert) } : {}),
      ...(me.role === 'admin' ? { costTotal: num(o.costTotal) } : {}),
    };
  },
});

const listShipments = tool({
  name: 'list_shipments',
  description: 'Shipments with tracking number, status (stage), ETA, mode, order number and customer. A sales employee gets only the shipments of customers they own; operations and management get all. Filter by stage, active only, late (ETA passed and not delivered), ETA up to a day, or search. Use get_shipment for the tracking events of one shipment.',
  roles: BOTH,
  args: z.strictObject({
    stage: z.enum(SHIPMENT_STAGES).optional(),
    active_only: z.boolean().optional().describe('true = not delivered yet.'),
    late: z.boolean().optional().describe('true = ETA has passed and the shipment is not delivered.'),
    eta_to: day.optional().describe('ETA on or before this day (YYYY-MM-DD, Saudi time).'),
    q: text().optional().describe('Part of the tracking number, container number, bill of lading, order number, customer name or account code.'),
    limit,
  }),
  async run(me, a) {
    const db = await getDb();
    const conds: (SQL | undefined)[] = [owned(me)];
    if (a.stage) conds.push(eq(shipments.stage, a.stage));
    if (a.active_only || a.late) conds.push(ne(shipments.stage, 'delivered'));
    if (a.late) conds.push(lt(shipments.eta, new Date()));
    if (a.eta_to) conds.push(lte(shipments.eta, endOfKsaDay(a.eta_to)));
    if (a.q) {
      const l = like(a.q);
      conds.push(or(ilike(shipments.trackingNo, l), ilike(shipments.containerNo, l), ilike(shipments.blNo, l), ilike(orders.orderNo, l), ilike(customers.fullName, l), ilike(customers.accountCode, l)));
    }
    const where = and(...conds);
    const [rows, [{ n }]] = await Promise.all([
      db.select({
        id: shipments.id, trackingNo: shipments.trackingNo, stage: shipments.stage, eta: shipments.eta, mode: shipments.mode, containerNo: shipments.containerNo, carrier: shipments.carrier,
        orderNo: orders.orderNo, customer: customers.fullName, accountCode: customers.accountCode,
      }).from(shipments).innerJoin(orders, eq(orders.id, shipments.orderId)).innerJoin(customers, eq(customers.id, orders.customerId))
        .where(where).orderBy(a.late || a.eta_to ? asc(shipments.eta) : desc(shipments.createdAt), desc(shipments.id)).limit(take(a.limit)),
      db.select({ n: count() }).from(shipments).innerJoin(orders, eq(orders.id, shipments.orderId)).innerJoin(customers, eq(customers.id, orders.customerId)).where(where),
    ]);
    return capped(rows.map((r) => ({
      trackingNo: r.trackingNo, link: `/staff/shipments/${r.id}`, status: r.stage, eta: iso(r.eta), ...(a.late && r.eta ? { daysLate: Math.round((Date.parse(ksaDay(new Date())) - Date.parse(ksaDay(r.eta))) / 86_400_000) } : {}), mode: r.mode, orderNo: r.orderNo, customer: r.customer, accountCode: r.accountCode, containerNo: r.containerNo,
      ...(me.role !== 'support' ? { carrier: r.carrier } : {}),
    })), n);
  },
});

const getShipment = tool({
  name: 'get_shipment',
  description: 'One shipment by its tracking number: status (stage), ETA, mode, carrier tracking link, order and customer. Operations and management also get the carrier, container, bill of lading, volume and weight and the tracking events; a sales employee gets status, ETA and tracking only, and not_found for a shipment of a customer they do not own.',
  roles: BOTH,
  args: z.strictObject({ tracking_no: text(60).describe('The FXL tracking number, or the customer\'s container tracking number.') }),
  async run(me, a) {
    const db = await getDb();
    const no = esc(a.tracking_no);
    const [r] = await db.select({
      id: shipments.id, trackingNo: shipments.trackingNo, stage: shipments.stage, eta: shipments.eta, mode: shipments.mode, trackingUrl: shipments.trackingUrl,
      containerNo: shipments.containerNo, blNo: shipments.blNo, carrier: shipments.carrier, cbm: shipments.cbm, weightKg: shipments.weightKg, createdAt: shipments.createdAt,
      orderNo: orders.orderNo, customer: customers.fullName, accountCode: customers.accountCode,
    }).from(shipments).innerJoin(orders, eq(orders.id, shipments.orderId)).innerJoin(customers, eq(customers.id, orders.customerId))
      .where(and(or(ilike(shipments.trackingNo, no), ilike(shipments.containerTracking, no)), owned(me))).limit(1);
    if (!r) return NOT_FOUND;
    const events = await db.select({ stage: shipmentEvents.stage, location: shipmentEvents.location, note: shipmentEvents.note, at: shipmentEvents.occurredAt }).from(shipmentEvents)
      .where(eq(shipmentEvents.shipmentId, r.id)).orderBy(desc(shipmentEvents.occurredAt), desc(shipmentEvents.id)).limit(15);
    const base = {
      trackingNo: r.trackingNo, link: `/staff/shipments/${r.id}`, status: r.stage, eta: iso(r.eta), mode: r.mode, trackingUrl: r.trackingUrl, orderNo: r.orderNo, customer: r.customer, accountCode: r.accountCode,
      lastUpdateAt: iso(events[0]?.at ?? r.createdAt),
    };
    if (me.role === 'support') return base;
    return {
      ...base, carrier: r.carrier, containerNo: r.containerNo, blNo: r.blNo, cbm: num(r.cbm), weightKg: num(r.weightKg),
      events: events.map((e) => ({ status: e.stage, at: iso(e.at), location: e.location, note: cut(e.note, 160) })),
    };
  },
});

const listTasks = tool({
  name: 'list_tasks',
  description: 'The employee\'s own internal tasks (assigned to them): title, due day, whether overdue, the customer and order they concern. Use it for "what do I have to do today" or "my overdue tasks". Never returns other employees\' tasks.',
  roles: BOTH,
  args: z.strictObject({
    filter: z.enum(['open', 'due', 'overdue', 'done']).optional().describe('open = all open (default); due = open and due today or earlier; overdue = due before today; done = finished.'),
    limit,
  }),
  async run(me, a) {
    const db = await getDb();
    const f = a.filter ?? 'open';
    const today = taskToday();
    const where = and(
      eq(staffTasks.assigneeId, me.id),
      f === 'done' ? eq(staffTasks.status, 'done') : ne(staffTasks.status, 'done'),
      f === 'overdue' ? lt(staffTasks.dueOn, today) : f === 'due' ? lte(staffTasks.dueOn, today) : undefined,
    );
    const [rows, [{ n }]] = await Promise.all([
      db.select({
        id: staffTasks.id, title: staffTasks.title, note: staffTasks.note, kind: staffTasks.kind, dueOn: staffTasks.dueOn, status: staffTasks.status, doneAt: staffTasks.doneAt,
        customer: customers.fullName, orderNo: orders.orderNo,
      }).from(staffTasks).leftJoin(customers, eq(customers.id, staffTasks.customerId)).leftJoin(orders, eq(orders.id, staffTasks.orderId))
        .where(where).orderBy(...(f === 'done' ? [desc(staffTasks.doneAt)] : [asc(staffTasks.dueOn), asc(staffTasks.createdAt)]), asc(staffTasks.id)).limit(take(a.limit)),
      db.select({ n: count() }).from(staffTasks).where(where),
    ]);
    const td = tasksDict('en');
    return {
      today,
      ...capped(rows.map((t) => ({
        title: taskTitle(td, t), link: `/staff/tasks/${t.id}`, kind: t.kind, note: cut(t.note, 200), dueOn: t.dueOn, customer: t.customer, orderNo: t.orderNo,
        ...(t.status === 'done' ? { doneAt: iso(t.doneAt) } : { overdue: t.dueOn < today }),
      })), n),
    };
  },
});

// ---------------------------------------------------------------- operations tools (ops, admin). No money in any of them.

const listContainers = tool({
  name: 'list_containers',
  description: 'Sea containers: number, type, shipping line, voyage, status (stage), ports, departure day, ETA, preparation deadline, whether late (deadline passed and not departed) how many shipments ride in each, and the space left in cubic metres. Filter: space (not departed, with room left), china (not departed), sea (in transit), arrived, late. Use get_container for the loading list and fill percentage.',
  roles: OPS,
  args: z.strictObject({
    filter: z.enum(CONTAINER_FILTERS).optional().describe('Default: all.'),
    q: text(40).optional().describe('Part of the container number.'),
    limit,
  }),
  async run(_me, a) {
    const { rows, total } = await containersRepo.list({ filter: a.filter ?? 'all', q: a.q, page: 1, size: take(a.limit) });
    const today = containerToday();
    return capped(rows.map((c) => ({
      number: c.number, type: c.type, carrier: c.carrier, voyage: c.voyage, status: c.status, loadingPort: c.loadingEn, arrivalPort: c.arrivalEn,
      departureOn: c.departureOn, etaOn: c.etaOn, prepDeadlineOn: c.prepDeadlineOn, late: isLate(c, today), shipments: c.shipments,
      capacityCbm: capacityOf(c.type), loadedCbm: c.loadedCbm, spaceLeftCbm: spaceLeft(c.type, c.loadedCbm), shipmentsWithoutVolume: c.unmeasured,
    })), total);
  },
});

const getContainer = tool({
  name: 'get_container',
  description: 'One sea container by its number: details, status, dates, whether late, the loading list (each shipment with its customer, cartons, weight, volume and share of the volume), the totals with the fill percentage of the container capacity, and the latest status updates. No prices or amounts.',
  roles: OPS,
  args: z.strictObject({ number: text(40).describe('The container number, e.g. MSKU1234567.') }),
  async run(_me, a) {
    const db = await getDb();
    const no = cleanNumber(a.number);
    let [hit] = await db.select({ id: s.containers.id }).from(s.containers).where(eq(s.containers.number, no)).limit(1);
    if (!hit) {
      const near = await db.select({ id: s.containers.id }).from(s.containers).where(ilike(s.containers.number, `%${esc(no)}%`)).limit(2);
      if (near.length === 1) hit = near[0]; // an unambiguous partial number
    }
    const c = hit ? await containersRepo.get(hit.id) : null;
    if (!c) return NOT_FOUND;
    const [load, events] = await Promise.all([containersRepo.linked(c.id), containersRepo.events(c.id)]);
    const sum = (k: 'cartons' | 'weightKg' | 'cbm') => (load.some((r) => r[k] != null) ? Math.round(load.reduce((x, r) => x + (r[k] ?? 0), 0) * 1000) / 1000 : null);
    const cbm = sum('cbm');
    const capacity = capacityOf(c.type);
    const share = shares(load.map((r) => r.cbm));
    return {
      number: c.number, type: c.type, carrier: c.carrier, voyage: c.voyage, status: c.status, loadingPort: c.loadingEn, arrivalPort: c.arrivalEn,
      departureOn: c.departureOn, etaOn: c.etaOn, prepDeadlineOn: c.prepDeadlineOn, late: isLate(c, containerToday()), note: cut(c.note, 300), createdBy: c.creator,
      totals: { shipments: load.length, cartons: sum('cartons'), weightKg: sum('weightKg'), cbm, capacityCbm: capacity, fillPercent: cbm != null && capacity > 0 ? Math.round((cbm / capacity) * 1000) / 10 : null },
      loadingList: {
        total: load.length, truncated: load.length > 50,
        items: load.slice(0, 50).map((r, i) => ({ trackingNo: r.trackingNo, status: r.stage, orderNo: r.orderNo, customer: r.customer, accountCode: r.accountCode, cartons: r.cartons, weightKg: r.weightKg, cbm: r.cbm, sharePercent: share[i] })),
      },
      updates: events.slice(0, 10).map((e) => ({ status: e.stage, at: iso(e.createdAt), by: e.by, etaOn: e.etaOn, note: cut(e.note, 160), shipmentsMoved: e.shipmentsMoved })),
    };
  },
});

const listReceipts = tool({
  name: 'list_warehouse_receipts',
  description: 'Goods received at the China warehouse: receipt number, customer, supplier, courier number, cartons, weight, volume, condition (ok, damaged, short), status (in_stock, reserved, shipped), whether marked ready to ship, the orders it belongs to and its consolidation batch. Also whether the goods match the order, whether they need permits, and the volume received for the order against its packing list. Filter by customer, status, ready, condition, match, permits, volume or search. Set with_lines to also get the counted item lines. No goods values or prices.',
  roles: OPS,
  args: z.strictObject({
    status: z.enum(RECEIPT_STATUSES).optional(),
    ready: z.boolean().optional().describe('true = marked ready to ship and still in the warehouse.'),
    condition: z.enum(RECEIPT_CONDITIONS).optional(),
    match: z.enum(GOODS_MATCH).optional().describe('Goods match what was ordered, or not.'),
    permits: z.enum(PERMITS).optional(),
    cbm: z.enum(CBM_STATES).optional().describe('Volume received for the order: full = exact match, partial = short, excess = over the packing list.'),
    account_code: text(40).optional().describe('Exact customer account code.'),
    q: text().optional().describe('Part of the receipt number, customer name, company, account code, supplier or courier number.'),
    with_lines: z.boolean().optional().describe('true = include the item lines of each receipt (first 10 receipts).'),
    limit,
  }),
  async run(_me, a) {
    const db = await getDb();
    const conds: (SQL | undefined)[] = [];
    if (a.status) conds.push(eq(wr.status, a.status));
    if (a.ready) conds.push(isNotNull(wr.readyAt), ne(wr.status, 'shipped'));
    if (a.condition) conds.push(eq(wr.condition, a.condition));
    conds.push(...checkWhere(a));
    if (a.account_code) conds.push(ilike(customers.accountCode, esc(a.account_code)));
    if (a.q) { const l = like(a.q); conds.push(or(ilike(wr.receiptNo, l), ilike(customers.accountCode, l), ilike(customers.fullName, l), ilike(customers.companyName, l), ilike(wr.supplierName, l), ilike(wr.courierTrackingNo, l))); }
    const where = and(...conds);
    const [rows, [{ n }]] = await Promise.all([
      db.select({
        id: wr.id, receiptNo: wr.receiptNo, customer: customers.fullName, accountCode: customers.accountCode, supplier: wr.supplierName, courierNo: wr.courierTrackingNo,
        description: wr.description, cartons: wr.cartons, weightKg: wr.weightKg, cbm: wr.cbm, condition: wr.condition, conditionNote: wr.conditionNote, status: wr.status, goodsMatch: wr.goodsMatch, matchNote: wr.matchNote, permits: wr.permits, expectedCbm, receivedCbm,
        readyAt: wr.readyAt, receivedAt: wr.receivedAt, orderNo: orders.orderNo, forOrderNo: forOrder.orderNo, batchNo: wc.batchNo,
      }).from(wr).innerJoin(customers, eq(customers.id, wr.customerId)).leftJoin(orders, eq(orders.id, wr.orderId)).leftJoin(forOrder, eq(forOrder.id, wr.forOrderId))
        .leftJoin(wc, eq(wc.id, wr.consolidationId))
        .where(where).orderBy(desc(wr.receivedAt), asc(wr.id)).limit(take(a.limit)),
      db.select({ n: count() }).from(wr).innerJoin(customers, eq(customers.id, wr.customerId)).where(where),
    ]);
    const lineIds = a.with_lines ? rows.slice(0, 10).map((r) => r.id) : [];
    const lines = lineIds.length
      ? await db.select({ receiptId: wl.receiptId, name: wl.name, qty: wl.qty, condition: wl.condition, note: wl.note }).from(wl).where(inArray(wl.receiptId, lineIds)).orderBy(asc(wl.id)).limit(300)
      : [];
    return capped(rows.map((r) => ({
      receiptNo: r.receiptNo, link: `/staff/warehouse/${r.id}`, customer: r.customer, accountCode: r.accountCode, supplier: r.supplier, courierNo: r.courierNo, description: cut(r.description, 160),
      cartons: r.cartons, weightKg: num(r.weightKg), cbm: num(r.cbm), condition: r.condition, ...(r.conditionNote ? { conditionNote: cut(r.conditionNote, 200) } : {}),
      goodsMatch: r.goodsMatch, ...(r.matchNote ? { matchNote: cut(r.matchNote, 200) } : {}), permits: r.permits, ...(r.expectedCbm != null ? { orderCbm: { expected: r.expectedCbm, received: r.receivedCbm } } : {}),
      status: r.status, ready: !!r.readyAt && r.status !== 'shipped', receivedAt: iso(r.receivedAt), shippedWithOrder: r.orderNo, expectedForOrder: r.forOrderNo, batchNo: r.batchNo,
      ...(lineIds.includes(r.id) ? { lines: lines.filter((x) => x.receiptId === r.id).map((x) => ({ name: x.name, qty: x.qty, condition: x.condition, note: cut(x.note, 120) })) } : {}),
    })), n);
  },
});

const listIncomplete = tool({
  name: 'list_incomplete_goods',
  description: 'Orders being worked on whose goods have not fully arrived at the China warehouse: expected versus received cartons and item quantities, and the reason (short = some arrived but fewer than expected; late = nothing arrived a week after the order was accepted). Oldest first.',
  roles: OPS,
  args: z.strictObject({ reason: z.enum(['short', 'late']).optional(), limit }),
  async run(_me, a) {
    const all = (await opsRepo.incomplete()).filter((x) => !a.reason || x.reason === a.reason);
    return capped(all.slice(0, take(a.limit)).map((x) => ({
      orderNo: x.orderNo, type: x.type, customer: x.fullName, accountCode: x.accountCode, reason: x.reason,
      expectedCartons: x.expCartons, receivedCartons: x.recCartons, expectedQty: x.expQty, receivedQty: x.recQty, receipts: x.receipts, acceptedAt: iso(x.acceptedAt),
    })), all.length);
  },
});

const listBatches = tool({
  name: 'list_consolidation_batches',
  description: 'Consolidation batches (several warehouse receipts of one customer grouped to ship together): batch number, customer, status (open or shipped), total cartons, weight and volume, the receipts inside, and the shipment it left with. Looks at the 200 newest batches of the chosen status.',
  roles: OPS,
  args: z.strictObject({
    status: z.enum(['open', 'shipped']).optional().describe('Default: open.'),
    q: text().optional().describe('Part of the batch number, customer name or account code.'),
    limit,
  }),
  async run(_me, a) {
    const q = a.q?.toLowerCase();
    const all = (await opsRepo.batches({ status: a.status ?? 'open', limit: 200 }))
      .filter((x) => !q || [x.b.batchNo, x.fullName, x.accountCode].some((v) => v.toLowerCase().includes(q)));
    return capped(all.slice(0, take(a.limit)).map((x) => ({
      batchNo: x.b.batchNo, customer: x.fullName, accountCode: x.accountCode, status: x.b.status, cartons: x.b.totalCartons, weightKg: num(x.b.totalWeightKg), cbm: num(x.b.totalCbm),
      note: cut(x.b.note, 200), createdAt: iso(x.b.createdAt), createdBy: x.createdByName, shipmentTrackingNo: x.shipmentTrackingNo,
      receipts: x.receipts.slice(0, 20).map((r) => r.receiptNo), receiptCount: x.receipts.length,
    })), all.length);
  },
});

const listAcd = tool({
  name: 'list_acd_certificates',
  description: 'ACD certificates (Advance Cargo Declaration, orders going to Sudan): order, customer, who obtains it (customer or FXL), status (undecided, pending, documents, submitted, approved, rejected), certificate number and the employee handling it. Give order_no for the certificate of one order. The declared goods and freight values are included only for certificates the employee is allowed to see them on.',
  roles: OPS,
  args: z.strictObject({
    filter: z.enum(ACD_FILTERS).optional().describe('open (default) = undecided orders + certificates not approved or rejected; undecided = orders where nobody answered who obtains it; or one status; all.'),
    order_no: text(40).optional().describe('Exact order number: returns that order\'s certificate only.'),
    limit,
  }),
  async run(me, a) {
    const db = await getDb();
    if (a.order_no) {
      const [o] = await db.select({ id: orders.id, orderNo: orders.orderNo, customer: customers.fullName }).from(orders).innerJoin(customers, eq(customers.id, orders.customerId))
        .where(ilike(orders.orderNo, esc(a.order_no))).limit(1);
      if (!o) return NOT_FOUND;
      const cert = await acdRepo.byOrder(o.id);
      if (cert) return { orderNo: o.orderNo, customer: o.customer, ...acdView(me, cert) };
      const info = await acdRepo.order(o.id);
      return { orderNo: o.orderNo, customer: o.customer, status: info?.sudan ? ACD_UNDECIDED : 'not_required' };
    }
    const { rows, total } = await acdRepo.list({ filter: a.filter ?? 'open', page: 1, size: take(a.limit) });
    const ids = rows.filter((r) => r.status !== ACD_UNDECIDED).map((r) => r.id);
    const extra = ids.length
      ? await db.select({ id: acd.id, assigneeId: acd.assigneeId, certificateNo: acd.certificateNo, goodsValue: acd.goodsValue, freightValue: acd.freightValue, currency: acd.currency, approvedAt: acd.approvedAt })
        .from(acd).where(inArray(acd.id, ids))
      : [];
    return capped(rows.map((r) => {
      const x = extra.find((e) => e.id === r.id);
      if (!x) return { orderNo: r.orderNo, customer: r.customer, status: r.status, orderAssignee: r.assignee, updatedAt: iso(r.updatedAt) };
      return { orderNo: r.orderNo, customer: r.customer, ...acdView(me, { ...x, status: r.status, by: r.by, assignee: r.assignee, updatedAt: r.updatedAt }) };
    }), total);
  },
});

const myOpsIndicators = tool({
  name: 'my_ops_indicators',
  description: 'The employee\'s own operations indicators for today, this week or this month (Saudi time): goods received, goods prepared, consolidation batches made, data error rate (receipts corrected later) and containers prepared on time. Only the employee\'s own figures, no team table and no money.',
  roles: OPS,
  args: z.strictObject({ period: z.enum(PERIODS).optional().describe('Default: today.') }),
  async run(me, a) {
    const period = a.period ?? 'today';
    const r = periodRange(period);
    const k = await myOpsKpis(me.id, r);
    return {
      period, from: iso(r.from), to: iso(r.to),
      received: k.received, prepared: k.prepared, consolidated: k.consolidated,
      correctedReceipts: k.corrected, errorRatePercent: errorRate(k), containersMeasured: k.containers, containersOnTime: k.onTime, onTimePercent: onTimeRate(k),
    };
  },
});

// ---------------------------------------------------------------- analytics tools (admin; the accounting ones also for the accountant)
// The owner asks about any number of the system. Each tool is a thin wrapper over the function its page already uses,
// and returns totals and short ranked lists: names and account codes at most, never phone numbers or emails.

const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const top = (n: number | undefined, def = 10, max = 30) => Math.min(max, Math.max(1, n ?? def));
/** A total in dollars with its currencies; what had no exchange rate is outside the dollar figure. */
const amount = (a: Amount) => ({ usd: a.usd, byCurrency: a.byCurrency, ...(a.unconverted.length ? { notConvertedToUsd: a.unconverted } : {}) });
/** A whole chosen month when `month` is given, else today / this week / this month (the default). */
function teamRange(a: { period?: (typeof PERIODS)[number]; month?: string }) {
  const r = a.month ? monthRange(a.month)! : periodRange(a.period ?? 'month');
  return { label: a.month ?? a.period ?? 'month', r };
}

const financeReportTool = tool({
  name: 'finance_report',
  description: 'The finance report of one day, week (Sunday to Saturday), month or year, in US dollars: sales (approved invoices), other revenue, total revenues, expenses, profit, money received from customers, what customers still owe at the end of the period and the overdue part of it. Also the breakdown inside the period (days of a week, weeks of a month, months of a year), sales per invoice kind and the largest expense and revenue categories. Use it for "sales this month", "expenses last week", "profit this year", "how much is unpaid". Amounts in a currency without an exchange rate are listed apart and are not inside the dollar totals.',
  roles: FIN,
  args: z.strictObject({
    kind: z.enum(REPORT_KINDS).describe('daily = one day, weekly = the week holding the date, monthly, yearly.'),
    date: z.string().regex(/^\d{4}(-\d{2}(-\d{2})?)?$/).optional().describe('A day inside the period (YYYY-MM-DD), a month (YYYY-MM) or a year (YYYY), Saudi time. Default: today.'),
  }),
  async run(_me, a) {
    const r = await financeReport(a.kind, a.date ?? '');
    const t = r.totals;
    const cats = (list: typeof r.expenseCategories) => list.slice(0, 8).map((c) => ({ nameEn: c.nameEn || null, nameAr: c.nameAr || null, usd: c.usd }));
    return {
      kind: r.kind, from: r.from, to: r.to, currency: 'USD',
      totals: {
        sales: amount(t.sales), invoices: t.salesCount, otherRevenue: t.otherRevenue, revenues: t.revenues, expenses: t.expenses, profit: t.profit,
        received: amount(t.received), payments: t.receivedCount,
        unpaid: amount(t.remaining), unpaidInvoices: t.remainingCount, overdue: amount(t.overdue), overdueInvoices: t.overdueCount,
      },
      ...(r.missingRates.length ? { currenciesWithoutRate: r.missingRates } : {}),
      breakdown: r.buckets,
      salesByKind: r.salesByKind.map((k) => ({ kind: k.kind, invoices: k.count, usd: k.amount.usd })),
      expenseCategories: cats(r.expenseCategories), revenueCategories: cats(r.revenueCategories),
    };
  },
});

const financeHomeTool = tool({
  name: 'finance_home',
  description: 'The accounting numbers of right now: draft invoices waiting for the accountant\'s review, bank transfer receipts waiting for confirmation, expenses waiting for the owner\'s approval, overdue invoices (count and amount) and the money received today. Amounts in US dollars with the original currencies.',
  roles: FIN,
  args: z.strictObject({}),
  async run() {
    const h = await financeHome();
    return {
      draftInvoices: h.drafts, transferReceiptsToConfirm: h.receipts, pendingExpenses: h.pendingExpenses,
      overdueInvoices: h.overdueCount, overdue: amount(h.overdue), receivedToday: amount(h.receivedToday),
    };
  },
});

const orderProfitTool = tool({
  name: 'order_profit',
  description: 'Net profit of orders in US dollars (invoices minus recorded costs: expenses of the order, its share of container expenses, supplier payments). Give order_no for one order with its invoices and cost lines. Without it: the totals of a month (orders that have an invoice, dated by completion else first invoice) and the orders with the highest profit, or with rank = loss the lowest (losses first). Use it for "most profitable orders this month", "which orders lost money", "profit of order X".',
  roles: FIN,
  args: z.strictObject({
    order_no: text(40).optional().describe('The full order number: returns that order only.'),
    month: month.optional().describe('YYYY-MM. Default: the current month.'),
    rank: z.enum(['profit', 'loss']).optional().describe('profit = highest net profit first (default); loss = lowest first.'),
    type: z.enum(ORDER_TYPES).optional(),
    limit: z.number().int().min(1).max(30).optional().describe('Orders to list. Default 10, at most 30.'),
  }),
  async run(_me, a) {
    const row = (p: OrderProfit) => ({
      orderNo: p.orderNo, type: p.type, customer: p.customer, accountCode: p.accountCode, date: iso(p.date),
      revenueUsd: p.revenueUsd, costUsd: p.costUsd, netUsd: p.netUsd, marginPercent: p.marginPct,
      ...(p.hasCosts ? {} : { noCostsRecorded: true }), ...(p.missingRate ? { missingExchangeRate: true } : {}),
    });
    if (a.order_no) {
      const id = await orderIdByNo(a.order_no);
      const p = id ? await orderProfit(id) : null;
      if (!p) return NOT_FOUND;
      return {
        ...row(p), costs: p.costs,
        invoices: p.invoices.slice(0, 10).map((i) => ({ invoiceNo: i.invoiceNo, total: i.total, currency: i.currency, usd: i.usd })),
        costLines: p.costLines.slice(0, 20).map((l) => ({ source: l.source, label: l.label, costType: l.costType, day: l.day, usd: l.usd, ...(l.share != null ? { sharePercent: Math.round(l.share * 1000) / 10 } : {}) })),
      };
    }
    const ym = a.month ?? currentMonth();
    const rows = await profitRows(monthRange(ym)!, { type: a.type });
    const t = profitTotals(rows);
    const rank = a.rank ?? 'profit';
    const sorted = [...rows].sort((x, y) => (rank === 'loss' ? x.netUsd - y.netUsd : y.netUsd - x.netUsd));
    return {
      month: ym, currency: 'USD',
      totals: {
        orders: t.count, revenueUsd: t.revenueUsd, costUsd: t.costUsd, netUsd: t.netUsd, marginPercent: t.marginPct, costs: t.costs,
        losingOrders: rows.filter((r) => r.netUsd < 0).length, ordersWithoutCosts: rows.filter((r) => !r.hasCosts).length,
        ...(t.missingRate ? { missingExchangeRate: true } : {}),
      },
      rankedBy: rank, ...capped(sorted.slice(0, top(a.limit)).map(row), rows.length),
    };
  },
});

const overdueDebtsTool = tool({
  name: 'overdue_debts',
  description: 'Overdue debts: unpaid and partly paid invoices past their due date. Returns the number of late invoices and customers, the oldest delay in days, the totals per currency with aging (1-30, 31-60, 61-90, over 90 days) and the customers who owe, each with their debt per currency, phone number and email. Currencies are never added together. Use it for "who owes us", "how much is overdue", "the oldest debt".',
  roles: FIN,
  args: z.strictObject({
    sort: z.enum(['oldest', 'largest']).optional().describe('oldest = longest overdue first (default); largest = biggest debt first (compared at today\'s exchange rate).'),
    limit: z.number().int().min(1).max(30).optional().describe('Customers to list. Default 10, at most 30.'),
  }),
  async run(_me, a) {
    const { customers: list, totals } = await overdueDebts();
    const db = await getDb();
    if (a.sort === 'largest') {
      const rate = rateBook(await reportsRepo.rates());
      const today = ksaDay(new Date());
      const usd = (aging: { currency: string; total: number }[]) => aging.reduce((x, g) => x + g.total * (rate(g.currency, today) ?? 0), 0);
      list.sort((x, y) => usd(y.aging) - usd(x.aging));
    }
    const shown = list.slice(0, top(a.limit));
    const emails = new Map(shown.length ? (await db.select({ id: customers.id, email: customers.email }).from(customers).where(inArray(customers.id, shown.map((c) => c.customer.id)))).map((r) => [r.id, r.email]) : []);
    return {
      lateInvoices: totals.reduce((x, t) => x + t.invoices, 0), lateCustomers: list.length, oldestDays: list.reduce((x, c) => Math.max(x, c.oldest), 0),
      totals: totals.map((t) => ({ currency: t.currency, total: t.total, invoices: t.invoices, days1to30: t.d30, days31to60: t.d60, days61to90: t.d90, over90: t.d90p })),
      customers: capped(shown.map((c) => ({
        customer: c.customer.companyName || c.customer.fullName, link: `/staff/accounts/${c.customer.id}`, accountCode: c.customer.accountCode, phone: c.customer.phone, email: emails.get(c.customer.id) ?? null, oldestDays: c.oldest, invoices: c.invoices.length,
        debt: c.aging.map((g) => ({ currency: g.currency, total: g.total })),
      })), list.length),
    };
  },
});

const teamSalesTool = tool({
  name: 'team_sales_performance',
  description: 'The sales team table: one row per active sales employee with new customers, replies, quotes sent, follow-ups, serious customers, confirmed orders, the total of accepted quotes per currency and the commission of the month, plus the team total. Use it for "who sold the most", "how is the sales team doing this week", "compare the sales employees".',
  roles: ADMIN,
  args: z.strictObject({
    period: z.enum(PERIODS).optional().describe('today, this week or this month (Saudi time). Default: month.'),
    month: month.optional().describe('A whole past month YYYY-MM instead of period; also the month of the commission.'),
  }),
  async run(_me, a) {
    const { label, r } = teamRange(a);
    const ym = a.month ?? currentMonth();
    const t = await teamPerformance(r, monthRange(ym)!);
    const view = (k: (typeof t.rows)[number]['kpi'], commission: Record<string, number>) => { const { sales, ...counts } = k; return { ...counts, acceptedQuotesTotal: sales, commission }; };
    return {
      period: label, from: iso(r.from), to: iso(r.to), commissionMonth: ym,
      employees: t.rows.slice(0, 50).map((x) => ({ name: x.name, ...view(x.kpi, x.commission) })),
      total: view(t.total.kpi, t.total.commission),
    };
  },
});

const teamOpsTool = tool({
  name: 'team_ops_performance',
  description: 'The operations team table: one row per active operations employee with goods received, goods prepared, consolidation batches made, data error rate (receipts corrected later) and containers prepared on time, plus the team total. No money.',
  roles: ADMIN,
  args: z.strictObject({
    period: z.enum(PERIODS).optional().describe('today, this week or this month (Saudi time). Default: month.'),
    month: month.optional().describe('A whole past month YYYY-MM instead of period.'),
  }),
  async run(_me, a) {
    const { label, r } = teamRange(a);
    const t = await opsTeam(r);
    const view = (k: typeof t.total) => ({
      received: k.received, prepared: k.prepared, consolidated: k.consolidated,
      correctedReceipts: k.corrected, errorRatePercent: errorRate(k), containersMeasured: k.containers, containersOnTime: k.onTime, onTimePercent: onTimeRate(k),
    });
    return { period: label, from: iso(r.from), to: iso(r.to), employees: t.rows.slice(0, 50).map((x) => ({ name: x.name, ...view(x.kpi) })), total: view(t.total) };
  },
});

const commissionsTool = tool({
  name: 'commissions',
  description: 'Sales commission of a month: per employee their rate (% of net profit) and commission per currency, the totals per currency (invoices, costs, net profit, commission) and the completed orders it comes from (invoice total, cost, net, commission, whether the invoice is paid). An order with no recorded cost or a loss gives no commission.',
  roles: ADMIN,
  args: z.strictObject({
    month: month.optional().describe('YYYY-MM. Default: the current month.'),
    employee: text().optional().describe('Part of one sales employee\'s name.'),
    limit,
  }),
  async run(_me, a) {
    const ym = a.month ?? currentMonth();
    const all = await perfRepo.salesStaff();
    const staff = a.employee ? all.filter((u) => u.name.toLowerCase().includes(a.employee!.toLowerCase())) : all;
    if (a.employee && !staff.length) return NOT_FOUND;
    const c = await commissionFor(staff, monthRange(ym)!);
    const name = new Map(staff.map((u) => [u.id, u.name]));
    return {
      month: ym, totalsByCurrency: c.totals,
      employees: staff.slice(0, 50).map((u) => ({ name: u.name, ratePercent: Number(u.commissionRate), completedOrders: c.rows.filter((x) => x.ownerId === u.id).length, commission: c.perStaff.get(u.id) ?? {} })),
      orders: capped(c.rows.slice(0, take(a.limit)).map((x) => ({
        orderNo: x.orderNo, customer: x.customer, employee: name.get(x.ownerId) ?? null, completedAt: iso(x.completedAt),
        currency: x.currency, invoiceTotal: x.invoiceTotal, invoicePaid: x.paid, cost: x.cost, net: x.net, commission: x.commission,
      })), c.rows.length),
    };
  },
});

const countOrdersTool = tool({
  name: 'count_orders',
  description: 'How many orders (requests) there are, counted on the day they were submitted, with the split per status and per type. Filter by status, type and a date range. Drafts are not counted unless status = draft. Use it for "how many orders this month", "how many shipping orders are waiting for pricing". Counts only; use list_orders for the orders themselves.',
  roles: ADMIN,
  args: z.strictObject({
    status: z.enum(ORDER_STATUSES).optional(),
    type: z.enum(ORDER_TYPES).optional().describe('The service type of the order.'),
    from: day.optional().describe('Submitted on or after this day (YYYY-MM-DD, Saudi time).'),
    to: day.optional().describe('Submitted on or before this day (YYYY-MM-DD, Saudi time).'),
  }),
  run: (_me, a) => countOrders(a),
});

const countCustomersTool = tool({
  name: 'count_customers',
  description: 'How many customers there are, counted on the day their account was created, with the split per CRM stage, per seriousness and per responsible employee. Filter by a date range, seriousness, stage, country, the responsible employee or the customers nobody owns. Use it for "how many new customers this week", "how many serious customers does X have", "how many customers have no owner". Counts only; use search_customers for the customers themselves.',
  roles: ADMIN,
  args: z.strictObject({
    from: day.optional().describe('Joined on or after this day (YYYY-MM-DD, Saudi time).'),
    to: day.optional().describe('Joined on or before this day (YYYY-MM-DD, Saudi time).'),
    seriousness: z.enum(['serious', 'not_serious', 'unrated']).optional(),
    stage: z.enum(STAGES).optional().describe('CRM stage.'),
    country: z.string().regex(/^[A-Za-z]{2}$/).optional().describe('ISO-2 country code, e.g. SA, SD.'),
    owner: text().optional().describe('Part of the responsible sales employee\'s name.'),
    unassigned: z.boolean().optional().describe('true = only customers nobody owns.'),
  }),
  run: (_me, a) => countCustomers(a),
});

const containersSummaryTool = tool({
  name: 'containers_summary',
  description: 'How many sea containers there are in total, in China (not departed), at sea, arrived, and late (preparation deadline passed and not departed), with the count per status. Counts only; use list_containers for the containers themselves.',
  roles: ADMIN,
  args: z.strictObject({}),
  run: () => containersSummary(),
});

const overdueTasksTool = tool({
  name: 'overdue_tasks',
  description: 'Overdue internal tasks of all staff (open and due before today): the count per employee with their oldest due day, and the oldest tasks with title, due day, assignee and customer. Use it for "who has overdue tasks", "what is the team late on". For the employee\'s own tasks use list_tasks.',
  roles: ADMIN,
  args: z.strictObject({ limit }),
  async run(_me, a) {
    const [by, rows] = await Promise.all([overdueTasksByAssignee(), tasksRepo.overdueAll(take(a.limit))]);
    const total = by.reduce((x, r) => x + r.n, 0);
    const td = tasksDict('en');
    return {
      today: taskToday(), total, byAssignee: by,
      oldest: capped(rows.map((t) => ({ title: taskTitle(td, t), kind: t.kind, dueOn: t.dueOn, assignee: t.assignee, customer: t.customer })), total),
    };
  },
});

const staffListTool = tool({
  name: 'staff_list',
  description: 'The staff accounts: name, role (admin = management, ops = operations, finance = accounting, support = sales and customer service, pricing = price updater), status (active or disabled), whether a sales manager, the commission rate of sales employees and the last time each was seen in the system, with the count per role. No passwords, emails or phone numbers.',
  roles: ADMIN,
  args: z.strictObject({
    role: z.enum(['admin', 'ops', 'finance', 'support', 'pricing']).optional(),
    status: z.enum(['active', 'disabled']).optional(),
  }),
  async run(_me, a) {
    const [all, seen] = await Promise.all([staffRepo.list(), staffRepo.lastSeen()]);
    const rows = all.filter((u) => (!a.role || u.role === a.role) && (!a.status || u.status === a.status));
    const byRole: Record<string, number> = {};
    for (const u of rows) byRole[u.role] = (byRole[u.role] ?? 0) + 1;
    return {
      byRole, active: rows.filter((u) => u.status === 'active').length,
      ...capped(rows.slice(0, 100).map((u) => ({
        name: u.name, role: u.role, status: u.status, lastSeenAt: iso(seen.get(u.id)), joinedAt: iso(u.createdAt),
        ...(u.teamLead ? { salesManager: true } : {}), ...(u.role === 'support' ? { commissionRatePercent: Number(u.commissionRate) } : {}),
      })), rows.length),
    };
  },
});

const HIDDEN_KEY = /pass|hash|token|secret|otp|code|phone|mobile|email|iban|card|address/i;
/** The scalar fields of an audit diff, without anything that looks like contact details or a secret. */
function auditChange(diff: unknown) {
  if (!diff || typeof diff !== 'object' || Array.isArray(diff)) return null;
  const out = Object.entries(diff as Record<string, unknown>)
    .filter(([k, v]) => !HIDDEN_KEY.test(k) && (v === null || ['string', 'number', 'boolean'].includes(typeof v)))
    .slice(0, 6).map(([k, v]) => [k, typeof v === 'string' ? cut(v, 60) : v]);
  return out.length ? Object.fromEntries(out) : null;
}

const recentActivityTool = tool({
  name: 'recent_activity',
  description: 'The latest rows of the audit log, newest first: when, who did it (employee name, customer name or the system), the action (e.g. order.status, quote.send, invoice.issue, payment.confirm), the kind of record and its id, and the short changed values. Filter by the kind of record (entity) or by who did it. Use it for "what happened today", "what did X do lately", "who changed the invoices". If the entity does not exist, the list of existing entities is returned.',
  roles: ADMIN,
  args: z.strictObject({
    entity: z.string().trim().regex(/^[a-z_]{2,40}$/).optional().describe('The kind of record, e.g. order, invoice, payment, quote, customer, shipment, container, warehouse_receipt.'),
    actor: text().optional().describe('Part of an employee\'s name, or "system", or "customer".'),
    limit,
  }),
  async run(_me, a) {
    let actor: string | undefined;
    if (a.actor) {
      const k = a.actor.toLowerCase();
      if (k === 'system' || k === 'customer') actor = k;
      else {
        const hits = (await staffRepo.list()).filter((u) => u.name.toLowerCase().includes(k));
        if (!hits.length) return NOT_FOUND;
        if (hits.length > 1) return { error: 'ambiguous_employee', matches: hits.slice(0, 8).map((u) => u.name) };
        actor = hits[0].id;
      }
    }
    const { rows, total } = await staffRepo.audit({ entity: a.entity, actor, page: 1, size: take(a.limit) });
    if (!total && a.entity) return { total: 0, truncated: false, items: [], existingEntities: (await staffRepo.auditEntities()).slice(0, 60) };
    return capped(rows.map((r) => {
      const change = auditChange(r.diff);
      return {
        at: iso(r.createdAt), by: r.actorType === 'staff' ? r.staffName : r.actorType === 'customer' ? r.customerName : null, actorType: r.actorType,
        action: r.action, entity: r.entity, entityId: r.entityId, ...(change ? { change } : {}),
      };
    }), total);
  },
});

/** One line of the trial balance; opening and closing are net: positive = debit balance, negative = credit balance. */
const trialRow = (r: TrialRow) => ({
  code: r.account.code, nameEn: r.account.nameEn, nameAr: r.account.nameAr, type: r.account.type,
  opening: r.openDebit - r.openCredit, debit: r.debit, credit: r.credit, closing: r.closeDebit - r.closeCredit,
});

const trialBalanceTool = tool({
  name: 'trial_balance',
  description: 'The trial balance of the books (double-entry accounting, US dollars) for a date range: per account the opening balance, the debit and credit movement inside the range and the closing balance, with the totals and whether the books balance. opening and closing are net figures: positive = debit balance, negative = credit balance. Filter by account type to keep it short. For one account use account_balance.',
  roles: FIN,
  args: z.strictObject({
    from: day.optional().describe('First day (YYYY-MM-DD). Default: the first day of the month of `to`.'),
    to: day.optional().describe('Last day (YYYY-MM-DD). Default: today.'),
    type: z.enum(ACCOUNT_TYPES).optional().describe('Only accounts of this type.'),
  }),
  async run(_me, a) {
    const q = reportQuery({ from: a.from, to: a.to });
    const tb = await trialBalance(q.from, q.to);
    const rows = tb.rows.filter((r) => !a.type || r.account.type === a.type);
    return { from: tb.from, to: tb.to, currency: 'USD', balanced: tb.balanced, totals: tb.totals, accounts: capped(rows.slice(0, 50).map(trialRow), rows.length) };
  },
});

const accountBalanceTool = tool({
  name: 'account_balance',
  description: 'The balance of one account of the books (US dollars) for a date range, by its code or part of its Arabic or English name (e.g. cash, bank, receivables, a revenue or expense account): opening balance, debit and credit movement, closing balance, and the balance in the account\'s normal direction. Returns up to 8 matching accounts.',
  roles: FIN,
  args: z.strictObject({
    account: text(60).describe('The account code (exact), or part of the account name.'),
    from: day.optional().describe('First day (YYYY-MM-DD). Default: the first day of the month of `to`.'),
    to: day.optional().describe('Last day (YYYY-MM-DD). Default: today.'),
  }),
  async run(_me, a) {
    const q = reportQuery({ from: a.from, to: a.to });
    const k = a.account.toLowerCase();
    const all = await accountingRepo.accounts();
    const exact = all.filter((x) => x.code.toLowerCase() === k);
    const hits = exact.length ? exact : all.filter((x) => x.nameEn.toLowerCase().includes(k) || x.nameAr.includes(a.account) || x.code.toLowerCase().startsWith(k));
    if (!hits.length) return NOT_FOUND;
    const tb = await trialBalance(q.from, q.to);
    return {
      from: tb.from, to: tb.to, currency: 'USD',
      ...capped(hits.slice(0, 8).map((acc) => {
        const r = tb.rows.find((x) => x.account.id === acc.id) ?? { account: acc, openDebit: 0, openCredit: 0, debit: 0, credit: 0, closeDebit: 0, closeCredit: 0 };
        return { ...trialRow(r), normalSide: debitNature(acc.type) ? 'debit' : 'credit', balance: natural(acc.type, r.closeDebit, r.closeCredit), ...(acc.active ? {} : { inactive: true }) };
      }), hits.length),
    };
  },
});

// ---------------------------------------------------------------- the analyst, the company's articles, employees
const EVERY: Role[] = ['support', 'ops', 'finance', 'admin'];

/** Written per role: its description lists only the areas and fields that role may read. */
const analystTool = (role: Role) => tool({
  name: 'analyse_data',
  description: `The general data analyst: counts, sums, averages, percentages, rankings, trends and filtered lists over any area of the company. Use it whenever no other tool answers exactly: "which shipments are late", "how many orders per month", "average days in the warehouse", "which projects are not finished", "top customers by revenue", "expenses by category", "who finished tasks late". Call it several times to compare periods or to find the reason behind a number.
Two ways: (1) LIST records: give dataset, filters, columns. (2) ANALYSE: give group_by and / or metrics.
Examples: {"dataset":"shipments","filters":[{"field":"late","value":true}],"sort_by":"days_late"} ; {"dataset":"orders","group_by":["created_on:month"],"metrics":["count"]} ; {"dataset":"tasks","filters":[{"field":"done_on","value":"2026-11"}],"group_by":["employee"],"metrics":["count","percent:done_on_time"]}.
Rows may carry "link": the record's page, to use in the answer as a Markdown link. Never add totals of different currencies; for one total use the *_usd field.
Areas, each with its fields by kind (write the names exactly as here):
${catalog(role)}`,
  roles: [role],
  args: analystArgs,
  run: (me, a) => analyse(me, a),
});
const ANALYST = new Map(EVERY.map((r) => [r, analystTool(r)]));

const fold = (v: string) => v.toLowerCase().replace(/[\u064b-\u0652\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
const articlesTool = tool({
  name: 'company_articles',
  description: 'Reads the company\'s own articles: who FXL is, offices and contacts, services, sea and air shipping terms, packaging, compensation for loss and damage, buying from China, prohibited goods per country, tracking, Guangzhou markets. Give the titles you need (they are listed in your instructions) and / or words to look for. Use it for every question about the company, its terms, or whether a product may be shipped.',
  roles: EVERY,
  args: z.strictObject({
    titles: z.union([z.string(), z.array(z.string()).max(4)]).optional().describe('Exact titles, up to 4.'),
    search: text(120).optional().describe('Words to look for in the titles and texts.'),
  }),
  async run(_me, a) {
    const all = (await listArticles()).filter((x) => x.active);
    const titles = (a.titles === undefined ? [] : Array.isArray(a.titles) ? a.titles : [a.titles]).map(fold);
    const words = fold(a.search ?? '').split(/\s+/).filter((w) => w.length > 1).map((w) => w.replace(/^(وال|بال|ال)/, ''));
    const scored = all.map((x) => {
      const [t, b] = [fold(x.title), fold(x.body)];
      return { x, n: (titles.some((q) => t === q || t.includes(q)) ? 100 : 0) + words.reduce((k, w) => k + (t.includes(w) ? 5 : 0) + (b.includes(w) ? 1 : 0), 0) };
    }).filter((r) => r.n > 0).sort((p, q) => q.n - p.n).slice(0, 3);
    if (!scored.length) return { ...NOT_FOUND, titles: all.map((x) => x.title) };
    return { articles: scored.map(({ x }) => ({ title: x.title, text: x.body, updated: dayOf(x.updatedAt) })) };
  },
});

const RANKED = { support: 'confirmed orders, then quotes sent, then new customers', ops: 'goods received + prepared + consolidated' } as Record<string, string>;
const employeeTool = tool({
  name: 'employee_evaluation',
  description: 'How employees did in a month, for "who is the best / worst employee", "how is X doing", "why is X behind". Without a name: every employee ranked inside their own role (rank 1 = best) with their main figures and late tasks. With a name: that employee\'s full evaluation: each indicator this month against the month before, the average of the role, six-month trend, rank, late tasks and late follow-ups. To explain WHY someone is behind, call it with the name and quote the weakest figures.',
  roles: ADMIN,
  args: z.strictObject({
    month: z.string().regex(/^\d{4}-\d{2}$/).optional().describe('YYYY-MM. Default: the current month. "Last month" = the month before today\'s.'),
    employee: text().optional().describe('Part of the employee\'s name.'),
  }),
  async run(_me, a) {
    const month = a.month ?? currentMonth();
    if (!monthRange(month) || month > currentMonth()) return { error: 'bad_arguments', details: ['month must be a past or current month, YYYY-MM'] };
    if (a.employee) {
      const db = await getDb();
      const found = await db.select({ id: staffUsers.id, name: staffUsers.name, role: staffUsers.role }).from(staffUsers).where(and(ilike(staffUsers.name, like(a.employee)), ne(staffUsers.role, 'pricing'))).limit(5);
      if (!found.length) return NOT_FOUND;
      if (found.length > 1) return { error: 'several_employees', names: found.map((f) => f.name) };
      const who = (await reviewRepo.employee(found[0].id))!;
      const r = await employeeReview(who, month);
      return {
        employee: who.name, ...reviewFacts(who.role, r), ranked_by: RANKED[who.role] ?? 'tasks finished', units: Object.fromEntries(r.keys.map((k) => [k, metricUnit(k) === 'pct' ? 'percent' : metricUnit(k) === 'money' ? k.split(':')[1] : 'count'])),
        link: `/staff/performance/${who.id}`, colleagues: r.colleagues.map((c) => ({ name: c.name, rank: c.rank, ...Object.fromEntries(r.main.map((k) => [k, c.m[k] ?? 0])) })),
      };
    }
    const groups = [];
    for (const role of ['support', 'ops', 'finance']) {
      const team = await reviewRepo.ofRole(role);
      if (!team.length) continue;
      const r = await employeeReview((await reviewRepo.employee(team[0].id))!, month);
      const late = await Promise.all(r.colleagues.map((c) => reviewRepo.tasksOverdue(c.id)));
      groups.push({
        role: role === 'support' ? 'sales' : role === 'ops' ? 'operations' : 'accounting', ranked_by: RANKED[role] ?? 'tasks finished',
        employees: r.colleagues.map((c, i) => ({ rank: c.rank, name: c.name, ...Object.fromEntries(r.main.map((k) => [k, c.m[k] ?? 0])), tasksOnTimePercent: c.m.tasksOnTime ?? null, lateTasksNow: late[i], link: `/staff/performance/${c.id}` })),
      });
    }
    return { month, month_in_progress: month === currentMonth(), note: 'Employees are comparable only inside the same role. Equal rank = same figures. All zero = nothing recorded in the system, not proof of bad work.', teams: groups };
  },
});

const attentionTool = tool({
  name: 'what_needs_attention',
  description: 'A health check of the whole company right now, with numbers and links: late shipments and containers, orders waiting, quotes unanswered, overdue invoices, receipts and expenses to review, customers without an owner, late follow-ups, tickets waiting, open claims, late projects and tasks, goods sitting long in the China warehouse. Use it for "how is the company", "what should I worry about", "summary of today", "what is late".',
  roles: ADMIN,
  args: z.strictObject({}),
  async run(me) {
    const t = true;
    const CHECKS: [string, string, { field: string; op?: '>' | '>='; value: string | number | boolean }[], string[], string][] = [
      ['late shipments', 'shipments', [{ field: 'late', value: t }], ['count', 'max:days_late'], '/staff/shipments'],
      ['shipments without an expected arrival date', 'shipments', [{ field: 'active', value: t }, { field: 'no_eta', value: t }], ['count'], '/staff/shipments'],
      ['containers late to leave China', 'containers', [{ field: 'late_departure', value: t }], ['count', 'max:days_late'], '/staff/containers'],
      ['containers late to arrive', 'containers', [{ field: 'late_arrival', value: t }], ['count', 'max:days_late'], '/staff/containers'],
      ['orders awaiting pricing', 'orders', [{ field: 'status', value: 'awaiting_pricing' }], ['count', 'max:days_in_status'], '/staff/orders?queue=awaiting_pricing'],
      ['quotes waiting for the customer', 'quotes', [{ field: 'status', value: 'sent' }], ['count'], '/staff/orders?queue=quote_ready'],
      ['overdue invoices', 'invoices', [{ field: 'overdue', value: t }], ['count', 'sum:remaining_usd', 'max:days_overdue'], '/staff/debts'],
      ['transfer receipts to review', 'payments', [{ field: 'status', value: 'pending' }], ['count'], '/staff/payments?status=pending'],
      ['expenses waiting for approval', 'expenses_and_revenues', [{ field: 'status', value: 'pending' }], ['count', 'sum:amount_usd'], '/staff/approvals'],
      ['customers without a responsible employee', 'customers', [{ field: 'unassigned', value: t }], ['count'], '/staff/distribution'],
      ['late customer follow-ups', 'customers', [{ field: 'follow_up_late', value: t }], ['count'], '/staff/neglect'],
      ['tickets waiting for our reply', 'tickets', [{ field: 'status', value: 'open' }], ['count', 'max:days_waiting_for_us'], '/staff/tickets'],
      ['open claims', 'claims', [{ field: 'open', value: t }], ['count', 'max:days_open'], '/staff/claims'],
      ['late tasks', 'tasks', [{ field: 'late', value: t }], ['count', 'max:days_late'], '/staff/tasks/reports?r=late'],
      ['late projects', 'projects', [{ field: 'late', value: t }], ['count', 'max:days_late'], '/staff/tasks/projects'],
      ['goods over 30 days in the China warehouse', 'china_warehouse', [{ field: 'days_in_warehouse', op: '>', value: 30 }], ['count', 'max:days_in_warehouse'], '/staff/warehouse'],
    ];
    const items = await Promise.all(CHECKS.map(async ([what, dataset, filters, metrics, link]) => {
      const r = (await analyse(me, { dataset, filters, metrics })) as { rows?: Record<string, unknown>[] };
      return { what, count: null as unknown, ...(r.rows?.[0] ?? {}), link };
    }));
    return { today: ksaDay(new Date()), items: items.filter((i) => i.count !== 0), nothing_wrong_in: items.filter((i) => i.count === 0).map((i) => i.what) };
  },
});

// ---------------------------------------------------------------- registry

const ALL: Def[] = [
  searchCustomers, getCustomer, listQuotes, listTickets, mySalesKpis,
  listOrders, getOrder, listShipments, getShipment, listTasks,
  listContainers, getContainer, listReceipts, listIncomplete, listBatches, listAcd, myOpsIndicators,
  financeReportTool, financeHomeTool, orderProfitTool, overdueDebtsTool, trialBalanceTool, accountBalanceTool,
  teamSalesTool, teamOpsTool, commissionsTool, countOrdersTool, countCustomersTool, containersSummaryTool, overdueTasksTool, staffListTool, recentActivityTool,
  employeeTool, attentionTool, articlesTool,
];

/** The tools of this employee's role. A role without tools gets none. */
export function toolsFor(me: AssistantUser): AssistantTool[] {
  const analyst = ANALYST.get(me.role as Role);
  return [...(analyst ? [analyst.tool] : []), ...ALL.filter((d) => (d.roles as string[]).includes(me.role)).map((d) => d.tool)];
}

const SALES_CAN = [
  'their own customers (the ones they are responsible for): stage, seriousness, follow-up dates, notes, contact details',
  'those customers\' orders, quotes with their totals, invoices\' status, shipments\' status and ETA',
  'their due follow-ups, their own tasks, the support tickets of their customers',
  'their own sales figures for today, this week or this month',
  'the claims, inspections, purchases and store requests of their own customers, and the projects and tasks they take part in',
];
const FIN_CAN = [
  'finance reports of a day, week, month or year: sales, revenues, expenses, profit, money received, unpaid and overdue amounts (US dollars)',
  'the accounting numbers of now: draft invoices, transfer receipts to confirm, pending expenses, money received today',
  'net profit per order and per month, the most profitable and the losing orders',
  'overdue debts per customer with aging',
  'the books: trial balance and the balance of any account',
  'invoices, payments, expenses, transfers, vouchers and exchange rates one by one, and customers\' names, phones and emails for collecting debts',
  'orders, shipments, containers, the China warehouse and claims, as on their pages',
];
const OPS_CAN = [
  'sea containers: status, dates, late ones, loading list and fill percentage',
  'China warehouse receipts, goods ready to ship, incomplete goods, consolidation batches',
  'shipments: tracking, status, ETA and events',
  'orders handed to operations, order status, buy-on-behalf stages, ACD certificates and their status',
  'their own tasks and projects and their own operations indicators',
  'customer tickets and claims',
];

/** Short English lines for the system prompt. */
export function scopeFor(role: string): { can: string[]; cannot: string[] } {
  if (role === 'support') {
    return {
      can: SALES_CAN,
      cannot: [
        'other employees\' customers and anything about them',
        'the warehouse, containers and ACD certificates',
        'accounting: payments, costs, profits, commission',
        'management reports, the team\'s figures, staff and permissions',
      ],
    };
  }
  if (role === 'ops') {
    return {
      can: OPS_CAN,
      cannot: [
        'any price or amount: quotes, invoices, payments, costs, goods values (except the declared values of an ACD certificate they handle themselves)',
        'the sales pipeline: customer stages, follow-ups, customer phone numbers and emails',
        'accounting and management reports, other employees\' figures, staff and permissions',
      ],
    };
  }
  if (role === 'admin') {
    return {
      can: [
        'everything in the system: this is the owner',
        'all customers and the sales pipeline, with quote and invoice amounts', ...SALES_CAN.slice(1, 3), ...OPS_CAN.slice(0, 4),
        ...FIN_CAN,
        'the sales team and the operations team performance tables, and the sales commission of a month',
        'counts of orders (by status, type, dates), of customers (by dates, seriousness, stage, owner, unassigned) and of containers',
        'any analysis over all of it: late shipments, warehouse, projects and tasks, employees compared and why, claims, tickets, store, container prices',
        'overdue tasks of all staff, the staff accounts (name, role, status) and the latest activity in the audit log',
        'their own tasks and figures',
      ],
      cannot: [],
    };
  }
  if (role === 'finance') {
    return {
      can: FIN_CAN,
      cannot: [
        'the sales pipeline: customer stages, seriousness, follow-ups and notes',
        'the team performance tables and commission, staff accounts, the audit log and permissions',
      ],
    };
  }
  return { can: [], cannot: ['any portal data: the assistant has no data tools for this role yet'] };
}
