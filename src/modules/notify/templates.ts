// Turns an event (type + payload) into: an icon, a title, a sentence (in-app, email, WhatsApp), and the portal page it is about.
// Pure functions, no database: safe to import from server components and from the outbox sender.
import { getDict } from '@/lib/i18n';
import type { IconName } from '@/ui/icons';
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
  return `${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${str(currency) ?? 'SAR'}`;
}

function vars(p: Payload, locale: string): EventVars {
  const t = getDict(locale);
  const stage = str(p.stage);
  const status = str(p.status) ?? str(p.toStatus);
  const amount = fmtAmount(p.total ?? p.amount, p.currency);
  return {
    order: code(p.orderNo), invoice: code(p.invoiceNo), tracking: code(p.trackingNo), ticket: code(p.ticketNo),
    amount: amount ? { c: amount } : undefined,
    stage: stage ? ((t.shipments.stage as Record<string, string>)[stage] ?? stage) : undefined,
    status: status ? ((t.orders.status as Record<string, string>)[status] ?? status) : undefined,
    note: str(p.note)?.slice(0, 300), subject: str(p.subject)?.slice(0, 120), customer: str(p.customerName), result: str(p.result),
    receipt: code(p.receiptNo), cartons: code(p.cartons), supplier: str(p.supplier)?.slice(0, 120),
    claim: code(p.claimNo), claimStatus: str(p.claimStatus),
  };
}

const ICONS: Record<string, IconName> = {
  'order.submitted': 'package', 'order.needs_action': 'warning', 'order.status': 'package',
  'quote.sent': 'calculator', 'quote.accepted': 'check', 'quote.rejected': 'close',
  'invoice.issued': 'invoice', 'payment.received': 'cash', 'payment.rejected': 'warning',
  'shipment.stage': 'ship', 'ticket.reply': 'chat', 'ticket.message': 'chat', 'ticket.new': 'chat', 'payment.receipt': 'cash',
  'inspection.report': 'inspection', 'supplier_payment.recorded': 'cash',
  'warehouse.received': 'warehouse',
  'claim.status': 'warning', 'claim.new': 'warning',
};

/** Path inside the customer portal (no locale prefix). Falls back to the section list when the id is missing. */
export function customerPath(type: string, p: Payload): string {
  const t = canonicalType(type);
  const id = (k: string) => str(p[k]);
  if (t.startsWith('claim.')) return id('claimId') ? `claims/${id('claimId')}` : 'claims';
  if (t.startsWith('ticket.')) return id('ticketId') ? `support/${id('ticketId')}` : 'support';
  if (t.startsWith('invoice.') || t.startsWith('payment.')) return id('invoiceId') ? `invoices/${id('invoiceId')}` : 'invoices';
  if (t.startsWith('shipment.')) return id('shipmentId') ? `shipments/${id('shipmentId')}` : id('orderId') ? `orders/${id('orderId')}` : 'shipments';
  if (t.startsWith('order.') || t.startsWith('quote.') || t.startsWith('inspection.') || t.startsWith('supplier_payment.')) return id('orderId') ? `orders/${id('orderId')}` : 'orders';
  if (t.startsWith('warehouse.')) return 'warehouse';
  return 'notifications';
}

/** Path inside the staff console (no locale prefix). */
export function staffPath(type: string, p: Payload): string {
  const id = (k: string) => str(p[k]);
  if (type.startsWith('claim.')) return id('claimId') ? `staff/claims/${id('claimId')}` : 'staff/claims';
  if (type.startsWith('ticket.')) return id('ticketId') ? `staff/tickets/${id('ticketId')}` : 'staff/tickets';
  if (type.startsWith('payment.') || type.startsWith('invoice.')) return id('invoiceId') ? `staff/invoices/${id('invoiceId')}` : 'staff/payments';
  if (id('orderId')) return `staff/orders/${id('orderId')}`;
  if (id('customerId')) return `staff/customers/${id('customerId')}`;
  return 'staff';
}

export type Described = { type: string; icon: IconName; title: string; parts: Parts; text: string; path: string };

export const plain = (parts: Parts) => parts.map((x) => (typeof x === 'string' ? x : x.c)).join('').replace(/\s+/g, ' ').trim();

/** Customer-facing sentence for the bell, the email and WhatsApp. */
export function describe(type: string, payload: unknown, locale: string): Described {
  const t = canonicalType(type);
  const p = (payload && typeof payload === 'object' ? payload : {}) as Payload;
  const d = dict(locale);
  const s = d.events[t] ?? d.events._;
  const parts = s.text(vars(p, locale));
  return { type: t, icon: ICONS[t] ?? 'bell', title: s.title, parts, text: plain(parts), path: customerPath(t, p) };
}

/** Staff alert sentence. */
export function describeStaff(type: string, payload: unknown, locale: string): Described {
  const p = (payload && typeof payload === 'object' ? payload : {}) as Payload;
  const d = dict(locale);
  const key = type === 'ticket.message' && p.kind === 'new' ? 'ticket.new' : type;
  const s = d.staff[key] ?? d.events[canonicalType(type)] ?? d.staff._;
  const parts = s.text(vars(p, locale));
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

export function waTemplate(type: string, payload: unknown, locale: string, customerName: string | undefined): WaTemplate {
  const t = canonicalType(type);
  const p = (payload && typeof payload === 'object' ? payload : {}) as Payload;
  const v = vars(p, locale);
  const name = waText(customerName?.split(/\s+/)[0], 60);
  const d = describe(t, p, locale);
  const button = `${locale === 'en' ? 'en' : 'ar'}/${d.path}`;
  const mk = (key: WaKey, params: (string | undefined)[]): WaTemplate => ({ key, ...waName(key), params: params.map((x) => waText(x)), button });
  switch (t) {
    case 'order.submitted': return mk('order_received', [name, partText(v.order)]);
    case 'order.needs_action': return mk('order_action', [name, partText(v.order), v.note ?? dict(locale).events['order.needs_action'].title]);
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

export function waStaffTemplate(type: string, payload: unknown): WaTemplate {
  const d = describeStaff(type, payload, process.env.STAFF_NOTIFY_LOCALE === 'en' ? 'en' : 'ar');
  return { key: 'staff_alert', ...waName('staff_alert'), params: [waText(d.title, 80), waText(d.text, 500)], button: `${process.env.STAFF_NOTIFY_LOCALE === 'en' ? 'en' : 'ar'}/${d.path}` };
}

// ------------------------------------------------------------------ Email (Resend)
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function portalUrl() {
  return (process.env.PORTAL_URL || 'http://localhost:3100').replace(/\/+$/, '');
}

/** Simple branded HTML: purple header with the logo, the sentence, one button to the portal page. Inline styles only. */
export function emailHtml(o: { locale: string; greeting: string; title: string; parts: Parts; url: string; button: string; footer: string; brand: string }) {
  const rtl = o.locale !== 'en';
  const logo = process.env.EMAIL_LOGO_URL || `${portalUrl()}/brand/fxl-logo-white.svg`;
  const body = o.parts.map((x) => (typeof x === 'string' ? esc(x) : `<span dir="ltr" style="unicode-bidi:isolate;color:#452874">${esc(x.c)}</span>`)).join('');
  const font = rtl ? "Tahoma,'Segoe UI',Arial,sans-serif" : "'Segoe UI',Arial,sans-serif";
  return `<!doctype html><html lang="${rtl ? 'ar' : 'en'}" dir="${rtl ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(o.title)}</title></head>
<body style="margin:0;padding:0;background:#F5F3F8">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#F5F3F8"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#ffffff;border-radius:2px;font-family:${font};text-align:${rtl ? 'right' : 'left'}" dir="${rtl ? 'rtl' : 'ltr'}">
<tr><td style="background:#452874;padding:22px 28px;border-radius:2px 2px 0 0"><img src="${esc(logo)}" alt="${esc(o.brand)}" height="32" style="display:block;height:32px;border:0;color:#ffffff;font-size:18px"></td></tr>
<tr><td style="padding:28px 28px 8px"><p style="margin:0 0 6px;font-size:12px;color:#F14624">&#9632; ${esc(o.brand)}</p><h1 style="margin:0 0 16px;font-size:22px;font-weight:normal;color:#1B1530">${esc(o.title)}</h1>
<p style="margin:0 0 8px;font-size:15px;color:#4A4458">${esc(o.greeting)}</p><p style="margin:0 0 24px;font-size:15px;line-height:1.7;color:#4A4458">${body}</p>
<table role="presentation" cellspacing="0" cellpadding="0"><tr><td style="background:#F14624;border-radius:2px"><a href="${esc(o.url)}" style="display:inline-block;padding:13px 24px;font-size:15px;color:#ffffff;text-decoration:none">${esc(o.button)} ${rtl ? '&larr;' : '&rarr;'}</a></td></tr></table></td></tr>
<tr><td style="padding:24px 28px 28px"><p style="margin:0;border-top:1px solid #E5E1EC;padding-top:16px;font-size:12px;line-height:1.6;color:#6E687C">${esc(o.footer)}</p></td></tr>
</table></td></tr></table></body></html>`;
}
