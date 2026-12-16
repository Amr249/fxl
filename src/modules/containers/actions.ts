'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { fill, asLocale } from '@/lib/i18n';
import { ksaDay, ksaNoon } from '@/modules/crm/dates';
import { SHIPMENT_STAGES } from '@/modules/shipments/stages';
import { requireStaff } from '@/modules/staff/session';
import type { ActionResult } from '@/ui/toast';
import { bulkIds, eachRow } from '@/modules/staff/bulk';
import { containersDict } from './i18n';
import { cleanNumber, CONTAINER_TYPES } from './rules';
import { deleteContainer, linkShipment, saveContainer, unlinkShipment, updateContainerStatus } from './service';

export type ContainerState = { ok?: string; error?: string } | null;

const loc = (fd: FormData) => asLocale(fd.get('locale'));
const fields = (fd: FormData) => Object.fromEntries([...fd.entries()].filter(([k, v]) => typeof v === 'string' && !k.startsWith('$')));
const str = (max: number) => z.string().trim().max(max).optional().transform((v) => v || null);
/** A real calendar day ("YYYY-MM-DD", not 31 February), or empty. */
const day = z.string().trim().optional().transform((v, ctx) => {
  if (!v) return null;
  const noon = ksaNoon(v);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(noon.getTime()) || ksaDay(noon) !== v) { ctx.addIssue({ code: 'custom', message: 'date' }); return z.NEVER; }
  return v;
});
const portId = z.string().trim().optional().transform((v, ctx) => {
  if (!v) return null;
  if (!/^\d{1,9}$/.test(v)) { ctx.addIssue({ code: 'custom', message: 'invalid' }); return z.NEVER; }
  return Number(v);
});

/** The containers list and page, the sidebar badge and dashboard card, and the tasks the preparation task shows in. */
function refresh(locale: string, id?: string) {
  revalidatePath(`/${locale}/staff/containers`);
  if (id) { revalidatePath(`/${locale}/staff/containers/${id}`); revalidatePath(`/${locale}/staff/containers/${id}/print`); }
  revalidatePath(`/${locale}/staff/tasks`);
  revalidatePath(`/${locale}/staff`);
  revalidatePath(`/${locale}/staff`, 'layout');
}
/** A shipment changed: the staff and customer shipment pages and the order pages that show it. */
function refreshShipments(locale: string) {
  revalidatePath(`/${locale}/staff/shipments`, 'layout');
  revalidatePath(`/${locale}/staff/orders`, 'layout');
  revalidatePath(`/${locale}/shipments`, 'layout');
  revalidatePath(`/${locale}/orders`, 'layout');
  revalidatePath(`/${locale}/dashboard`);
}

const saveSchema = z.object({
  id: z.string().uuid().optional().or(z.literal('')).transform((v) => v || null),
  number: z.string().transform(cleanNumber).pipe(z.string().regex(/^[A-Z0-9]{4,20}$/, { message: 'number' })),
  carrier: str(120), voyage: str(60), note: str(2000),
  type: z.enum(CONTAINER_TYPES, { message: 'invalid' }),
  loadingPortId: portId, arrivalPortId: portId,
  departureOn: day, etaOn: day, prepDeadlineOn: day,
});

/** Creates a container or saves its card. Operations and management only. */
export async function containerSaveAction(_: ContainerState, fd: FormData): Promise<ContainerState> {
  const locale = loc(fd);
  const me = await requireStaff(locale, ['ops']);
  const d = containersDict(locale);
  const p = saveSchema.safeParse(fields(fd));
  if (!p.success) return { error: d.errors[p.error.issues[0].message] ?? d.errors.invalid };
  const { id, ...v } = p.data;
  const r = await saveContainer(me.id, id, v);
  if (!r.ok) return { error: d.errors[r.code] ?? d.errors.generic };
  refresh(locale, r.value.id);
  if (id) refreshShipments(locale); // a changed number changes the customers' tracking numbers
  redirect(`/${locale}/staff/containers/${r.value.id}`);
}

const linkSchema = z.object({ containerId: z.string().uuid(), shipmentId: z.coerce.number().int().positive() });

export async function containerLinkAction(fd: FormData): Promise<ActionResult> {
  const locale = loc(fd);
  const me = await requireStaff(locale, ['ops']);
  const d = containersDict(locale);
  const p = linkSchema.safeParse(fields(fd));
  if (!p.success) return { error: d.errors.invalid };
  const r = await linkShipment(me.id, p.data.containerId, p.data.shipmentId);
  if (!r.ok) return { error: d.errors[r.code] ?? d.errors.generic };
  refresh(locale, p.data.containerId);
  refreshShipments(locale);
}

export async function containerUnlinkAction(fd: FormData): Promise<ActionResult> {
  const locale = loc(fd);
  const me = await requireStaff(locale, ['ops']);
  const d = containersDict(locale);
  const p = linkSchema.safeParse(fields(fd));
  if (!p.success) return { error: d.errors.invalid };
  const r = await unlinkShipment(me.id, p.data.containerId, p.data.shipmentId);
  if (!r.ok) return { error: d.errors[r.code] ?? d.errors.generic };
  refresh(locale, p.data.containerId);
  refreshShipments(locale);
}

const deleteSchema = z.object({ id: z.string().uuid() });

/** Deletes a container that has not departed, frees its shipments, and goes back to the list. Operations and management only. */
export async function containerDeleteAction(_: ContainerState, fd: FormData): Promise<ContainerState> {
  const locale = loc(fd);
  const me = await requireStaff(locale, ['ops']);
  const d = containersDict(locale);
  const p = deleteSchema.safeParse(fields(fd));
  if (!p.success) return { error: d.errors.invalid };
  const r = await deleteContainer(me.id, p.data.id);
  if (!r.ok) return { error: d.errors[r.code] ?? d.errors.generic };
  refresh(locale, p.data.id);
  refreshShipments(locale);
  redirect(`/${locale}/staff/containers`);
}

const statusSchema = z.object({
  containerId: z.string().uuid(),
  stage: z.enum(SHIPMENT_STAGES, { message: 'stage' }),
  note: str(1000), etaOn: day,
});

/** Moves the container and all its shipments to a stage and tells the customers. Returns how many were notified. */
export async function containerStatusAction(_: ContainerState, fd: FormData): Promise<ContainerState> {
  const locale = loc(fd);
  const me = await requireStaff(locale, ['ops']);
  const d = containersDict(locale);
  const p = statusSchema.safeParse(fields(fd));
  if (!p.success) return { error: d.errors[p.error.issues[0].message] ?? d.errors.invalid };
  const r = await updateContainerStatus(me.id, p.data.containerId, { stage: p.data.stage, note: p.data.note, etaOn: p.data.etaOn });
  if (!r.ok) return { error: d.errors[r.code] ?? d.errors.generic };
  refresh(locale, p.data.containerId);
  refreshShipments(locale);
  return { ok: fill(d.updated, { s: r.value.moved, c: r.value.notified }) };
}

/**
 * The container list's status select, bulk bar and delete icon (operations and management, like the container page):
 * `stage` moves each container and its shipments and tells the customers; `cmd=delete` deletes containers that have not departed.
 */
export async function containerBulkAction(fd: FormData): Promise<ActionResult> {
  const locale = loc(fd);
  const me = await requireStaff(locale, ['ops']);
  const d = containersDict(locale);
  const ids = bulkIds(fd);
  const del = fd.get('cmd') === 'delete';
  const stage = z.enum(SHIPMENT_STAGES).safeParse(fd.get('stage'));
  if (!ids || (!del && !stage.success)) return { error: d.errors.invalid };
  const res = await eachRow(locale, ids, async (id) => {
    const r = del ? await deleteContainer(me.id, id) : await updateContainerStatus(me.id, id, { stage: stage.data!, note: null, etaOn: null });
    if (!r.ok) return d.errors[r.code] ?? d.errors.generic;
    refresh(locale, id);
    return true;
  });
  refreshShipments(locale);
  return res;
}
