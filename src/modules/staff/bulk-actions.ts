'use server';

// Bulk actions of the team list: loop over the same service functions the employee page uses (management only).
import { revalidatePath } from 'next/cache';
import { asLocale } from '@/lib/i18n';
import { dict } from './i18n';
import { bulkIds, eachRow } from './bulk';
import { setStaffRole, setStaffStatus } from './service';
import { requireStaff } from './session';
import type { ActionResult } from '@/ui/toast';

const ROLES = ['admin', 'ops', 'finance', 'support', 'pricing'] as const;

/** Enable / disable (`status`: active | disabled) or change the role (`role`) of the ticked employees. */
export async function staffBulkAction(fd: FormData): Promise<ActionResult> {
  const locale = asLocale(fd.get('locale'));
  const me = await requireStaff(locale, ['admin']);
  const d = dict(locale);
  const ids = bulkIds(fd);
  const status = fd.get('status');
  const role = fd.get('role');
  if (!ids) return { error: d.errors.notFound };
  const err = (code: string) => (d.errors as Record<string, string>)[code] ?? d.errors.generic;
  let res: ActionResult;
  if (status === 'active' || status === 'disabled') {
    res = await eachRow(locale, ids, async (id) => { const r = await setStaffStatus(me, id, status); return r.ok || err(r.code); }, d.team.saved);
  } else if ((ROLES as readonly string[]).includes(String(role))) {
    res = await eachRow(locale, ids, async (id) => { const r = await setStaffRole(me, id, role as (typeof ROLES)[number]); return r.ok || err(r.code); }, d.team.saved);
  } else return { error: d.errors.generic };
  revalidatePath(`/${locale}/staff/team`, 'layout');
  return res;
}
