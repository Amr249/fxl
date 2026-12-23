// Turns an event (type + payload) into: an icon, a title, a sentence (in-app, email, WhatsApp), and the portal page it is about.
// Pure functions, no database: safe to import from server components and from the outbox sender.
// What the owner changed (texts, stage names, custom statuses) comes in as `ctx`, loaded by ./overrides.ts.
import { emailButton, emailShell, esc } from '@/lib/email-layout';
import { asLocale, getDict } from '@/lib/i18n';
import type { IconName } from '@/ui/icons';
import { eventKey, renderEvent, tplKey, type NotifyCtx } from './custom';
import { dict, type EventVars, type Part, type Parts } from './i18n';

export type Payload = Record<string, unknown>;

/** Old type names already in the database (first version of the orders module and the demo seed). */
const ALIASES: Record<string, string> = { order_sent: 'order.submitted', quote_ready: 'quote.sent', needs_action: 'order.needs_action' };
export const canonicalType = (type: string) => ALIASES[type] ?? type;

const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : typeof v === 'number' ? String(v) : undefined);
const code = (v: unknown): Part | undefined => { const s = str(v); return s ? { c: s } : undefined; };

export function fmtAmount(total: unknown, currency: unknown) {
  const n = Number(total);
  if (total === undefined || total === null || total === '' || !Number.isFinite(n)) return undefined;
  return `${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${str(currency) ?? 'USD'}`;
}

function vars(p: Payload, locale: string, ctx?: NotifyCtx): EventVars {
  const t = getDict(locale);
  const l = locale !== 'ar' ? 'en' : 'ar';
  const stage = str(p.stage);
  // a tracking update recorded with a custom status is announced by that status' name
  const custom = ctx?.statusLabels[Number(p.statusId)]?.[l];
  const status = str(p.status) ?? str(p.toStatus);
  const amount = fmtAmount(p.total ?? p.amount, p.currency);
  return {
    order: code(p.orderNo), invoice: code(p.invoiceNo), tracking: code(p.trackingNo), ticket: code(p.ticketNo),
    amount: amount ? { c: amount } : undefined,
    stage: stage ? (custom || ctx?.stageLabels[l][stage] || ((t.shipments.stage as Record<string, string>)[stage] ?? stage)) : undefined,
    status: status ? ((t.orders.status as Record<string, string>)[status] ?? status) : undefined,
    note: str(p.customerReason ?? p.note)?.slice(0, 300), subject: str(p.subject)?.slice(0, 120), customer: str(p.customerName), result: str(p.result),
    expected: code(p.expected), received: code(p.received), difference: code(p.difference),
    receipt: code(p.receiptNo), cartons: code(p.cartons), supplier: str(p.supplier)?.slice(0, 120),
    claim: code(p.claimNo), claimStatus: str(p.claimStatus), entry: code(p.entryNo),
    count: typeof p.count === 'number' ? p.count : undefined,
    container: code(p.containerNo),
    product: str(p.productName)?.slice(0, 160),
    lines: Array.isArray(p.lines) ? p.lines.filter((x): x is string => typeof x === 'string').slice(0, 40) : undefined,
  };
}

const ICONS: Record<string, IconName> = {
  'order.submitted': 'package', 'order.needs_action': 'warning', 'order.status': 'package',
  'quote.sent': 'calculator', 'quote.accepted': 'check', 'quote.rejected': 'close',
  'invoice.issued': 'invoice', 'payment.received': 'cash', 'payment.rejected': 'warning',
  'shipment.stage': 'ship', 'ticket.reply': 'chat', 'ticket.message': 'chat', 'ticket.new': 'chat', 'agent.handoff': 'chat', 'agent.gaps': 'document', 'ticket.assigned': 'chat', 'payment.receipt': 'cash',
  'inspection.report': 'inspection', 'supplier_payment.recorded': 'cash',
  'warehouse.mismatch': 'warehouse', 'warehouse.cbm_difference': 'warehouse', 'warehouse.received': 'warehouse', 'warehouse.packed': 'warehouse', 'warehouse.waybill': 'document',
  'claim.status': 'warning', 'claim.new': 'warning',
  'acd.approved': 'document', 'purchase.stage': 'factory',
  'expense.approved': 'check', 'expense.rejected': 'close',
  'admin.daily_summary': 'document',
  'store.quote_request': 'container', 'container.late': 'container',
  'customer.new': 'user', 'customer.assigned': 'user', 'order.customer_reply': 'chat', 'order.cancelled': 'close', 'order.handoff': 'route',
  'packing.updated': 'document', 'documents.uploaded': 'document', 'invoice.request': 'invoice', 'invoice.approved': 'invoice', 'invoice.drafts': 'invoice', 'invoice.overdue': 'warning',
  'quote.approval': 'calculator', 'quote.decided': 'calculator', 'credit.requested': 'cash', 'credit.decided': 'cash', 'expense.submitted': 'cash',
};

/** Path inside the customer portal (no locale prefix). Falls back to the section list when the id is missing. */
export function customerPath(type: string, p: Payload): string {
  const t = canonicalType(type);
  const id = (k: string) => str(p[k]);
  if (t.startsWith('claim.')) return id('claimId') ? `claims/${id('claimId')}` : 'claims';
  if (t.startsWith('ticket.')) return id('ticketId') ? `support/${id('ticketId')}` : 'support';
  if (t.startsWith('invoice.') || t.startsWith('payment.')) return id('invoiceId') ? `invoices/${id('invoiceId')}` : 'invoices';
  if (t.startsWith('shipment.')) return id('shipmentId') ? `shipments/${id('shipmentId')}` : id('orderId') ? `orders/${id('orderId')}` : 'shipments';
  if (t.startsWith('order.') || t.startsWith('quote.') || t.startsWith('inspection.') || t.startsWith('supplier_payment.') || t.startsWith('acd.') || t.startsWith('purchase.')) return id('orderId') ? `orders/${id('orderId')}` : 'orders';
  if (t === 'warehouse.waybill' && id('receiptId')) return `warehouse/${id('receiptId')}/waybill`;
  if (t.startsWith('warehouse.')) return 'warehouse';
  return 'notifications';
}

/** Path inside the staff console (no locale prefix). */
export function staffPath(type: string, p: Payload): string {
  const id = (k: string) => str(p[k]);
  if (type === 'quote.approval' || type === 'credit.requested') return 'staff/approvals';
  if (type.startsWith('container.')) return id('containerId') ? `staff/containers/${id('containerId')}` : 'staff/containers';
  if (type.startsWith('claim.')) return id('claimId') ? `staff/claims/${id('claimId')}` : 'staff/claims';
  if (type.startsWith('expense.')) return id('entryId') ? `staff/finance/entries/${id('entryId')}` : 'staff/finance/entries';
  if (type === 'agent.gaps') return 'staff/agent-chats'; // the list of open questions
  if (type === 'agent.handoff' && id('ticketId')) return `staff/tickets/${id('ticketId')}`;
  if (type.startsWith('ticket.')) return id('ticketId') ? `staff/tickets/${id('ticketId')}` : 'staff/tickets';
  if (type === 'payment.receipt' && id('paymentId')) return `staff/payments/${id('paymentId')}`; // the transfer to review
  if (type.startsWith('payment.') || type.startsWith('invoice.')) return id('invoiceId') ? `staff/invoices/${id('invoiceId')}` : 'staff/payments';
  if (type.startsWith('store.')) return 'staff/store/requests'; // quote requests on catalogue products
  if (id('orderId')) return `staff/orders/${id('orderId')}`;
  if (id('customerId')) return `staff/customers/${id('customerId')}`;
  if (type === 'customer.assigned') return 'staff/customers'; // a bulk hand-over: the employee's own list
  return 'staff';
}

export type Described = { type: string; icon: IconName; title: string; parts: Parts; text: string; path: string };

export const plain = (parts: Parts) => parts.map((x) => (typeof x === 'string' ? x : x.c)).join('').replace(/\s+/g, ' ').trim();

/** Customer-facing sentence for the bell, the email and WhatsApp: the owner's text when there is one (ctx), else the built-in one. */
export function describe(type: string, payload: unknown, locale: string, ctx?: NotifyCtx): Described {
  const t = canonicalType(type);
  const p = (payload && typeof payload === 'object' ? payload : {}) as Payload;
  const d = dict(locale);
  const v = vars(p, locale, ctx);
  const key = d.events[t] ? eventKey(t, v) : '_';
  const { title, parts } = renderEvent(key, v, locale, ctx?.templates[tplKey(key, locale)]);
  return { type: t, icon: ICONS[t] ?? 'bell', title, parts, text: plain(parts), path: customerPath(t, p) };
}

/** Staff alert sentence. */
export function describeStaff(type: string, payload: unknown, locale: string, ctx?: NotifyCtx): Described {
  const p = (payload && typeof payload === 'object' ? payload : {}) as Payload;
  const d = dict(locale);
  const key = type !== 'ticket.message' ? type : p.kind === 'new' ? 'ticket.new' : p.kind === 'reopened' ? 'ticket.reopened' : type;
  const s = d.staff[key] ?? d.events[canonicalType(type)] ?? d.staff._;
  const parts = s.text(vars(p, locale, ctx));
  return { type, icon: ICONS[type] ?? 'bell', title: s.title, parts, text: plain(parts), path: staffPath(type, p) };
}

// ------------------------------------------------------------------ WhatsApp Cloud API templates
// Business-initiated WhatsApp messages must use templates approved by Meta (category "Utility").
// Each template is created in Arabic (ar) and English (en) under the same name, with a "Visit website" URL button
// whose URL is `${PORTAL_URL}/{{1}}` (dynamic suffix = "ar/orders/<id>" etc.). Names can be overridden by env.
export type WaTemplate = { key: string; env: string; name: string; params: string[]; button?: string };

const WA_DEFAULTS = {
  order_received: 'fxl_order_received', // {{1}} name, {{2}} order no
  order_action: 'fxl_order_action', // {{1}} name, {{2}} order no, {{3}} what is needed
  order_update: 'fxl_order_update', // {{1}} name, {{2}} order no, {{3}} update
  quote_ready: 'fxl_quote_ready', // {{1}} name, {{2}} order no, {{3}} amount
  invoice_issued: 'fxl_invoice_issued', // {{1}} name, {{2}} invoice no, {{3}} amount
  payment_received: 'fxl_payment_received', // {{1}} name, {{2}} amount, {{3}} invoice no
  payment_rejected: 'fxl_payment_rejected', // {{1}} name, {{2}} invoice no, {{3}} reason
  shipment_update: 'fxl_shipment_update', // {{1}} name, {{2}} tracking / order no, {{3}} stage
  ticket_reply: 'fxl_ticket_reply', // {{1}} name, {{2}} ticket no
  account_update: 'fxl_account_update', // {{1}} name, {{2}} update text (fallback for any other event)
  staff_alert: 'fxl_staff_alert', // {{1}} alert title, {{2}} details
} as const;
export type WaKey = keyof typeof WA_DEFAULTS;
export const WA_TEMPLATE_KEYS = Object.keys(WA_DEFAULTS) as WaKey[];

function waName(key: WaKey) {
  const env = `WHATSAPP_TPL_${key.toUpperCase()}`;
  return { env, name: process.env[env] || WA_DEFAULTS[key] };
}

/** Meta rejects empty parameters, new lines, tabs and more than 4 spaces in a row. */
const waText = (s: string | undefined, max = 200) => (s ?? '').replace(/[\n\r\t]+/g, ' ').replace(/ {4,}/g, '   ').trim().slice(0, max) || '—';
const partText = (x: Part | undefined) => (x === undefined ? undefined : typeof x === 'string' ? x : x.c);

export function waTemplate(type: string, payload: unknown, locale: string, customerName: string | undefined, ctx?: NotifyCtx): WaTemplate {
  const t = canonicalType(type);
  const p = (payload && typeof payload === 'object' ? payload : {}) as Payload;
  const v = vars(p, locale, ctx);
  const name = waText(customerName?.split(/\s+/)[0], 60);
  const d = describe(t, p, locale, ctx);
  const button = `${asLocale(locale)}/${d.path}`;
  const mk = (key: WaKey, params: (string | undefined)[]): WaTemplate => ({ key, ...waName(key), params: params.map((x) => waText(x)), button });
  switch (t) {
    case 'order.submitted': return mk('order_received', [name, partText(v.order)]);
    case 'order.needs_action': return mk('order_action', [name, partText(v.order), v.note ?? d.title]);
    case 'order.status': case 'quote.accepted': case 'quote.rejected':
      return mk('order_update', [name, partText(v.order), t === 'order.status' ? (v.status ?? d.title) : d.title]);
    case 'quote.sent': return mk('quote_ready', [name, partText(v.order), partText(v.amount)]);
    case 'invoice.issued': return mk('invoice_issued', [name, partText(v.invoice), partText(v.amount)]);
    case 'payment.received': return mk('payment_received', [name, partText(v.amount), partText(v.invoice)]);
    case 'payment.rejected': return mk('payment_rejected', [name, partText(v.invoice), v.note]);
    case 'shipment.stage': return mk('shipment_update', [name, partText(v.tracking ?? v.order), v.stage]);
    case 'ticket.reply': return mk('ticket_reply', [name, partText(v.ticket)]);
    case 'inspection.report': case 'supplier_payment.recorded': return mk('order_update', [name, partText(v.order), d.text]);
    default: return mk('account_update', [name, d.text]);
  }
}

export function waStaffTemplate(type: string, payload: unknown, ctx?: NotifyCtx): WaTemplate {
  const d = describeStaff(type, payload, process.env.STAFF_NOTIFY_LOCALE === 'en' ? 'en' : 'ar', ctx);
  return { key: 'staff_alert', ...waName('staff_alert'), params: [waText(d.title, 80), waText(str((payload as Payload | null)?.details) ?? d.text, 500)], button: `${process.env.STAFF_NOTIFY_LOCALE === 'en' ? 'en' : 'ar'}/${d.path}` };
}

// ------------------------------------------------------------------ Email (Resend)

export function portalUrl() {
  return (process.env.PORTAL_URL || 'http://localhost:3100').replace(/\/+$/, '');
}

/**
 * Notification email in the shared FXL layout: the sentence, then one button to the portal page.
 * The layout itself (header, footer) is Arabic; with locale "en" the text of the message is English, left to right.
 */
import { detailsHtml } from './email-details';
export function emailHtml(o: { details?: [string, string][]; greeting: string; title: string; parts: Parts; url: string; button: string; footer: string; locale?: string; preview?: { label: string; url: string } }) {
  const en = o.locale !== 'ar';
  const ltr = (html: string) => (en ? `<span dir="ltr" style="display:block;unicode-bidi:isolate">${html}</span>` : html);
  const body = o.parts.map((x) => (typeof x === 'string' ? esc(x).replace(/\n/g, '<br>') : `<span dir="ltr" style="unicode-bidi:isolate;color:#452874">${esc(x.c)}</span>`)).join('');
  return emailShell({
    label: en ? 'FXL notification' : 'إشعار من فليكس',
    title: o.title,
    intro: ltr(`${o.greeting ? `${esc(o.greeting)}<br>` : ''}${body}`),
    main: detailsHtml(o.details ?? [], !en) + (o.preview ? emailButton(o.preview.label, o.preview.url) + '<div style="height:12px"></div>' : '') + emailButton(o.button, o.url),
    note: ltr(esc(o.footer)),
  });
}
