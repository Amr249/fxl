import 'server-only';
import { emailDetails } from './email-details';
import { previewLink } from '@/modules/billing/preview';
import { fill } from '@/lib/i18n';
import type { NotifyCtx } from './custom';
import { dict } from './i18n';
import { loadNotifyCtx } from './overrides';
import { notifyRepo, type OutboxRow } from './repo';
import { describe, describeStaff, emailHtml, portalUrl, waStaffTemplate, waTemplate, type WaTemplate } from './templates';

// Outbox sender. notify() / notifyStaff() write outbox rows inside the business transaction; this job delivers them.
// Production: a Cloudflare Cron Trigger calls GET /api/cron/outbox every minute (Authorization: Bearer CRON_SECRET).
// Development: kickOutbox() flushes right away, and without provider keys every message is printed to the terminal.
//
// Env: WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_TPL_<KEY> (template names, see templates.ts),
//      WHATSAPP_LANG_AR (default "ar"), WHATSAPP_LANG_EN (default "en"),
//      RESEND_API_KEY, EMAIL_FROM, EMAIL_LOGO_URL (PNG recommended), PORTAL_URL,
//      STAFF_NOTIFY_EMAIL (comma separated), STAFF_NOTIFY_WHATSAPP (comma separated, optional), STAFF_NOTIFY_LOCALE (ar | en).

type Locale = 'ar' | 'en';
type Outcome = 'sent' | 'skipped' | 'failed';

const isDev = () => process.env.NODE_ENV !== 'production';
const list = (v: string | undefined) => (v ?? '').split(',').map((x) => x.trim()).filter(Boolean);
const asLocale = (v: unknown): Locale => (v === 'ar' ? 'ar' : v === 'en' || v === 'zh' ? 'en' : 'ar');

async function sendWhatsApp(to: string, tpl: WaTemplate, locale: Locale): Promise<boolean> {
  const e = process.env;
  if (!e.WHATSAPP_TOKEN || !e.WHATSAPP_PHONE_NUMBER_ID) {
    if (!isDev()) { console.error('[outbox] WhatsApp is not configured (WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID)'); return false; }
    console.log(`[outbox:dev] whatsapp → ${to} · template ${tpl.name} (${locale}) · ${tpl.params.map((p, i) => `{{${i + 1}}}=${p}`).join(' · ')} · button ${portalUrl()}/${tpl.button ?? ''}`);
    return true;
  }
  const components: unknown[] = [{ type: 'body', parameters: tpl.params.map((text) => ({ type: 'text', text })) }];
  if (tpl.button) components.push({ type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: tpl.button }] });
  const res = await fetch(`https://graph.facebook.com/v21.0/${e.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${e.WHATSAPP_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messaging_product: 'whatsapp', to: to.replace(/[^\d]/g, ''), type: 'template',
      template: { name: tpl.name, language: { code: locale !== 'ar' ? (e.WHATSAPP_LANG_EN || 'en') : (e.WHATSAPP_LANG_AR || 'ar') }, components },
    }),
  }).catch((err) => { console.error('[outbox] whatsapp request failed', err); return null; });
  if (res && !res.ok) console.error('[outbox] whatsapp send failed', res.status, await res.text().catch(() => ''));
  return !!res?.ok;
}

async function sendEmail(to: string[], subject: string, html: string, text: string): Promise<boolean> {
  const e = process.env;
  if (!e.RESEND_API_KEY) {
    if (!isDev()) { console.error('[outbox] email is not configured (RESEND_API_KEY)'); return false; }
    console.log(`[outbox:dev] email → ${to.join(', ')} · ${subject} · ${text}`);
    return true;
  }
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${e.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: e.EMAIL_FROM ?? 'FXL <no-reply@fxl.example>', to, subject, html, text }),
  }).catch((err) => { console.error('[outbox] email request failed', err); return null; });
  if (res && !res.ok) console.error('[outbox] email send failed', res.status, await res.text().catch(() => ''));
  return !!res?.ok;
}

async function deliverCustomer(row: OutboxRow, p: Record<string, unknown>, ctx: NotifyCtx): Promise<Outcome> {
  const customerId = typeof p.customerId === 'string' ? p.customerId : null;
  if (!customerId) { console.warn(`[outbox] #${row.id} ${row.event}: no customerId in payload, skipped`); return 'skipped'; }
  const c = await notifyRepo.recipient(customerId);
  if (!c || c.status !== 'active') return 'skipped';
  // Email and WhatsApp follow the customer's language (the email layout around the text is Arabic, see lib/email-layout.ts).
  const locale = asLocale(p.locale ?? c.locale);
  const d = describe(row.event, p, locale, ctx);
  const t = dict(locale);

  if (row.channel === 'whatsapp') {
    if (!c.phone) return 'skipped';
    return (await sendWhatsApp(c.phone, waTemplate(row.event, p, locale, c.fullName, ctx), locale)) ? 'sent' : 'failed';
  }
  if (row.channel === 'email') {
    if (!c.email) return 'skipped';
    const first = c.fullName.split(/\s+/)[0];
    const greeting = first ? fill(t.hello, { name: first }) : t.helloNoName;
    const url = `${portalUrl()}/${locale}/${d.path}`;
    const preview = row.event === 'invoice.issued' && typeof p.invoiceId === 'string'
      ? { label: locale === 'ar' ? 'معاينة الفاتورة PDF' : 'Preview invoice PDF', url: previewLink(url, p.invoiceId, customerId, c.email) }
      : undefined;
    const details = emailDetails(row.event, p, locale);
    const html = emailHtml({ details, greeting, title: d.title, parts: d.parts, url, button: t.openPortal, footer: t.footer, locale, preview });
    const plain = [greeting, d.text, ...details.map(([k,v]) => k + ' — ' + v), ...(preview ? [preview.label, preview.url] : []), t.openPortal, url].join('\n');
    return (await sendEmail([c.email], `${d.title} | FXL`, html, plain)) ? 'sent' : 'failed';
  }
  return 'skipped';
}

async function deliverStaff(row: OutboxRow, p: Record<string, unknown>, ctx: NotifyCtx): Promise<Outcome> {
  const locale = 'ar' as const; // emails are Arabic only
  const t = dict(locale);
  const d = describeStaff(row.event, p, locale, ctx);
  // payload.staffId: the alert is for that one staff user (their email, else their WhatsApp number), not for the shared list
  const personal = typeof p.staffId === 'string' && /^[0-9a-f-]{36}$/i.test(p.staffId);
  const u = personal ? await notifyRepo.staffRecipient(p.staffId as string) : null;
  if (personal && (!u || u.status !== 'active')) return 'skipped';
  const emails = personal ? (u!.email ? [u!.email] : []) : list(process.env.STAFF_NOTIFY_EMAIL);
  const phones = personal ? (!u!.email && u!.phone ? [u!.phone] : []) : list(process.env.STAFF_NOTIFY_WHATSAPP);
  if (!emails.length && !phones.length) {
    if (isDev()) console.log(`[outbox:dev] staff alert · ${d.title} · ${d.text} · ${portalUrl()}/${locale}/${d.path}`);
    else console.warn(`[outbox] #${row.id} ${row.event}: ${personal ? 'the staff user has no email or phone' : 'STAFF_NOTIFY_EMAIL is not set'}, staff alert skipped`);
    return 'skipped';
  }
  let ok = true;
  if (emails.length) {
    const url = `${portalUrl()}/${locale}/${d.path}`;
    const html = emailHtml({ greeting: '', title: d.title, parts: d.parts, url, button: t.openPortal, footer: t.staffFooter });
    ok = (await sendEmail(emails, `[FXL] ${d.title}`, html, `${d.text}\n${url}`)) && ok;
  }
  // WhatsApp to staff is best effort: it never makes the row fail on its own.
  if (phones.length) {
    const tpl = waStaffTemplate(row.event, p, ctx);
    for (const ph of phones) await sendWhatsApp(ph, tpl, locale);
  }
  return ok ? 'sent' : 'failed';
}

/**
 * Sends up to `limit` pending outbox rows (oldest first). Safe to run from several places at once.
 * Success → sent. Failure → attempts + 1 and back to pending; failed for good after 5 attempts.
 */
export async function flushOutbox(limit = 50) {
  const rows = await notifyRepo.claim(Math.max(1, Math.min(limit, 500)));
  // the owner's texts, stage names and custom statuses: read once for the whole run
  const ctx: NotifyCtx = rows.length ? await loadNotifyCtx() : { templates: {}, stageLabels: { ar: {}, en: {} }, statusLabels: {} };
  const result = { claimed: rows.length, sent: 0, skipped: 0, failed: 0 };
  for (const row of rows) {
    let outcome: Outcome;
    try {
      const p = (row.payload && typeof row.payload === 'object' ? row.payload : {}) as Record<string, unknown>;
      outcome = row.channel === 'staff' ? await deliverStaff(row, p, ctx) : await deliverCustomer(row, p, ctx);
    } catch (e) {
      console.error(`[outbox] #${row.id} ${row.event} (${row.channel}) crashed`, e);
      outcome = 'failed';
    }
    if (outcome === 'failed') await notifyRepo.markFailed(row.id, row.attempts);
    else await notifyRepo.markSent(row.id); // skipped rows are closed as sent: nothing left to deliver
    result[outcome === 'sent' ? 'sent' : outcome === 'skipped' ? 'skipped' : 'failed']++;
  }
  return result;
}

const g = globalThis as unknown as { __fxlOutboxKick?: ReturnType<typeof setTimeout> };

/**
 * Development helper: flush the outbox shortly after a change so the messages appear in the terminal at once.
 * Call it after the transaction has committed. Does nothing in production (the cron job sends there).
 */
export function kickOutbox() {
  if (!isDev()) return;
  if (g.__fxlOutboxKick) clearTimeout(g.__fxlOutboxKick);
  g.__fxlOutboxKick = setTimeout(() => {
    g.__fxlOutboxKick = undefined;
    flushOutbox(50).catch((e) => console.error('[outbox] dev flush failed', e));
  }, 150);
}
