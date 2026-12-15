import 'server-only';
import { z } from 'zod';
import { getDb } from '@/db';
import { guessE164, toE164 } from '@/lib/phone';
import { err, ok, type Result } from '@/lib/result';
import { checkOtp, devCodeFor, issueOtp, otpTicket, type OtpCtx } from '@/modules/auth/otp';
import { audit } from '@/modules/notify';
import type { Staff } from '@/modules/staff/session';
import { customersAdminRepo, customersRepo } from './repo';

type Customer = { id: string; email: string | null; phone: string; country: string; emailVerifiedAt: Date | null; phoneVerifiedAt: Date | null };
export type ContactField = 'email' | 'phone';
type VerifyPayload = { field: ContactField; value: string };

function normalise(field: ContactField, raw: string, country: string) {
  if (field === 'email') {
    const e = z.string().trim().toLowerCase().email().max(160).safeParse(raw);
    return e.success ? e.data : null;
  }
  return guessE164(raw) ?? toE164(country, raw);
}

/**
 * Sends a code (purpose = verify) to the customer's current contact (to verify it) or to a new one (to change it).
 * The change is applied only once the code typed back matches.
 */
export async function startContactCode(c: Customer, field: ContactField, raw: string | null, ctx: OtpCtx):
  Promise<Result<{ ticket: string; sentTo: string; devCode?: string }>> {
  const current = field === 'email' ? c.email : c.phone;
  const verified = field === 'email' ? c.emailVerifiedAt : c.phoneVerifiedAt;
  let value = current ?? '';
  if (raw !== null) {
    const v = normalise(field, raw, c.country);
    if (!v) return err(field, undefined, 'value');
    if (v === current && verified) return err('same', undefined, 'value');
    if (v !== current && (await customersRepo.contactTaken(field, v, c.id))) return err('taken', undefined, 'value');
    value = v;
  } else if (verified) return err('verified');
  if (!value) return err(field, undefined, 'value');

  const channel = field === 'email' ? 'email' : 'whatsapp';
  const payload: VerifyPayload = { field, value };
  const r = await issueOtp({ identifier: value, destination: value, channel, purpose: 'verify', customerId: c.id, payload, ctx });
  if (!r.ok) return r;
  return ok({ ticket: r.value.ticket, sentTo: value, devCode: devCodeFor(channel, value) });
}

export async function confirmContactCode(c: Customer, ticket: string, code: string): Promise<Result<{ changed: boolean }>> {
  const t = await otpTicket(ticket);
  if (!t || t.purpose !== 'verify' || t.customerId !== c.id) return err('noTicket');
  const r = await checkOtp(ticket, code, ['verify']);
  if (!r.ok) return r;
  const p = r.value.payload as VerifyPayload;
  const before = p.field === 'email' ? c.email : c.phone;
  const changed = p.value !== before;
  if (changed && (await customersRepo.contactTaken(p.field, p.value, c.id))) return err('taken');
  await customersRepo.setVerifiedContact(c.id, p.field, p.value);
  if (changed) {
    const db = await getDb();
    await audit(db, { actorType: 'customer', actorId: c.id, action: `customer.${p.field}`, entity: 'customer', entityId: c.id, diff: { from: before, to: p.value } });
  }
  return ok({ changed });
}

/** Staff: block (signs the customer out everywhere) or unblock. Admin and operations only (checked in the action). */
export async function setCustomerStatus(actor: Staff, id: string, status: 'active' | 'blocked'): Promise<Result<null>> {
  const before = await customersAdminRepo.statusOf(id);
  if (!before) return err('notFound');
  if (before === status) return ok(null);
  const db = await getDb();
  await db.transaction(async (tx) => {
    await customersAdminRepo.setStatus(tx, id, status);
    await audit(tx, { actorType: 'staff', actorId: actor.id, action: status === 'blocked' ? 'customer.block' : 'customer.unblock', entity: 'customer', entityId: id, diff: { from: before, to: status } });
  });
  return ok(null);
}
