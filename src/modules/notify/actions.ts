'use server';

import { revalidatePath } from 'next/cache';
import { requireCustomer } from '@/modules/auth/session';
import type { ActionResult } from '@/ui/toast';
import { notifyRepo } from './repo';
import { asLocale } from '@/lib/i18n';

export async function markAllReadAction(fd: FormData): Promise<ActionResult> {
  const locale = asLocale(fd.get('locale'));
  const c = await requireCustomer(locale);
  await notifyRepo.markAllRead(c.id);
  revalidatePath(`/${locale}`, 'layout');
}
