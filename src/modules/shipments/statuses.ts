// Shipment statuses the owner can edit (staff page: shipment-statuses).
//
// Two things, both optional layers on top of the fixed stages (SHIPMENT_STAGES):
// 1. Names: `shipment_stage_labels` holds an Arabic and an English name per stage. An empty name keeps the built-in one.
//    Everything that shows a stage name reads it through stageLabels() / shipDict(), loaded once per request.
// 2. Custom statuses: `shipment_statuses` rows, each under one parent stage, with its own names, order and active flag.
//    A custom status is only a finer label for a tracking event: shipment_events.status_id points to it, while the event's
//    `stage` stays one of the fixed codes. So filters, containers, invoices and every rule built on the codes are untouched.
//    Statuses are never deleted, only hidden: a hidden status is no longer offered in the add-event form, and old events
//    keep showing its name.
import 'server-only';
import { cache } from 'react';
import { asc } from 'drizzle-orm';
import { getDb, schema as s } from '@/db';
import { dict } from './i18n';
import { SHIPMENT_STAGES } from './stages';

export type CustomStatus = typeof s.shipmentStatuses.$inferSelect;
/** What the add-event form needs: the active statuses, named in the page's language. */
export type StatusOption = { id: number; stage: string; label: string };

/** The renamed stages as stored. A missing table or a failed read falls back to the built-in names. */
export const stageLabelRows = cache(async () => {
  try {
    const db = await getDb();
    return await db.select().from(s.shipmentStageLabels);
  } catch (e) {
    console.error('[shipments] stage names could not be read', e);
    return [];
  }
});

/** Every custom status, hidden ones included, in display order. */
export const customStatuses = cache(async (): Promise<CustomStatus[]> => {
  try {
    const db = await getDb();
    return await db.select().from(s.shipmentStatuses).orderBy(asc(s.shipmentStatuses.sort), asc(s.shipmentStatuses.id));
  } catch (e) {
    console.error('[shipments] custom statuses could not be read', e);
    return [];
  }
});

/** Stage names to show in the given language: the owner's name, else the built-in one. */
export const stageLabels = cache(async (locale: string): Promise<Record<string, string>> => {
  const rows = await stageLabelRows();
  const en = locale === 'en';
  const built = dict(locale).stages;
  const out: Record<string, string> = {};
  for (const k of SHIPMENT_STAGES) {
    const r = rows.find((x) => x.key === k);
    out[k] = (r && (en ? r.labelEn : r.labelAr).trim()) || built[k];
  }
  return out;
});

/** The shipments dictionary with the owner's stage names. Use it wherever a stage name is shown. */
export const shipDict = async (locale: string) => ({ ...dict(locale), stages: await stageLabels(locale) as ReturnType<typeof dict>['stages'] });

export const statusName = (st: Pick<CustomStatus, 'labelAr' | 'labelEn'>, locale: string) => (locale === 'en' ? st.labelEn || st.labelAr : st.labelAr || st.labelEn);

/** Names of all custom statuses by id (hidden ones too, for old events). */
export const statusNames = cache(async (locale: string): Promise<Record<number, string>> =>
  Object.fromEntries((await customStatuses()).map((st) => [st.id, statusName(st, locale)])));

/** Active custom statuses for the add-event form. */
export const statusOptions = async (locale: string): Promise<StatusOption[]> =>
  (await customStatuses()).filter((st) => st.active).map((st) => ({ id: st.id, stage: st.stage, label: statusName(st, locale) }));
