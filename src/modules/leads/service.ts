import 'server-only';
import { getDb } from '@/db';
import { ringStaff } from '@/modules/notify/staff-bell';
import { checkPhone, emailDomainExists } from '@/lib/contact-check';
import { randomDigits } from '@/lib/crypto';
import { authRepo } from '@/modules/auth/repo';
import { logCrm } from '@/modules/crm/auto';
import { crmRepo } from '@/modules/crm/repo';
import { audit } from '@/modules/notify';
import { leadsRepo } from './repo';

/** Same account code as a portal sign-up gets (modules/auth/service.ts keeps its generator private). */
async function newAccountCode() {
  for (let i = 0; i < 20; i++) {
    const code = `FXL-${randomDigits(i < 10 ? 4 : 6)}`;
    if (!(await authRepo.accountCodeExists(code))) return code;
  }
  throw new Error('could not allocate an account code');
}

export type NewLead = {
  fullName: string; country: string; phone: string; companyName: string | null; email: string | null;
  source: string; note?: string;
  /** The sales employee the customer belongs to; null leaves the customer for management to hand out. */
  ownerId: string | null;
};
export type LeadResult =
  | { ok: true; id: string }
  | { ok: false; code: 'phone' | 'emailDomain' | 'generic' }
  | { ok: false; code: 'exists'; existing: { id: string; ownerId: string | null; fullName: string; accountCode: string } };

/**
 * A customer added by staff who never used the portal. The row is the same one a sign-up creates (unverified contacts,
 * WhatsApp codes, no password), so the customer lands in it when they later sign in with this phone.
 * Refused when the phone or the email already belongs to a customer: the caller offers that customer instead.
 */
export async function createLeadCustomer(staffId: string, v: NewLead): Promise<LeadResult> {
  const phone = checkPhone(v.country, v.phone);
  if (!phone) return { ok: false, code: 'phone' };
  if (v.email && !(await emailDomainExists(v.email))) return { ok: false, code: 'emailDomain' };
  const dup = await leadsRepo.duplicate(phone, v.email);
  if (dup) return { ok: false, code: 'exists', existing: dup };

  const accountCode = await newAccountCode();
  const db = await getDb();
  try {
    const id = await db.transaction(async (tx) => {
      const cid = await leadsRepo.insert(tx, {
        accountCode, fullName: v.fullName, email: v.email, phone, country: v.country, companyName: v.companyName,
        otpChannel: 'whatsapp', source: v.source, stage: 'new', ownerId: v.ownerId,
      });
      await logCrm(tx, { customerId: cid, staffId, kind: 'created', value: v.source });
      if (v.ownerId) await logCrm(tx, { customerId: cid, staffId, kind: 'assigned', value: v.ownerId });
      if (v.note) await crmRepo.addNote(tx, { customerId: cid, staffId, body: v.note });
      await audit(tx, { actorType: 'staff', actorId: staffId, action: 'customer.create', entity: 'customer', entityId: cid, diff: { accountCode, source: v.source, ownerId: v.ownerId, country: v.country, note: !!v.note } });
      await ringStaff(tx, 'customer.new', { customerId: cid }, { by: staffId });
      if (v.ownerId) await ringStaff(tx, 'customer.assigned', { staffId: v.ownerId, count: 1, customerId: cid }, { by: staffId });
      return cid;
    });
    return { ok: true, id };
  } catch (e) {
    // two employees adding the same number at once: the unique index decides
    const again = await leadsRepo.duplicate(phone, v.email);
    if (again) return { ok: false, code: 'exists', existing: again };
    console.error('[leads]', e);
    return { ok: false, code: 'generic' };
  }
}
