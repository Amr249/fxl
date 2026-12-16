// Server-side helpers for the bulk actions of the staff lists (see src/ui/table-kit.tsx for the FormData contract).
import { z } from 'zod';
import type { ActionResult } from '@/ui/toast';
import { bulkText } from './bulk-i18n';

/** The ticked rows (`ids`, repeated), or null when there are none or one is not an id. */
export const bulkIds = (fd: FormData): string[] | null => {
  const p = z.array(z.string().uuid()).min(1).max(200).safeParse(fd.getAll('ids').map(String));
  return p.success ? [...new Set(p.data)] : null;
};

/**
 * Runs `one` on every id and reports how many worked. `one` returns true when done, or an error message.
 * A single row reports the action's own message (`single`) or its own error.
 */
export async function eachRow(locale: string, ids: string[], one: (id: string) => Promise<true | string>, single?: string): Promise<ActionResult> {
  const b = bulkText(locale);
  let n = 0;
  let last = b.none;
  for (const id of ids) {
    const r = await one(id);
    if (r === true) n++; else last = r;
  }
  if (!n) return { error: last };
  if (ids.length === 1) return { ok: single };
  if (n < ids.length) return { ok: b.some.replace('{n}', String(n)).replace('{m}', String(ids.length - n)) };
  return { ok: b.done.replace('{n}', String(n)) };
}
