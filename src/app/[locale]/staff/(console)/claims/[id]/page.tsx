import { notFound } from 'next/navigation';
import { fmtDate } from '@/lib/format';
import { ClaimHistory, ClaimStatus, kindLabel } from '@/modules/claims/components';
import { StaffClaimForm } from '@/modules/claims/forms';
import { dict } from '@/modules/claims/i18n';
import { claimsRepo } from '@/modules/claims/repo';
import { COMPENSATION_MULTIPLIER, claimOpensAt } from '@/modules/claims/schema';
import { fmtAmount } from '@/modules/notify/templates';
import { requireStaff } from '@/modules/staff/session';
import { Card, InfoGrid, Money, PageHead, TextLink } from '@/ui';
import { FileList } from '@/ui/upload';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function StaffClaimPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  const me = await requireStaff(locale, ['ops', 'support', 'finance']);
  const money = me.role !== 'ops'; // operations never see the shipping price or the cap built from it
  const t = dict(locale);
  const s = t.staff;
  if (!UUID.test(id)) notFound();
  const r = await claimsRepo.staffDetail(id);
  if (!r) notFound();
  const cl = r.claim;
  const [files, history, cost] = await Promise.all([
    claimsRepo.files(cl.id), claimsRepo.history(cl.id), money && cl.orderId ? claimsRepo.shippingCost(cl.orderId) : Promise.resolve(null),
  ]);
  const cap = cost ? { amount: cost.amount * COMPENSATION_MULTIPLIER, currency: cost.currency } : null;

  return (
    <>
      <PageHead label={cl.claimNo} title={`${kindLabel(t, cl.kind)}${r.trackingNo ? ` · ${r.trackingNo}` : ''}`} back={{ href: `/${locale}/staff/claims`, label: t.back }}
        action={<ClaimStatus t={t} status={cl.status} />} />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-w-0 flex-col gap-4">
          <Card title={t.description}>
            <p className="text-[15px] leading-relaxed break-words whitespace-pre-line text-body">{cl.description}</p>
          </Card>
          <Card title={t.attachments}>
            <FileList files={files} locale={locale} empty={t.noAttachments} />
          </Card>
          <Card title={t.details}>
            <InfoGrid cols={3} items={[
              { label: t.col.kind, value: kindLabel(t, cl.kind) },
              { label: t.col.claimed, value: cl.claimedAmount ? <Money amount={cl.claimedAmount} currency={cl.currency} /> : '—' },
              { label: t.col.decided, value: cl.decidedAmount ? <Money amount={cl.decidedAmount} currency={cl.currency} /> : '—' },
              ...(money ? [{ label: t.shippingCost, value: cost ? <Money amount={cost.amount} currency={cost.currency} /> : '—' },
              { label: t.cap, value: cap ? <Money amount={cap.amount} currency={cap.currency} className="text-primary" /> : t.capUnknown }] : []),
              { label: t.created, value: fmtDate(cl.createdAt, locale, true) },
              { label: t.eta, value: fmtDate(r.eta, locale) },
              { label: s.eligibleWas, value: fmtDate(claimOpensAt(r.eta), locale) },
              { label: t.lastUpdate, value: fmtDate(cl.updatedAt, locale, true) },
            ]} />
            <div className="mt-5 flex flex-wrap gap-4">
              {cl.shipmentId && <TextLink href={`/${locale}/staff/shipments/${cl.shipmentId}`}>{s.staffShipment}</TextLink>}
              {cl.orderId && r.orderNo && <TextLink href={`/${locale}/staff/orders/${cl.orderId}`}>{s.staffOrder} <bdi dir="ltr">{r.orderNo}</bdi></TextLink>}
            </div>
          </Card>
          <Card title={s.history}>
            <ClaimHistory rows={history} t={t} locale={locale} />
          </Card>
        </div>
        <aside className="flex flex-col gap-4">
          <Card title={s.decideTitle}>
            <StaffClaimForm key={cl.status} t={t} locale={locale}
              claim={{ id: cl.id, status: cl.status, decidedAmount: cl.decidedAmount, currency: cl.currency, staffNote: cl.staffNote }}
              capText={cap ? fmtAmount(cap.amount, cap.currency) : null}
              capOtherCurrency={cap && cap.currency !== cl.currency ? cap.currency : null} />
          </Card>
          <Card title={s.customer} action={<TextLink href={`/${locale}/staff/customers/${r.customer.id}`}>{s.openCustomer}</TextLink>}>
            <InfoGrid cols={2} items={[
              { label: s.customer, value: r.customer.fullName },
              { label: s.account, value: <bdi dir="ltr">{r.customer.accountCode}</bdi> },
              { label: s.phone, value: <a href={`tel:${r.customer.phone}`} className="hover:text-primary"><bdi dir="ltr">{r.customer.phone}</bdi></a> },
              { label: s.email, value: <a href={`mailto:${r.customer.email}`} className="break-all hover:text-primary"><bdi dir="ltr">{r.customer.email}</bdi></a> },
            ]} />
          </Card>
        </aside>
      </div>
    </>
  );
}
