'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { fill } from '@/lib/i18n';
import { requireStaff } from '@/modules/staff/session';
import { dict } from './i18n';
import { addShipmentEvent, createShipment } from './service';
import { SHIPMENT_MODES, SHIPMENT_STAGES } from './stages';

export type ShipmentFormState = { ok?: string; error?: string; id?: number } | null;

const loc = (fd: FormData) => (fd.get('locale') === 'en' ? 'en' : 'ar');
const str = (max: number) => z.string().trim().max(max).optional().transform((v) => v || null);
const num = z.string().trim().optional().transform((v, ctx) => {
  if (!v) return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > 10_000_000) { ctx.addIssue({ code: 'custom', message: 'number' }); return z.NEVER; }
  return n;
});
/** Inputs are Riyadh time (UTC+3); dates without a time are taken at noon. */
const riyadh = (v: string) => new Date(v.length === 10 ? `${v}T12:00:00+03:00` : `${v.slice(0, 16)}:00+03:00`);
const fields = (fd: FormData) => Object.fromEntries([...fd.entries()].filter(([k, v]) => typeof v === 'string' && !k.startsWith('$')));

function refresh(locale: string, orderId: string, shipmentId?: number) {
  for (const p of [`/${locale}/staff/shipments`, `/${locale}/staff/orders/${orderId}`, `/${locale}/staff/orders`, `/${locale}/orders/${orderId}`, `/${locale}/shipments`, `/${locale}/dashboard`])
    revalidatePath(p);
  if (shipmentId) { revalidatePath(`/${locale}/staff/shipments/${shipmentId}`); revalidatePath(`/${locale}/shipments/${shipmentId}`); }
}

const createSchema = z.object({
  orderId: z.string().uuid(),
  mode: z.enum(SHIPMENT_MODES, { message: 'mode' }),
  carrier: str(120), containerNo: str(40), blNo: str(60),
  eta: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { message: 'eta' }).optional().or(z.literal('').transform(() => undefined)),
  cbm: num, weightKg: num,
  trackingUrl: z.string().trim().url({ message: 'url' }).max(500).refine((u) => /^https?:\/\//i.test(u), { message: 'url' }).optional().or(z.literal('').transform(() => undefined)),
  stage: z.enum(SHIPMENT_STAGES, { message: 'stage' }),
  location: str(160),
});

export async function createShipmentAction(_: ShipmentFormState, fd: FormData): Promise<ShipmentFormState> {
  const locale = loc(fd);
  const st = await requireStaff(locale, ['ops']);
  const t = dict(locale);
  const p = createSchema.safeParse(fields(fd));
  if (!p.success) return { error: (t.errors as Record<string, string>)[p.error.issues[0].message] ?? t.errors.generic };
  const v = p.data;
  const r = await createShipment(st.id, v.orderId, {
    mode: v.mode, carrier: v.carrier, containerNo: v.containerNo?.toUpperCase() ?? null, blNo: v.blNo, eta: v.eta ? riyadh(v.eta) : null,
    cbm: v.cbm, weightKg: v.weightKg, trackingUrl: v.trackingUrl ?? null, stage: v.stage, location: v.location,
  });
  if (!r.ok) return { error: (t.errors as Record<string, string>)[r.code] ?? t.errors.generic };
  refresh(locale, v.orderId, r.value.id);
  return { ok: fill(t.staff.created, { no: r.value.trackingNo }), id: r.value.id };
}

const eventSchema = z.object({
  shipmentId: z.coerce.number().int().positive(),
  stage: z.enum(SHIPMENT_STAGES, { message: 'stage' }),
  location: str(160), note: str(1000),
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
  const r = await addShipmentEvent(st.id, p.data.shipmentId, { stage: p.data.stage, location: p.data.location, note: p.data.note, occurredAt: at });
  if (!r.ok) return { error: (t.errors as Record<string, string>)[r.code] ?? t.errors.generic };
  refresh(locale, r.value.orderId, p.data.shipmentId);
  return { ok: t.staff.eventSaved };
}
