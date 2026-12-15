'use server';

import { revalidatePath } from 'next/cache';
import { eq } from 'drizzle-orm';
import { getDb, schema as s } from '@/db';
import { fill } from '@/lib/i18n';
import { requireStaff } from '@/modules/staff/session';
import { templatesDict } from './admin-i18n';
import { BODY_MAX, TITLE_MAX, customerEvents, defaultTemplate, placeholders, unknownPlaceholders } from './custom';
import { audit } from './index';

export type TemplateState = { ok?: string; error?: string } | null;

const clean = (v: FormDataEntryValue | null) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');

/**
 * Saves the owner's text of one customer notification, Arabic and English (intent = reset: back to the built-in text).
 * A title or body left empty, or equal to the built-in one, is not stored, so the built-in wording keeps applying.
 */
export async function saveTemplateAction(_: TemplateState, fd: FormData): Promise<TemplateState> {
  const locale = fd.get('locale') === 'en' ? 'en' : 'ar';
  const me = await requireStaff(locale, ['admin']);
  const t = templatesDict(locale);
  const event = String(fd.get('event') ?? '');
  if (!customerEvents().includes(event)) return { error: t.errEvent };
  const reset = fd.get('intent') === 'reset';
  const allowed = placeholders(event);
  const rows: { event: string; locale: 'ar' | 'en'; title: string; body: string }[] = [];
  if (!reset) {
    const bad: string[] = [];
    for (const l of ['ar', 'en'] as const) {
      const def = defaultTemplate(event, l);
      const title = clean(fd.get(`title_${l}`));
      const body = clean(fd.get(`body_${l}`));
      if (title.length > TITLE_MAX || body.length > BODY_MAX) return { error: fill(t.errLong, { title: TITLE_MAX, body: BODY_MAX }) };
      for (const x of [...unknownPlaceholders(title, allowed), ...unknownPlaceholders(body, allowed)]) if (!bad.includes(x)) bad.push(x);
      const row = { event, locale: l, title: title === def.title ? '' : title, body: body === def.body ? '' : body };
      if (row.title || row.body) rows.push(row);
    }
    if (bad.length) return { error: fill(t.errUnknown, { list: bad.join(' ') }) };
  }
  try {
    const db = await getDb();
    await db.transaction(async (tx) => {
      const before = await tx.select().from(s.notificationTemplates).where(eq(s.notificationTemplates.event, event));
      await tx.delete(s.notificationTemplates).where(eq(s.notificationTemplates.event, event));
      if (rows.length) await tx.insert(s.notificationTemplates).values(rows);
      await audit(tx, { actorType: 'staff', actorId: me.id, action: reset ? 'notify.template_reset' : 'notify.template_save', entity: 'notification_template', entityId: event,
        diff: { from: before.map((r) => ({ locale: r.locale, title: r.title, body: r.body })), to: rows.map((r) => ({ locale: r.locale, title: r.title, body: r.body })) } });
    });
  } catch (e) {
    console.error('[notify] template save failed', e);
    return { error: t.errGeneric };
  }
  revalidatePath('/', 'layout');
  return { ok: reset ? t.resetDone : t.saved };
}
