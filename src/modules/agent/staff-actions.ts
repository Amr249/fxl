'use server';
import { revalidatePath } from 'next/cache';
import { asLocale } from '@/lib/i18n';
import { requireStaff } from '@/modules/staff/session';
import type { ActionResult } from '@/ui/toast';
import { agentStaff } from './staff';
import { agentStaffDict } from './staff-i18n';

const agentStaffDictOk = (locale: string) => agentStaffDict(locale).done;

/** A question the assistant could not answer now has its answer in the articles. */
export async function gapDoneAction(fd: FormData): Promise<ActionResult> {
  const locale = asLocale(fd.get('locale'));
  await requireStaff(locale, ['admin']);
  const id = Number(fd.get('id'));
  if (Number.isInteger(id) && id > 0) await agentStaff.closeGap(id);
  revalidatePath(`/${locale}/staff/agent-chats`);
  return { ok: agentStaffDictOk(locale) };
}
