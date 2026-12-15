import 'server-only';
import { fmtDate } from '@/lib/format';
import { fill } from '@/lib/i18n';
import { Badge, Card, type BadgeTone } from '@/ui';
import { CreditRequestForm } from './forms';
import { dict } from './i18n';
import { quotesRepo } from './repo';
import { canRequestCredit } from './service';

const TONE: Record<string, BadgeTone> = { pending: 'warning', approved: 'success', rejected: 'accent' };

/**
 * Credit sale (البيع الآجل) in the side column of the staff order page: the latest request with its state
 * ("credit sale approved, N days"), and the request form for sales and management. Renders nothing when there is
 * no request and the viewer cannot ask for one.
 */
export async function CreditSaleCard({ locale, orderId, status, me }: { locale: string; orderId: string; status: string; me: { role: string } }) {
  const rows = await quotesRepo.creditFor(orderId);
  const canAsk = (me.role === 'admin' || me.role === 'support') && canRequestCredit(status) && rows[0]?.status !== 'pending';
  if (!rows.length && !canAsk) return null;
  const t = dict(locale).credit;
  const r = rows[0];
  return (
    <Card title={t.title} action={r ? <Badge tone={TONE[r.status] ?? 'muted'}>{t.status[r.status] ?? r.status}{r.days ? ` · ${fill(t.nDays, { n: r.days })}` : ''}</Badge> : undefined}>
      <div className="flex flex-col gap-4">
        {r ? (
          <div className="flex flex-col gap-1.5 text-sm">
            <p className="text-xs text-muted">{fmtDate(r.createdAt, locale, true)}{r.staffName ? ` · ${t.by}: ${r.staffName}` : ''}</p>
            <p className="whitespace-pre-line text-body" dir="auto">{r.reason}</p>
            {r.decisionNote && <p className={r.status === 'rejected' ? 'text-accent-text' : 'text-body'} dir="auto">{t.note}: {r.decisionNote}</p>}
          </div>
        ) : <p className="text-sm text-body">{t.sub}</p>}
        {canAsk && <CreditRequestForm key={r?.id ?? ''} locale={locale} orderId={orderId} again={!!r} />}
      </div>
    </Card>
  );
}
