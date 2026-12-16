'use server';

import { requireStaff } from '@/modules/staff/session';
import { sendDailySummary } from './digest';
import { adminDict } from './i18n';
import { asLocale } from '@/lib/i18n';

export type DigestState = { ok?: string; error?: string } | null;

/** Management: sends today's summary to the admin who asked, now (the scheduled run is not affected). */
export async function sendSummaryToMeAction(_: DigestState, fd: FormData): Promise<DigestState> {
  const locale = asLocale(fd.get('locale'));
  const me = await requireStaff(locale, []); // no role listed: only admin passes
  const d = adminDict(locale).digest;
  if (!me.email && !me.phone) return { error: d.noContact };
  try {
    const r = await sendDailySummary({ onlyStaffId: me.id });
    return r.queued ? { ok: d.sent } : { error: d.failed };
  } catch (e) {
    console.error('[daily-summary] manual send failed', e);
    return { error: d.failed };
  }
}
