'use server';

import { revalidatePath } from 'next/cache';
import { docGroups } from '@/modules/orders/docs';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { getDb } from '@/db';
import { DEST_COUNTRIES } from '@/lib/countries';
import { fill, getDict } from '@/lib/i18n';
import type { Result } from '@/lib/result';
import { isCountry } from '@/lib/world';
import type { ClaimFormState } from '@/modules/claims/actions';
import { dict as claimsDict } from '@/modules/claims/i18n';
import { newClaimSchema } from '@/modules/claims/schema';
import { createClaim } from '@/modules/claims/service';
import { createLeadCustomer } from '@/modules/leads/service';
import { audit } from '@/modules/notify';
import { kickOutbox } from '@/modules/notify/sender';
import type { FormState } from '@/modules/orders/actions';
import { dict as ordersDict } from '@/modules/orders/i18n';
import { DOC_FIELD, SHIPMENT_DOCS } from '@/modules/orders/required-docs';
import { customsSchema, packingSchema, purchaseSchema, shippingSchema, transportSchema } from '@/modules/orders/schema';
import { createCustomsOrder, createPurchaseOrder, createShippingOrder, createTransportOrder, savePackingList, type Created } from '@/modules/orders/service';
import { quotesRepo } from '@/modules/quotes/repo';
import { ownerScope } from '@/modules/quotes/service';
import { dict as payDict } from '@/modules/services/supplier-payment/i18n';
import { dict as shipDict } from '@/modules/shipments/i18n';
import { shipmentFields, toNewShipment } from '@/modules/shipments/input';
import { createShipment, createShipmentWithQuickOrder } from '@/modules/shipments/service';
import { requireStaff, type Staff } from '@/modules/staff/session';
import type { QuoteFormState } from '@/modules/store/portal-actions';
import { storeDict } from '@/modules/store/portal-i18n';
import { createQuoteRequest, quoteRequestSchema } from '@/modules/store/requests';
import type { TicketFormState } from '@/modules/support/actions';
import { dict as supportDict } from '@/modules/support/i18n';
import { newTicketSchema } from '@/modules/support/schema';
import { createTicket } from '@/modules/support/service';
import { canPick, isUuid, newCustomerOwner } from './access';
import { FLOWS, type EntryFlow } from './flows';
import { entryDict } from './i18n';
import { entryRepo } from './repo';

// Every action here re-checks the staff session (any console role; the price updater is sent to the pricing desk by
// requireStaff) and that the chosen customer is one this employee may work on.

export type NewCustomerState = { error?: string; fields?: Record<string, string>; existing?: { id: string; name: string; code: string } } | null;
export type EntryShipmentState = { error?: string; fields?: Record<string, string> } | null;

const localeOf = (fd: FormData) => (fd.get('locale') === 'en' ? 'en' : 'ar');
const rawFields = (fd: FormData) => Object.fromEntries([...fd.entries()].filter(([k, v]) => typeof v === 'string' && v !== '' && !k.startsWith('$')));
const jsonField = (fd: FormData, name: string): unknown => { try { return JSON.parse(String(fd.get(name) || '[]')); } catch { return []; } };
const ids = (fd: FormData, name: string) => fd.getAll(name).map(String).filter(isUuid);

function failed(issues: z.core.$ZodIssue[], t: Record<string, string>) {
  const fields: Record<string, string> = {};
  for (const i of issues) fields[i.path.join('.') || 'form'] ??= t[i.message] ?? t.invalid;
  return { error: Object.values(fields)[0] ?? t.invalid, fields };
}

/** The chosen customer, or null when missing or not one this employee may work on. */
async function pickedCustomer(me: Staff, id: unknown) {
  if (!isUuid(id)) return null;
  const c = await entryRepo.customer(id);
  return c && canPick(me, c.ownerId) ? c : null;
}

// ------------------------------------------------------------------ a customer who is not registered yet

const customerSchema = z.object({
  fullName: z.string().trim().min(3, 'name').max(120, 'name'),
  country: z.string().trim().toUpperCase().refine(isCountry, 'country'),
  phone: z.string().trim().min(6, 'phone').max(20, 'phone'),
  companyName: z.string().trim().max(160).optional().transform((v) => v || null),
  email: z.string().trim().toLowerCase().email('emailBad').max(160).optional().or(z.literal('')).transform((v) => v || null),
  flow: z.enum(Object.keys(FLOWS) as [EntryFlow, ...EntryFlow[]]),
});

/** Adds the customer (the same record the customers page creates: customer number, no password) and returns to the flow with them chosen. */
export async function addCustomerAction(_: NewCustomerState, fd: FormData): Promise<NewCustomerState> {
  const locale = localeOf(fd);
  const me = await requireStaff(locale);
  const t = entryDict(locale).errors;
  const p = customerSchema.safeParse(Object.fromEntries([...fd.entries()].filter(([, v]) => typeof v === 'string')));
  if (!p.success) return failed(p.error.issues, t);
  const v = p.data;
  const r = await createLeadCustomer(me.id, { fullName: v.fullName, country: v.country, phone: v.phone, companyName: v.companyName, email: v.email, source: 'other', ownerId: newCustomerOwner(me) });
  if (!r.ok) {
    if (r.code === 'phone') return { error: t.phone, fields: { phone: t.phone } };
    if (r.code === 'emailDomain') return { error: t.emailDomain, fields: { email: t.emailDomain } };
    if (r.code === 'exists') {
      // the existing customer is offered only to someone who may work on them; others just learn that the number is taken
      const e = r.existing;
      return canPick(me, e.ownerId)
        ? { error: fill(t.exists, { name: e.fullName, code: e.accountCode }), existing: { id: e.id, name: e.fullName, code: e.accountCode } }
        : { error: t.existsHidden };
    }
    return { error: t.generic };
  }
  revalidatePath(`/${locale}/staff/customers`);
  redirect(`/${locale}/staff/${FLOWS[v.flow]}?customer=${r.id}`);
}

// ------------------------------------------------------------------ a ticket, a claim or a product quote request for a customer

const text = (fd: FormData, k: string) => { const v = fd.get(k); return typeof v === 'string' && v.trim() !== '' ? v.trim() : undefined; };
const invalid = (issues: z.core.$ZodIssue[], e: Record<string, string>) => {
  const fieldErrors: Record<string, string> = {};
  for (const i of issues) fieldErrors[String(i.path[0] ?? 'form')] ??= e[i.message] ?? e.generic;
  return { error: Object.values(fieldErrors)[0], fieldErrors };
};
const refused = (r: { code: string; field?: string }, e: Record<string, string>) => {
  const msg = e[r.code] ?? e.generic;
  return { error: msg, fieldErrors: r.field ? { [r.field]: msg } : undefined };
};

export async function staffNewTicketAction(_: TicketFormState, fd: FormData): Promise<TicketFormState> {
  const locale = localeOf(fd);
  const me = await requireStaff(locale, ['support', 'ops']);
  const c = await pickedCustomer(me, fd.get('customerId'));
  if (!c) return { error: entryDict(locale).errors.customer };
  const e = supportDict(locale).errors as Record<string, string>;
  const p = newTicketSchema.safeParse({ subject: text(fd, 'subject') ?? '', category: text(fd, 'category'), orderId: text(fd, 'orderId'), body: text(fd, 'body') ?? '', files: ids(fd, 'files') });
  if (!p.success) return invalid(p.error.issues, e);
  const r = await createTicket(c, p.data, { id: me.id });
  if (!r.ok) return refused(r, e);
  kickOutbox();
  revalidatePath(`/${locale}/staff/tickets`);
  revalidatePath(`/${locale}/support`);
  redirect(`/${locale}/staff/tickets/${r.value.id}`);
}

export async function staffNewClaimAction(_: ClaimFormState, fd: FormData): Promise<ClaimFormState> {
  const locale = localeOf(fd);
  const me = await requireStaff(locale, ['ops', 'support', 'finance']);
  const c = await pickedCustomer(me, fd.get('customerId'));
  if (!c) return { error: entryDict(locale).errors.customer };
  const e = claimsDict(locale).errors as Record<string, string>;
  const p = newClaimSchema.safeParse({
    shipmentId: text(fd, 'shipmentId') ?? '', kind: text(fd, 'kind'), description: text(fd, 'description') ?? '',
    claimedAmount: text(fd, 'claimedAmount')?.replace(/[,\s]/g, '').replace('٫', '.'), currency: text(fd, 'currency'), files: ids(fd, 'files'),
  });
  if (!p.success) return invalid(p.error.issues, e);
  const r = await createClaim(c, p.data, { id: me.id });
  if (!r.ok) return refused(r, e);
  kickOutbox();
  revalidatePath(`/${locale}/staff/claims`, 'layout');
  revalidatePath(`/${locale}/claims`, 'layout');
  redirect(`/${locale}/staff/claims/${r.value.id}`);
}

/** Any console role. Management answers the requests, so only management is sent to their list. */
export async function staffProductRequestAction(_: QuoteFormState, fd: FormData): Promise<QuoteFormState> {
  const locale = localeOf(fd);
  const me = await requireStaff(locale);
  const d = entryDict(locale);
  const c = await pickedCustomer(me, fd.get('customerId'));
  if (!c) return { error: d.errors.customer };
  const e = { ...storeDict(locale).errors, open: d.requestOpen };
  const p = quoteRequestSchema.safeParse({ slug: text(fd, 'slug') ?? '', quantity: text(fd, 'quantity') ?? '', note: text(fd, 'note') });
  if (!p.success) return invalid(p.error.issues, e);
  const r = await createQuoteRequest(c, p.data, { id: me.id, note: fill(d.requestBy, { name: me.name }) });
  if (!r.ok) return refused(r, e);
  kickOutbox();
  revalidatePath(`/${locale}/staff/store`, 'layout');
  revalidatePath(`/${locale}/products`, 'layout');
  if (me.role === 'admin') redirect(`/${locale}/staff/store/requests`);
  return { ok: d.requestSent };
}

// ------------------------------------------------------------------ an order entered for a customer

/** Riyadh / Khartoum day, as the customer forms use. */
const today = () => new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10);
type OrderFor = { id: string; staff: { id: string; note: string } };

/**
 * Shared by the four order actions: session, customer, the portal's own validation (as a sent request: staff do not save
 * drafts), then the portal's own service, told who entered the order. The prohibited-goods tick is the customer's statement:
 * it never blocks a staff entry and is stored as the employee recorded it.
 */
async function enter(fd: FormData, run: (customer: OrderFor, raw: Record<string, unknown>, t: Record<string, string>) => Promise<{ issues: z.core.$ZodIssue[] } | { r: Created; manualPacking?: boolean }>): Promise<FormState> {
  const locale = localeOf(fd);
  const me = await requireStaff(locale);
  const d = entryDict(locale);
  const c = await pickedCustomer(me, fd.get('customerId'));
  if (!c) return { error: d.errors.customer };
  const t: Record<string, string> = { ...payDict(locale).errors, ...(getDict(locale).shipping.errors as Record<string, string>), ...ordersDict(locale).errors };
  const out = await run({ id: c.id, staff: { id: me.id, note: fill(d.byStaff, { name: me.name }) } }, { ...rawFields(fd), intent: 'submit', prohibitedAck: 'on' }, t);
  if ('issues' in out) return failed(out.issues, t);
  if (!out.r.ok) return serviceError(out.r, t);
  for (const p of [`/${locale}/staff/orders`, `/${locale}/staff/customers/${c.id}`, `/${locale}/staff`, `/${locale}/orders`, `/${locale}/dashboard`]) revalidatePath(p);
  redirect(`/${locale}/staff/orders/${out.r.value.id}${out.manualPacking ? '/packing' : ''}`);
}
function serviceError(r: Extract<Result<unknown>, { ok: false }>, t: Record<string, string>): FormState {
  const msg = t[r.code] ?? t.invalid;
  return { error: msg, fields: r.field ? { [r.field]: msg } : undefined };
}
const acked = (fd: FormData) => fd.get('prohibitedAck') === 'on';

export async function staffShippingAction(_: FormState, fd: FormData): Promise<FormState> {
  return enter(fd, async (customer, raw) => {
    const p = shippingSchema.safeParse({ ...raw, containers: jsonField(fd, 'containers') });
    if (!p.success) return { issues: p.error.issues };
    return { r: await createShippingOrder(customer, { ...p.data, prohibitedAck: acked(fd) }, docGroups(fd)), manualPacking: p.data.packingMethod === 'manual' };
  });
}

export async function staffCustomsAction(_: FormState, fd: FormData): Promise<FormState> {
  return enter(fd, async (customer, raw) => {
    const p = customsSchema.safeParse(raw);
    if (!p.success) return { issues: p.error.issues };
    return { r: await createCustomsOrder(customer, { ...p.data, prohibitedAck: acked(fd) }, docGroups(fd)) };
  });
}

export async function staffPurchaseAction(_: FormState, fd: FormData): Promise<FormState> {
  return enter(fd, async (customer, raw) => {
    const p = purchaseSchema.safeParse({ ...raw, items: jsonField(fd, 'items') });
    if (!p.success) return { issues: p.error.issues };
    return { r: await createPurchaseOrder(customer, { ...p.data, prohibitedAck: acked(fd) }) };
  });
}

export async function staffTransportAction(_: FormState, fd: FormData): Promise<FormState> {
  return enter(fd, async (customer, raw) => {
    const p = transportSchema(today()).safeParse(raw);
    if (!p.success) return { issues: p.error.issues };
    return { r: await createTransportOrder(customer, { ...p.data, prohibitedAck: acked(fd) }) };
  });
}

/** The packing list of a shipping order, filled in by staff with the portal's own tool and rules. */
export async function staffPackingAction(_: FormState, fd: FormData): Promise<FormState> {
  const locale = localeOf(fd);
  const me = await requireStaff(locale);
  const d = entryDict(locale);
  const t: Record<string, string> = { ...(getDict(locale).shipping.errors as Record<string, string>), ...ordersDict(locale).errors };
  const p = packingSchema.safeParse({ ...rawFields(fd), cartons: jsonField(fd, 'cartons') });
  if (!p.success) return failed(p.error.issues, t);
  const o = (await quotesRepo.staffDetail(p.data.orderId, ownerScope(me)))?.order; // another sales employee's customer: not found
  if (!o || o.type !== 'shipping') return { error: d.errors.packing };
  const r = await savePackingList({ id: o.customerId }, p.data);
  if (!r.ok) return serviceError(r, t);
  await audit(await getDb(), { actorType: 'staff', actorId: me.id, action: 'order.packing', entity: 'order', entityId: o.id, diff: { orderNo: o.orderNo, ...r.value } });
  revalidatePath(`/${locale}/staff/orders/${o.id}`);
  revalidatePath(`/${locale}/orders/${o.id}`);
  return { ok: d.packingSaved };
}

// ------------------------------------------------------------------ a shipment entered for a customer

const QUICK_TYPES = ['shipping', 'customs', 'purchase', 'transport'] as const;
const shipmentSchema = z.object({
  ...shipmentFields,
  orderChoice: z.enum(['existing', 'quick'], { message: 'choice' }),
  orderId: z.string().optional(),
  quickType: z.string().optional(),
  quickDescription: z.string().trim().max(2000).optional(),
  quickDestCountry: z.string().optional(),
});

/**
 * A shipment always belongs to an order of the chosen customer: one of their accepted / in-progress orders, or a quick
 * order written in the same transaction (shipments/service.ts).
 */
export async function staffShipmentAction(_: EntryShipmentState, fd: FormData): Promise<EntryShipmentState> {
  const locale = localeOf(fd);
  const me = await requireStaff(locale);
  const d = entryDict(locale);
  const st = shipDict(locale).errors as Record<string, string>;
  const c = await pickedCustomer(me, fd.get('customerId'));
  if (!c) return { error: d.errors.customer };
  const p = shipmentSchema.safeParse(Object.fromEntries([...fd.entries()].filter(([k, v]) => typeof v === 'string' && !k.startsWith('$'))));
  if (!p.success) return failed(p.error.issues, { ...st, ...d.errors, invalid: d.errors.invalid });
  const v = p.data;
  const shipment = toNewShipment(v);

  let r: Awaited<ReturnType<typeof createShipment>>;
  let orderId: string;
  if (v.orderChoice === 'existing') {
    // the order must be this customer's (createShipment then checks its status)
    const o = isUuid(v.orderId) ? await entryRepo.orderOf(v.orderId, c.id) : null;
    if (!o) return { error: d.errors.order, fields: { orderId: d.errors.order } };
    orderId = o.id;
    r = await createShipment(me.id, o.id, shipment);
  } else {
    const type = QUICK_TYPES.find((x) => x === v.quickType);
    if (!type) return { error: d.errors.quickType, fields: { quickType: d.errors.quickType } };
    const description = v.quickDescription ?? '';
    if (description.length < 3) return { error: d.errors.quickDesc, fields: { quickDescription: d.errors.quickDesc } };
    const destCountry = (DEST_COUNTRIES as readonly string[]).includes(v.quickDestCountry ?? '') ? v.quickDestCountry : null;
    const q = await createShipmentWithQuickOrder(me.id, c.id, { type, description, destCountry, docs: docGroups(fd), note: fill(d.quickNote, { name: me.name }) }, shipment);
    orderId = q.ok ? q.value.orderId : '';
    r = q;
  }
  if (!r.ok && r.field) {
    // a quick order without its documents: mark every box left empty
    const oe = ordersDict(locale).errors as Record<string, string>;
    const fields = Object.fromEntries(SHIPMENT_DOCS.map((k) => DOC_FIELD[k]).filter((f) => f === r.field || !ids(fd, f).length).map((f) => [f, oe[f]]));
    return { error: oe[r.field], fields };
  }
  if (!r.ok) return { error: r.code === 'order' ? d.errors.orderStatus : (st[r.code] ?? d.errors.generic) };
  for (const path of [`/${locale}/staff/shipments`, `/${locale}/staff/orders`, `/${locale}/staff/orders/${orderId}`, `/${locale}/staff/customers/${c.id}`, `/${locale}/shipments`, `/${locale}/orders`, `/${locale}/dashboard`]) revalidatePath(path);
  redirect(`/${locale}/staff/shipments/${r.value.id}`);
}
