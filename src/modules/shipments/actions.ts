'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { fill } from '@/lib/i18n';
import { requireStaff } from '@/modules/staff/session';
import { dict } from './i18n';
import { riyadh, shipmentFields, toNewShipment } from './input';
import { addShipmentEvent, createShipment } from './service';
import { customStatuses } from './statuses';
import { SHIPMENT_STAGES } from './stages';

export type ShipmentFormState = { ok?: string; error?: string; id?: number } | null;

const loc = (fd: FormData) => (fd.get('locale') === 'en' ? 'en' : 'ar');
const str = (max: number) => z.string().trim().max(max).optional().transform((v) => v || null);
const fields = (fd: FormData) => Object.fromEntries([...fd.entries()].filter(([k, v]) => typeof v === 'string' && !k.startsWith('$')));

function refresh(locale: string, orderId: string, shipmentId?: number) {
  for (const p of [`/${locale}/staff/shipments`, `/${locale}/staff/orders/${orderId}`, `/${locale}/staff/orders`, `/${locale}/orders/${orderId}`, `/${locale}/shipments`, `/${locale}/dashboard`])
    revalidatePath(p);
  if (shipmentId) { revalidatePath(`/${locale}/staff/shipments/${shipmentId}`); revalidatePath(`/${locale}/shipments/${shipmentId}`); }
}

const createSchema = z.object({ orderId: z.string().uuid(), ...shipmentFields });

export async function createShipmentAction(_: ShipmentFormState, fd: FormData): Promise<ShipmentFormState> {
  const locale = loc(fd);
  const st = await requireStaff(locale, ['ops']);
  const t = dict(locale);
  const p = createSchema.safeParse(fields(fd));
  if (!p.success) return { error: (t.errors as Record<string, string>)[p.error.issues[0].message] ?? t.errors.generic };
  const v = p.data;
  const r = await createShipment(st.id, v.orderId, toNewShipment(v));
  if (!r.ok) return { error: (t.errors as Record<string, string>)[r.code] ?? t.errors.generic };
  refresh(locale, v.orderId, r.value.id);
  return { ok: fill(t.staff.created, { no: r.value.trackingNo }), id: r.value.id };
}

const eventSchema = z.object({
  shipmentId: z.coerce.number().int().positive(),
  stage: z.enum(SHIPMENT_STAGES, { message: 'stage' }),
  location: str(160), note: str(1000),
  statusId: z.string().regex(/^\d{1,9}$/, { message: 'status' }).optional().or(z.literal('').transform(() => undefined)),
  occurredAt: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/, { message: 'time' }),
});

export async function addEventAction(_: ShipmentFormState, fd: FormData): Promise<ShipmentFormState> {
  const locale = loc(fd);
  const st = await requireStaff(locale, ['ops']);
  const t = dict(locale);
  const p = eventSchema.safeParse(fields(fd));
  if (!p.success) return { error: (t.errors as Record<string, string>)[p.error.issues[0].message] ?? t.errors.generic };
  const at = riyadh(p.data.occurredAt);
  if (Number.isNaN(at.getTime()) || at.getTime() > Date.now() + 5 * 60_000) return { error: t.errors.time };
  // a custom status must be shown (not hidden) and sit under the chosen stage
  const statusId = p.data.statusId ? Number(p.data.statusId) : null;
  if (statusId && !(await customStatuses()).some((x) => x.id === statusId && x.active && x.stage === p.data.stage)) return { error: t.errors.status };
  const r = await addShipmentEvent(st.id, p.data.shipmentId, { stage: p.data.stage, statusId, location: p.data.location, note: p.data.note, occurredAt: at });
  if (!r.ok) return { error: (t.errors as Record<string, string>)[r.code] ?? t.errors.generic };
  refresh(locale, r.value.orderId, p.data.shipmentId);
  return { ok: t.staff.eventSaved };
}
