'use server';

import { revalidatePath } from 'next/cache';
import { requireCustomer } from '@/modules/auth/session';
import type { ActionResult } from '@/ui/toast';
import { notifyRepo } from './repo';

export async function markAllReadAction(fd: FormData): Promise<ActionResult> {
  const locale = fd.get('locale') === 'en' ? 'en' : 'ar';
  const c = await requireCustomer(locale);
  await notifyRepo.markAllRead(c.id);
  revalidatePath(`/${locale}`, 'layout');
}
