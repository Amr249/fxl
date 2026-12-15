import 'server-only';
import { cache } from 'react';
import { getDb, schema as s } from '@/db';
import { customStatuses, stageLabelRows } from '@/modules/shipments/statuses';
import { tplKey, type NotifyCtx } from './custom';

/** The owner's notification texts as stored. A missing table or a failed read falls back to the built-in texts. */
export const templateRows = cache(async () => {
  try {
    const db = await getDb();
    return await db.select().from(s.notificationTemplates);
  } catch (e) {
    console.error('[notify] notification texts could not be read', e);
    return [];
  }
});

/**
 * Everything describe() needs from the owner's settings: notification texts, renamed shipment stages, custom statuses.
 * One read per request in pages (React cache); the outbox sender calls it once per run and passes it down.
 */
export const loadNotifyCtx = cache(async (): Promise<NotifyCtx> => {
  const [tpl, stages, statuses] = await Promise.all([templateRows(), stageLabelRows(), customStatuses()]);
  const ctx: NotifyCtx = { templates: {}, stageLabels: { ar: {}, en: {} }, statusLabels: {} };
  for (const r of tpl) if (r.title.trim() || r.body.trim()) ctx.templates[tplKey(r.event, r.locale)] = { title: r.title.trim(), body: r.body.trim() };
  for (const r of stages) {
    if (r.labelAr.trim()) ctx.stageLabels.ar[r.key] = r.labelAr.trim();
    if (r.labelEn.trim()) ctx.stageLabels.en[r.key] = r.labelEn.trim();
  }
  for (const r of statuses) ctx.statusLabels[r.id] = { ar: r.labelAr || r.labelEn, en: r.labelEn || r.labelAr };
  return ctx;
});
