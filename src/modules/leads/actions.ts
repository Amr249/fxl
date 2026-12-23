'use server';
import { assignmentStaff } from '@/modules/staff/assignment';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { getDb, schema } from '@/db';
import { and, eq, isNull } from 'drizzle-orm';
import { checkPhone, emailDomainExists } from '@/lib/contact-check';
import { canOpenCustomer } from '@/modules/crm/access';
import { fill, getDict, asLocale } from '@/lib/i18n';
import { isCountry } from '@/lib/world';
import { SOURCES } from '@/modules/crm/i18n';
import { audit, notify, notifyStaff } from '@/modules/notify';
import { dict as ordersDict } from '@/modules/orders/i18n';
import { docGroups } from '@/modules/orders/docs';
import { CONTAINER_TYPES, customsSchema, ORDER_TYPES, purchaseSchema, shippingSchema, transportSchema, type OrderType } from '@/modules/orders/schema';
import { createCustomsOrder, createPurchaseOrder, createShippingOrder, createTransportOrder, type Created } from '@/modules/orders/service';
import { moveOrder } from '@/modules/quotes/service';
import { dict as inspectionDict } from '@/modules/services/inspection/i18n';
import { inspectionSchema } from '@/modules/services/inspection/schema';
import { createInspectionOrder } from '@/modules/services/inspection/service';
import { dict as simpleDict } from '@/modules/services/simple/i18n';
import { carSchema, equipmentSchema, isSimpleType, sourcingSchema, visitSchema } from '@/modules/services/simple/schema';
import { createSimpleOrder } from '@/modules/services/simple/service';
import { dict as paymentDict } from '@/modules/services/supplier-payment/i18n';
import { supplierPaymentSchema } from '@/modules/services/supplier-payment/schema';
import { createSupplierPaymentOrder } from '@/modules/services/supplier-payment/service';
import { requireStaff } from '@/modules/staff/session';
import { leadsDict } from './i18n';
import { leadsRepo } from './repo';
import { createLeadCustomer } from './service';

export type LeadState = { ok?: string; error?: string; fields?: Record<string, string>; existing?: string } | null;
export type StaffOrderState = { error?: string; fields?: Record<string, string> } | null;

const localeOf = (fd: FormData) => asLocale(fd.get('locale'));
const isId = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

function failed(issues: z.core.$ZodIssue[], t: Record<string, string>) {
  const fields: Record<string, string> = {};
  for (const i of issues) fields[i.path.join('.') || 'form'] ??= t[i.message] ?? t.invalid;
  return { error: Object.values(fields)[0] ?? t.invalid, fields };
}

// ------------------------------------------------------------------ a customer added by staff

const leadSchema = z.object({
  fullName: z.string().trim().min(3, 'name').max(120, 'name'),
  country: z.string().trim().toUpperCase().refine(isCountry, 'country'),
  phone: z.string().trim().min(6, 'phone').max(20, 'phone'),
  companyName: z.string().trim().max(160).optional().transform((v) => v || null),
  email: z.string().trim().toLowerCase().email('emailBad').max(160).optional().or(z.literal('')).transform((v) => v || null),
  source: z.enum(SOURCES).default('whatsapp'),
  ownerId: z.string().uuid().optional().or(z.literal('')).transform((v) => v || undefined),
  note: z.string().trim().max(2000).optional().transform((v) => v || undefined),
});

const profileSchema = leadSchema.pick({ fullName:true, country:true, phone:true, companyName:true, email:true })
  .extend({ id:z.string().uuid(), original:z.string() });

export async function editCustomerAction(_: LeadState, fd: FormData): Promise<LeadState> {
  const locale = localeOf(fd);
  const me = await requireStaff(locale, ['support', 'ops', 'finance']);
  const t = leadsDict(locale).errors;
  if (!fd.has("companyName") || !fd.has("email")) return { error:t.invalid };
  const parsed = profileSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return failed(parsed.error.issues, t);
  const { id, original, fullName, country, companyName, email, phone: raw } = parsed.data;
  const db = await getDb();
  const { customers, passwordResets, otpCodes, sessions } = schema;
  const [cur] = await db.select({ ownerId: customers.ownerId, email: customers.email, phone: customers.phone })
    .from(customers).where(eq(customers.id, id));
  if (!cur || !canOpenCustomer(me, cur.ownerId)) return { error: t.invalid };
  const phone = raw === cur.phone ? raw : checkPhone(country, raw);
  if (!phone) return { error: t.phone, fields: { phone:t.phone } };
  if (email && email !== cur.email && !(await emailDomainExists(email))) return { error:t.emailDomain };
  const changes = { fullName, companyName, country, phone, email };
  try {
    const error = await db.transaction(async tx => {
      const [c] = await tx.select().from(customers).where(eq(customers.id, id)).for('update');
      if (!c || !canOpenCustomer(me, c.ownerId)) return t.invalid;
      if (original !== encodeURIComponent(JSON.stringify([c.fullName, c.companyName, c.country, c.phone, c.email])) ||
          c.phone !== cur.phone || c.email !== cur.email)
        return locale === 'ar' ? 'تم تعديل الملف. حدّث الصفحة قبل الحفظ.' : 'Profile changed. Refresh before saving.';
      if (!email && c.otpChannel === 'email')
        return locale === 'ar' ? 'البريد مطلوب لأن العميل يستقبل رمز الدخول عليه.' : 'Email is required for sign-in codes.';
      const fields = (Object.keys(changes) as (keyof typeof changes)[]).filter(k => changes[k] !== c[k]);
      if (!fields.length) return;
      await tx.update(customers).set({ ...changes,
        ...(phone !== c.phone ? { phoneVerifiedAt:null } : {}),
        ...(email !== c.email ? { emailVerifiedAt:null } : {}),
      }).where(eq(customers.id, id));
      if (phone !== c.phone || email !== c.email) {
        const now = new Date();
        await tx.update(otpCodes).set({ consumedAt:now }).where(and(eq(otpCodes.customerId,id), isNull(otpCodes.consumedAt)));
        await tx.update(passwordResets).set({ usedAt:now }).where(and(eq(passwordResets.kind,'customer'), eq(passwordResets.accountId,id), isNull(passwordResets.usedAt)));
        await tx.update(sessions).set({ revokedAt:now }).where(and(eq(sessions.customerId,id), isNull(sessions.revokedAt)));
      }
      await audit(tx, { actorType:'staff', actorId:me.id, action:'customer.profile', entity:'customer', entityId:id, diff:{ fields } });
    });
    if (error) return { error };
  } catch (err) {
    const e = err as { code?:string; cause?:{ code?:string } };
    return { error: e.code === '23505' || e.cause?.code === '23505' ? t.exists : t.generic };
  }
  revalidatePath('/' + locale + '/staff/customers/' + id);
  revalidatePath('/' + locale + '/staff/customers');
  return { ok: locale === 'ar' ? 'تم حفظ بيانات العميل' : 'Customer updated' };
}

/**
 * A sales employee adds a customer who never used the portal. The row is the same one a sign-up creates
 * (unverified contacts, WhatsApp codes), so the customer lands in it when they later sign in with this phone.
 */
export async function createLeadAction(_: LeadState, fd: FormData): Promise<LeadState> {
  const locale = localeOf(fd);
  const me = await requireStaff(locale, ['support']);
  const t = leadsDict(locale).errors;
  const p = leadSchema.safeParse(Object.fromEntries([...fd.entries()].filter(([, v]) => typeof v === 'string')));
  if (!p.success) return failed(p.error.issues, t);
  const v = p.data;
  const ownerId = me.role === 'admin' && v.ownerId ? v.ownerId : me.id;
  if (!(await assignmentStaff()).some((o) => o.id === ownerId)) return { error: t.owner, fields: { ownerId: t.owner } };
  const r = await createLeadCustomer(me.id, { fullName: v.fullName, country: v.country, phone: v.phone, companyName: v.companyName, email: v.email, source: v.source, note: v.note, ownerId });
  if (!r.ok) {
    if (r.code === 'phone') return { error: t.phone, fields: { phone: t.phone } };
    if (r.code === 'emailDomain') return { error: t.emailDomain, fields: { email: t.emailDomain } };
    // The link is shown only to someone who may open that customer; others just learn that it exists.
    if (r.code === 'exists') return { error: t.exists, existing: me.role === 'admin' || r.existing.ownerId === me.id ? r.existing.id : undefined };
    return { error: t.generic };
  }
  revalidatePath(`/${locale}/staff/customers`);
  redirect(`/${locale}/staff/customers/${r.id}`);
}

// ------------------------------------------------------------------ an order entered for a customer

/** Riyadh / Khartoum day, as the customer forms use. */
const today = () => new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10);
const all = (fd: FormData, name: string) => fd.getAll(name).map(String);

/** Error texts of the customer forms, so a staff entry reports a problem in the same words. */
function messages(locale: string, type: OrderType): Record<string, string> {
  return {
    ...(getDict(locale).shipping.errors as Record<string, string>), ...ordersDict(locale).errors,
    ...(isSimpleType(type) ? simpleDict(locale).errors : type === 'inspection' ? inspectionDict(locale).errors : type === 'supplier_payment' ? paymentDict(locale).errors : {}),
  };
}

/**
 * Creates a submitted order for a customer from the staff console. Validation and writing are the customer
 * portal's own (same schemas and services, intent = submit); afterwards the order is marked as entered by the employee.
 * Only a shipping order's required documents are collected here; staff ask for other files from the order page.
 */
export async function createStaffOrderAction(_: StaffOrderState, fd: FormData): Promise<StaffOrderState> {
  const locale = localeOf(fd);
  const me = await requireStaff(locale, ['support']);
  const d = leadsDict(locale);
  const type = String(fd.get('type') ?? '') as OrderType;
  const customerId = fd.get('customerId');
  if (!(ORDER_TYPES as readonly string[]).includes(type) || !isId(customerId)) return { error: d.errors.invalid };
  const c = await leadsRepo.customer(customerId);
  if (!c || (me.role !== 'admin' && c.ownerId !== me.id)) return { error: d.errors.notFound };

  const t = messages(locale, type);
  const customer = { id: c.id };
  // The employee sends the order, so the "send" rules apply. The prohibited-goods tick is the customer's own
  // statement: it passes validation here and is stored as the employee recorded it (see markStaffEntry).
  const raw = {
    ...Object.fromEntries([...fd.entries()].filter(([, v]) => typeof v === 'string' && v !== '')),
    intent: 'submit', prohibitedAck: 'on',
  };
  const bad = (issues: z.core.$ZodIssue[]) => failed(issues, t);

  let r: Created;
  if (type === 'shipping') {
    const containers = CONTAINER_TYPES.map((k) => ({ type: k, qty: Number.parseInt(String(fd.get(`container_${k}`) ?? ''), 10) || 0 })).filter((x) => x.qty > 0);
    const p = shippingSchema.safeParse({ ...raw, containers });
    if (!p.success) return bad(p.error.issues);
    r = await createShippingOrder(customer, p.data, docGroups(fd));
  } else if (type === 'customs') {
    const p = customsSchema.safeParse(raw);
    if (!p.success) return bad(p.error.issues);
    r = await createCustomsOrder(customer, p.data, []);
  } else if (type === 'purchase') {
    const [url, qty, desc, price] = ['itemUrl', 'itemQty', 'itemDesc', 'itemPrice'].map((k) => all(fd, k));
    const items = all(fd, 'itemName').map((name, i) => ({ name, productUrl: url[i] ?? '', qty: qty[i] || 1, description: desc[i] ?? '', targetPrice: price[i] ?? '' }));
    const p = purchaseSchema.safeParse({ ...raw, items });
    if (!p.success) return bad(p.error.issues);
    r = await createPurchaseOrder(customer, p.data);
  } else if (type === 'transport') {
    const p = transportSchema(today()).safeParse(raw);
    if (!p.success) return bad(p.error.issues);
    r = await createTransportOrder(customer, p.data);
  } else if (type === 'sourcing') {
    const links = String(fd.get('links') ?? '').split(/\s+/).filter(Boolean);
    const p = sourcingSchema(today()).safeParse({ ...raw, links });
    if (!p.success) return bad(p.error.issues);
    r = await createSimpleOrder(customer, type, p.data, []);
  } else if (type === 'visit') {
    const p = visitSchema(today()).safeParse({ ...raw, services: all(fd, 'services') });
    if (!p.success) return bad(p.error.issues);
    r = await createSimpleOrder(customer, type, p.data, []);
  } else if (type === 'car') {
    const p = carSchema(new Date().getUTCFullYear()).safeParse(raw);
    if (!p.success) return bad(p.error.issues);
    r = await createSimpleOrder(customer, type, p.data, []);
  } else if (type === 'equipment') {
    const p = equipmentSchema(today()).safeParse(raw);
    if (!p.success) return bad(p.error.issues);
    r = await createSimpleOrder(customer, type, p.data, []);
  } else if (type === 'inspection') {
    const p = inspectionSchema(today()).safeParse({ ...raw, checks: all(fd, 'checks') });
    if (!p.success) return bad(p.error.issues);
    r = await createInspectionOrder(customer, p.data, []);
  } else {
    // The portal refuses to send a supplier payment without the supplier's invoice, and only the customer can upload one.
    // The answers are validated as sent, saved as a draft, then sent below; staff ask for the invoice from the order page.
    const p = supplierPaymentSchema(today()).safeParse({ ...raw, hasInvoice: true });
    if (!p.success) return bad(p.error.issues);
    r = await createSupplierPaymentOrder(customer, { ...p.data, intent: 'draft' }, [], []);
  }
  if (!r.ok) {
    const msg = t[r.code] ?? t.invalid;
    return { error: msg, fields: r.field ? { [r.field]: msg } : undefined };
  }

  const orderId = r.value.id;
  const db = await getDb();
  await db.transaction(async (tx) => {
    const o = await leadsRepo.order(tx, orderId, c.id);
    if (!o || o.createdByStaffId) return; // the same form sent twice
    if (o.status === 'draft') {
      await moveOrder(tx, { orderId, from: 'draft', to: 'awaiting_pricing', actor: 'customer', actorId: c.id });
      await notify(tx, c.id, 'order.submitted', { orderNo: o.orderNo, orderId, type });
      await notifyStaff(tx, 'order.submitted', { orderNo: o.orderNo, orderId, type, customerId: c.id }, { by: me.id });
    }
    await leadsRepo.markStaffEntry(tx, orderId, me.id, fd.get('ack') === 'on', fill(d.byStaff, { name: me.name }));
    await audit(tx, { actorType: 'staff', actorId: me.id, action: 'order.create_for_customer', entity: 'order', entityId: orderId, diff: { orderNo: o.orderNo, type, customerId: c.id } });
  });
  revalidatePath(`/${locale}/staff/orders`);
  revalidatePath(`/${locale}/staff/customers/${c.id}`);
  revalidatePath(`/${locale}/staff`);
  redirect(`/${locale}/staff/orders/${orderId}`);
}
