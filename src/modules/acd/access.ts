// Who may do what on an ACD certificate, and which status changes exist. Pure rules, used by pages and actions.
import type { AcdStatus } from './i18n';

type Me = { id: string; role: string };
type Cert = { assigneeId: string | null };

/** Status, documents, certificate number, note: management and the operations employee handling the certificate. Other operations staff only read the status. */
export const canManageAcd = (me: Me, c: Cert) => me.role === 'admin' || (me.role === 'ops' && c.assigneeId === me.id);
/**
 * The declared values are money. Management, the accountant, and the one operations employee handling the certificate
 * (the filing needs them); every other employee sees the status only.
 */
export const canSeeAcdValues = (me: Me, c: Cert) => me.role === 'admin' || me.role === 'finance' || (me.role === 'ops' && c.assigneeId === me.id);
/** Answering "who obtains it" for the customer: management, operations, and sales (their own customers, checked by the caller). */
/** The certificate and its supporting documents (they carry the declared values): whoever manages it or may see the values. */
export const canSeeAcdFiles = (me: Me, c: Cert) => canManageAcd(me, c) || canSeeAcdValues(me, c);
export const canSetAcdBy = (me: Me) => me.role === 'admin' || me.role === 'ops' || me.role === 'support';
/** Management names the employee; an operations employee may take a certificate nobody handles. */
export const canAssignAcd = (me: Me, c: Cert) => me.role === 'admin' || (me.role === 'ops' && (!c.assigneeId || c.assigneeId === me.id));
export const canUnlockAcd = (me: Me) => me.role === 'admin';

/** Approved and rejected are closed; the choice of who obtains it may change only before submission. */
export const ACD_OPEN: readonly string[] = ['pending', 'documents', 'submitted'];
export const acdIsOpen = (status: string) => ACD_OPEN.includes(status);
export const acdByEditable = (status: string) => status === 'pending' || status === 'documents';

/** The next step this employee can take on a row of the ACD list. */
export function acdNext(me: Me, r: Cert & { by: string | null; status: string }): 'decide' | 'take' | 'update' | 'view' {
  if (!r.by) return canSetAcdBy(me) ? 'decide' : 'view';
  if (!acdIsOpen(r.status) && r.status !== 'rejected') return 'view';
  return canManageAcd(me, r) ? 'update' : canAssignAcd(me, r) ? 'take' : 'view';
}

const MOVES: Record<AcdStatus, AcdStatus[]> = {
  pending: ['documents', 'submitted'],
  documents: ['pending', 'submitted'],
  submitted: ['documents', 'approved', 'rejected'],
  rejected: ['documents'],
  approved: [], // locked: management unlocks, which returns it to submitted
};
export const acdTargets = (status: string): AcdStatus[] => MOVES[status as AcdStatus] ?? [];
