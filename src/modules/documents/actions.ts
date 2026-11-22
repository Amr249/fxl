'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireCustomer } from '@/modules/auth/session';
import { dict } from './i18n';
import { documentsRepo, UPLOAD_KINDS } from './repo';

export type DocState = { error?: string; ok?: string; fieldErrors?: Record<string, string> } | null;

const schema = z.object({
  files: z.array(z.string().uuid()).min(1).max(30),
  kind: z.enum(UPLOAD_KINDS),
  orderId: z.string().uuid().optional(),
});

/** The files are already uploaded by FileUpload; this saves their type and optional order. */
export async function saveDocumentsAction(_: DocState, fd: FormData): Promise<DocState> {
  const locale = fd.get('locale') === 'en' ? 'en' : 'ar';
  const c = await requireCustomer(locale);
  const t = dict(locale);
  const p = schema.safeParse({ files: fd.getAll('files').map(String), kind: fd.get('kind'), orderId: (fd.get('orderId') as string) || undefined });
  if (!p.success) return { error: t.errors.files, fieldErrors: { files: t.errors.files } };
  if (p.data.orderId && !(await documentsRepo.ownsOrder(c.id, p.data.orderId))) return { error: t.errors.order, fieldErrors: { orderId: t.errors.order } };
  const n = await documentsRepo.classify(c.id, p.data.files, p.data.kind, p.data.orderId ?? null);
  if (!n) return { error: t.errors.files };
  revalidatePath(`/${locale}/documents`);
  return { ok: t.saved };
}
