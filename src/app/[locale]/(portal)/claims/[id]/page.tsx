import { notFound } from 'next/navigation';
import { fmtDate } from '@/lib/format';
import { requireCustomer } from '@/modules/auth/session';
import { ClaimRules, ClaimStatus, kindLabel } from '@/modules/claims/components';
import { dict } from '@/modules/claims/i18n';
import { claimsRepo } from '@/modules/claims/repo';
import { Alert, Card, InfoGrid, Money, PageHead, TextLink } from '@/ui';
import { FileList } from '@/ui/upload';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function ClaimPage({ params, searchParams }: { params: Promise<{ locale: string; id: string }>; searchParams: Promise<{ sent?: string }> }) {
  const { locale, id } = await params;
  const sp = await searchParams;
  const t = dict(locale);
  const c = await requireCustomer(locale);
  if (!UUID.test(id)) notFound();
  const r = await claimsRepo.get(id, c.id); // ownership check
  if (!r) notFound();
  const cl = r.claim;
  const files = await claimsRepo.files(cl.id, { customerView: true });
  const decided = cl.status === 'approved' || cl.status === 'paid' || cl.status === 'rejected';

  return (
    <>
      <PageHead label={cl.claimNo} title={`${kindLabel(t, cl.kind)}${r.trackingNo ? ` · ${r.trackingNo}` : ''}`} back={{ href: `/${locale}/claims`, label: t.back }}
        action={<ClaimStatus t={t} status={cl.status} />} />
      {sp.sent === '1' && <div className="mb-4"><Alert tone="success">{t.sent}</Alert></div>}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex min-w-0 flex-col gap-4">
          <Card title={t.decision}>
            {!decided && !cl.staffNote ? <Alert tone="info">{t.decisionPending}</Alert> : (
              <div className="flex flex-col gap-4">
                {cl.decidedAmount && (
                  <div className="flex flex-col gap-1">
                    <span className="text-xs text-muted">{t.col.decided}</span>
                    <Money amount={cl.decidedAmount} currency={cl.currency} className="text-[28px] text-primary" />
                  </div>
                )}
                {cl.staffNote && (
                  <div className="flex flex-col gap-1.5 rounded-xs bg-bg p-4">
                    <span className="text-xs text-muted">{t.noteFromFxl}</span>
                    <p className="text-[15px] leading-relaxed whitespace-pre-line text-ink">{cl.staffNote}</p>
                  </div>
                )}
              </div>
            )}
          </Card>
          <Card title={t.description}>
            <p className="text-[15px] leading-relaxed break-words whitespace-pre-line text-body">{cl.description}</p>
          </Card>
          <Card title={t.attachments}>
            <FileList files={files} locale={locale} empty={t.noAttachments} />
          </Card>
        </div>
        <aside className="flex flex-col gap-4">
          <Card title={t.details}>
            <InfoGrid cols={2} items={[
              { label: t.col.claim, value: <bdi dir="ltr">{cl.claimNo}</bdi> },
              { label: t.col.kind, value: kindLabel(t, cl.kind) },
              { label: t.col.claimed, value: cl.claimedAmount ? <Money amount={cl.claimedAmount} currency={cl.currency} /> : '—' },
              { label: t.created, value: fmtDate(cl.createdAt, locale) },
              { label: t.eta, value: fmtDate(r.eta, locale) },
              { label: t.lastUpdate, value: fmtDate(cl.updatedAt, locale, true) },
            ]} />
            <div className="mt-5 flex flex-wrap gap-4">
              {cl.shipmentId && <TextLink href={`/${locale}/shipments/${cl.shipmentId}`}>{t.openShipment}</TextLink>}
              {cl.orderId && r.orderNo && <TextLink href={`/${locale}/orders/${cl.orderId}`}>{t.openOrder}</TextLink>}
            </div>
          </Card>
          <ClaimRules t={t} />
          <Card>
            <p className="mb-3 text-sm text-body">{t.help}</p>
            <TextLink href={`/${locale}/support/new?category=shipment${cl.orderId ? `&order=${cl.orderId}` : ''}`}>{t.helpLink}</TextLink>
          </Card>
        </aside>
      </div>
    </>
  );
}
