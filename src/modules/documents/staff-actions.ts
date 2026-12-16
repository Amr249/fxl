'use server';

import { openShipmentIfReady } from '@/modules/shipments/auto';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { getDb, schema as s } from '@/db';
import { MONEY_FILE_KINDS, seesMoney } from '@/modules/files/access';
import { audit } from '@/modules/notify';
import { requireStaff } from '@/modules/staff/session';
import { dict } from './i18n';
import { STAFF_DOC_KINDS } from './repo';
import { asLocale } from '@/lib/i18n';

export type StaffDocState = { error?: string; ok?: string } | null;

const isId = (v: string) => /^[0-9a-f-]{36}$/i.test(v);

/**
 * Staff attach shipment documents to an order (packing list, commercial invoice, bill of lading, certificate, customs document).
 * The files are already uploaded by FileUpload for this order; this saves their type and whether the customer sees them.
 * Operations cannot file a commercial or purchase invoice here: they carry prices.
 */
export async function attachOrderDocumentsAction(_: StaffDocState, fd: FormData): Promise<StaffDocState> {
  const locale = asLocale(fd.get('locale'));
  const me = await requireStaff(locale, ['ops', 'support', 'finance']);
  const t = dict(locale);
  const orderId = String(fd.get('orderId') ?? '');
  const kind = String(fd.get('kind') ?? '');
  const ids = fd.getAll('files').map(String).filter(isId).slice(0, 30);
  if (!isId(orderId) || !ids.length) return { error: t.errors.files };
  if (!(STAFF_DOC_KINDS as readonly string[]).includes(kind) || (MONEY_FILE_KINDS.includes(kind) && !seesMoney(me.role))) return { error: t.errors.generic };
  const db = await getDb();
  const rows = await db.update(s.files).set({ kind, visibleToCustomer: fd.get('internal') === '1' ? 0 : 1 })
    .where(and(inArray(s.files.id, ids), eq(s.files.orderId, orderId), eq(s.files.uploadedBy, 'staff'), eq(s.files.uploaderId, me.id), isNull(s.files.deletedAt)))
    .returning({ id: s.files.id });
  if (!rows.length) return { error: t.errors.files };
  await audit(db, { actorType: 'staff', actorId: me.id, action: 'order.documents', entity: 'order', entityId: orderId, diff: { kind, files: rows.length } });
  await openShipmentIfReady(orderId); // the last missing document of a paid order
  revalidatePath(`/${locale}/staff/orders/${orderId}`);
  return { ok: t.saved };
}
