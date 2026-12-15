// Customer notification texts the owner can edit (staff page: templates).
//
// The built-in texts are the functions in ./i18n.ts (events). An override is a row (event, language, title, body) whose
// title / body carry {placeholder} variables. describe() in ./templates.ts uses the override when there is one, so the
// bell, the email and the free-text part of WhatsApp all follow it; an empty title or body keeps the built-in wording.
// Pure functions, no database: used by the server, by the outbox sender and by the editor's live preview in the browser.
import { codeLabels, dict, type EventVars, type Part, type Parts } from './i18n';

export type TemplateOverride = { title: string; body: string };
/** Everything the owner changed that a notification text may need, loaded once per request (./overrides.ts). */
export type NotifyCtx = {
  /** key: tplKey(event, locale) */
  templates: Record<string, TemplateOverride>;
  /** Renamed shipment stages per language (only the renamed ones). */
  stageLabels: { ar: Record<string, string>; en: Record<string, string> };
  /** Custom shipment statuses by id (hidden ones too). */
  statusLabels: Record<number, { ar: string; en: string }>;
};

export const TITLE_MAX = 120;
export const BODY_MAX = 600;
const lang = (locale: string) => (locale === 'en' ? 'en' : 'ar');
export const tplKey = (event: string, locale: string) => `${event}|${lang(locale)}`;

// An event whose sentence means the opposite for one `result` code: that case is its own entry, keyed "event:code",
// so a text written for "we paid your supplier" is never sent when the payment failed.
const VARIANTS: Record<string, string[]> = { 'supplier_payment.recorded': ['failed'] };
const split = (key: string): [string, string | undefined] => { const i = key.indexOf(':'); return i < 0 ? [key, undefined] : [key.slice(0, i), key.slice(i + 1)]; };
/** The entry an event falls under, given its values. */
export const eventKey = (event: string, v: EventVars) => (v.result && VARIANTS[event]?.includes(v.result) ? `${event}:${v.result}` : event);

/** Customer notification entries that have a text ("_" = any other update). */
export const customerEvents = () => Object.keys(dict('ar').events).flatMap((e) => [e, ...(VARIANTS[e] ?? []).map((r) => `${e}:${r}`)]);

const text = (parts: Parts) => parts.map((x) => (typeof x === 'string' ? x : x.c)).join('').replace(/\s+/g, ' ').trim();

/** Runs a built-in sentence with stand-in values and records which variables it reads. */
function probe(key: string, locale: string, fill: (k: string) => Part | undefined) {
  const [event, variant] = split(key);
  const seen: string[] = [];
  const v = new Proxy({}, { get: (_, k) => {
    if (typeof k !== 'string') return undefined;
    if (k === 'result' && variant) return variant; // fixed for this entry, not a placeholder
    if (!seen.includes(k)) seen.push(k);
    return fill(k);
  } }) as EventVars;
  const s = dict(locale).events[event] ?? dict(locale).events._;
  let parts: Parts = [];
  try { parts = s.text(v); } catch { /* a sentence that needs a real value: keep what was seen */ }
  return { seen, parts, title: s.title };
}

/**
 * Variables an event's text may use: the ones its built-in Arabic and English sentences read, found by running them once
 * with every value present and once with none (so both sides of "a ?? b" and of "if a" are seen).
 */
export function placeholders(event: string): string[] {
  const out: string[] = [];
  for (const locale of ['ar', 'en'])
    for (const fill of [(k: string) => `{${k}}`, () => undefined])
      for (const k of probe(event, locale, fill).seen) if (!out.includes(k)) out.push(k);
  return out;
}

/** The built-in text written with its placeholders, e.g. "Your shipment {tracking} is now: {stage}." */
export function defaultTemplate(event: string, locale: string): TemplateOverride {
  const p = probe(event, locale, (k) => `{${k}}`);
  return { title: p.title, body: text(p.parts) };
}

/** Names inside {…} that the event does not offer (also catches spaces and typos such as "{ order }"). */
export function unknownPlaceholders(tpl: string, allowed: readonly string[]): string[] {
  const bad: string[] = [];
  for (const m of tpl.matchAll(/\{([^{}]*)\}/g)) if (!allowed.includes(m[1]) && !bad.includes(m[0])) bad.push(m[0]);
  return bad;
}

// `result` is a raw code whose meaning depends on the event; an override gets the word for it.
const RESULT_WORDS: Record<string, { ar: Record<string, string>; en: Record<string, string> }> = {
  'inspection.report': { ar: { pass: 'مطابقة', fail: 'غير مطابقة', partial: 'مطابقة جزئياً' }, en: { pass: 'passed', fail: 'failed', partial: 'partially passed' } },
  'warehouse.packed': { ar: { before_packing: 'قبل التغليف', after_packing: 'بعد التغليف' }, en: { before_packing: 'before packing', after_packing: 'after packing' } },
  'supplier_payment.recorded': { ar: { paid: 'تم التحويل', failed: 'تعذّر التحويل' }, en: { paid: 'paid', failed: 'failed' } },
  'purchase.stage': { ar: codeLabels.ar.purchase, en: codeLabels.en.purchase },
};

/** The value each placeholder stands for. Codes, numbers and amounts stay { c } parts so they are shown left to right. */
export function templateValues(event: string, v: EventVars, locale: string): Record<string, Part | undefined> {
  const l = lang(locale);
  const out: Record<string, Part | undefined> = {};
  for (const [k, x] of Object.entries(v)) {
    if (typeof x === 'string' || (x && typeof x === 'object' && 'c' in x)) out[k] = x as Part;
    else if (typeof x === 'number') out[k] = String(x);
  }
  if (v.result) out.result = RESULT_WORDS[event]?.[l][v.result] ?? v.result;
  if (v.claimStatus) out.claimStatus = codeLabels[l].claim[v.claimStatus] ?? v.claimStatus;
  return out;
}

/** Puts the values in. A missing value becomes nothing; a name that is not a known value is dropped. Values are never re-read as templates. */
export function fillTemplate(tpl: string, values: Record<string, Part | undefined>): Parts {
  const out: Parts = [];
  let last = 0;
  for (const m of tpl.matchAll(/\{([^{}]*)\}/g)) {
    out.push(tpl.slice(last, m.index));
    const val = Object.prototype.hasOwnProperty.call(values, m[1]) ? values[m[1]] : undefined;
    if (val !== undefined && val !== '') out.push(val);
    last = m.index + m[0].length;
  }
  out.push(tpl.slice(last));
  return out.filter((x) => x !== '');
}

/** Title and sentence of an event: the override where the owner wrote one, else the built-in text. */
export function renderEvent(key: string, v: EventVars, locale: string, o?: TemplateOverride): { title: string; parts: Parts } {
  const [event] = split(key);
  const s = dict(locale).events[event] ?? dict(locale).events._;
  const vals = o && (o.title || o.body) ? templateValues(event, v, locale) : null;
  return {
    title: (vals && o!.title && text(fillTemplate(o!.title, vals))) || s.title,
    parts: vals && o!.body ? fillTemplate(o!.body, vals) : s.text(v),
  };
}

/** Sample values for the editor's preview. */
export function sampleVars(key: string, locale: string): EventVars {
  const [event, variant] = split(key);
  const en = lang(locale) === 'en';
  const result: Record<string, string> = { 'inspection.report': 'pass', 'warehouse.packed': 'after_packing', 'supplier_payment.recorded': 'paid', 'purchase.stage': 'ready' };
  return {
    order: { c: 'FXL-SH-240118' }, invoice: { c: 'INV-240057' }, tracking: { c: 'FXL-T-48213' }, ticket: { c: 'TK-1042' }, amount: { c: '1,250.00 USD' },
    stage: en ? 'Goods shipped' : 'تم شحن البضائع', status: en ? 'Processing' : 'قيد المعالجة',
    note: en ? 'please upload the commercial invoice' : 'نحتاج صورة الفاتورة التجارية', subject: en ? 'Delivery time' : 'موعد التسليم',
    customer: en ? 'Ahmed' : 'أحمد', result: variant ?? result[event], receipt: { c: 'WR-2207' }, cartons: { c: '12' }, supplier: 'Guangzhou Trading Co.',
    claim: { c: 'CL-0118' }, claimStatus: 'approved', entry: { c: 'EX-0042' },
  };
}
