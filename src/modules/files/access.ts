import 'server-only';
import { canSeeAcdFiles } from '@/modules/acd/access';
import { ACD_FILE_CERTIFICATE, ACD_FILE_SUPPORT, acdRepo } from '@/modules/acd/repo';

type Me = { id: string; role: string };
type F = { kind: string; refType: string | null; refId: string | null; orderId: string | null; uploaderId: string | null };

/** Operations never see money: amounts, prices, and the files that carry them. Everyone else on staff does. */
export const seesMoney = (role: string) => role === 'admin' || role === 'finance' || role === 'support';

/**
 * File kinds that are money: the commercial (supplier) and purchase invoices, transfer / payment receipts, FXL invoices and quotes.
 * Packing lists, bills of lading, certificates, product photos, customs documents, tickets and plain files are not.
 */
export const MONEY_FILE_KINDS: readonly string[] = ['supplier_invoice', 'purchase_invoice', 'receipt', 'invoice_pdf', 'quote'];

const isAcdFile = (f: F) => f.kind === 'acd' || f.refType === ACD_FILE_CERTIFICATE || f.refType === ACD_FILE_SUPPORT;

/**
 * Which files an employee may list and open, the same rule for the order page and the download route:
 * - money files are hidden from operations;
 * - ACD files (they carry the declared values) only for whoever manages that certificate or may see its values;
 * - a file the employee uploaded themself stays open to them.
 * Returns a checker that remembers the certificates it looked up.
 */
export function staffFileGate(me: Me) {
  const certs = new Map<string, Promise<{ assigneeId: string | null } | null>>();
  const cert = (f: F) => {
    const key = f.refId && f.refType?.startsWith('acd_') ? `c:${f.refId}` : f.orderId ? `o:${f.orderId}` : '';
    if (!key) return Promise.resolve(null);
    if (!certs.has(key)) certs.set(key, key.startsWith('c:') ? acdRepo.get(f.refId!) : acdRepo.byOrder(f.orderId!));
    return certs.get(key)!;
  };
  return async (f: F): Promise<boolean> => {
    if (f.uploaderId === me.id) return true;
    if (isAcdFile(f)) {
      const c = await cert(f);
      return c ? canSeeAcdFiles(me, c) : me.role === 'admin';
    }
    return seesMoney(me.role) || !MONEY_FILE_KINDS.includes(f.kind);
  };
}

/** The files of a list this employee may see. */
export async function staffVisibleFiles<T extends F>(me: Me, files: T[]): Promise<T[]> {
  const may = staffFileGate(me);
  const keep = await Promise.all(files.map(may));
  return files.filter((_, i) => keep[i]);
}
