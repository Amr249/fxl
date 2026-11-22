import Link from 'next/link';
import { InvoicesTable } from '@/modules/billing/components';
import { ManualInvoiceForm } from '@/modules/billing/forms';
import { dict } from '@/modules/billing/i18n';
import { billingRepo } from '@/modules/billing/repo';
import { requireStaff } from '@/modules/staff/session';
import { ButtonLink, Card, Checkbox, EmptyState, Frame, Input, PageHead, Select, Stat } from '@/ui';

const STATUSES = ['unpaid', 'partially_paid', 'paid', 'void'];

export default async function StaffInvoicesPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ status?: string; q?: string; overdue?: string; new?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  await requireStaff(locale, ['finance', 'ops']);
  const t = dict(locale);
  const status = STATUSES.includes(sp.status ?? '') ? sp.status : undefined;
  const q = sp.q?.trim().slice(0, 80) || undefined;
  const overdue = sp.overdue === '1';
  const [rows, k] = await Promise.all([billingRepo.staffList({ status, q, overdue }), billingRepo.staffCounts()]);
  const base = `/${locale}/staff/invoices`;

  return (
    <>
      <PageHead label={t.staff.label} title={t.staff.title} sub={t.staff.sub}
        action={sp.new === '1' ? undefined : <ButtonLink href={`${base}?new=1`} variant="accent" icon="plus">{t.staff.newInvoice}</ButtonLink>} />
      <Frame cols={3} className="mb-6">
        <Stat tone="primary" icon="invoice" label={t.staff.kpiOpen} value={k.open} href={`${base}?status=unpaid`} />
        <Stat tone={k.overdue ? 'accent' : 'plain'} icon="clock" label={t.staff.kpiOverdue} value={k.overdue} href={`${base}?overdue=1`} />
        <Stat icon="cash" label={t.staff.kpiTransfers} value={k.transfers} href={`/${locale}/staff/payments`} />
      </Frame>

      {sp.new === '1' && (
        <Card label={t.staff.label} title={t.staff.newInvoice} className="mb-6" action={<Link href={base} className="text-sm text-muted hover:text-primary">{t.staff.close}</Link>}>
          <p className="mb-6 text-sm leading-relaxed text-body">{t.staff.newSub}</p>
          <ManualInvoiceForm locale={locale} />
        </Card>
      )}

      <Card>
        <form className="mb-5 flex flex-wrap items-center gap-2">
          <Input name="q" defaultValue={q} placeholder={t.staff.search} className="h-10 w-full text-sm sm:w-72" />
          <Select name="status" defaultValue={status ?? ''} className="h-10 w-full text-sm sm:w-52">
            <option value="">{t.staff.allStatuses}</option>
            {STATUSES.map((x) => <option key={x} value={x}>{t.status[x]}</option>)}
          </Select>
          <Checkbox name="overdue" value="1" defaultChecked={overdue} label={t.staff.overdueOnly} className="px-2" />
          <button className="h-10 rounded-xs bg-bg px-4 text-sm text-primary hover:bg-tint">{t.staff.filter}</button>
        </form>
        <InvoicesTable rows={rows} t={t} locale={locale} hrefBase={base} staff empty={<EmptyState icon="invoice" title={t.empty.all} />} />
      </Card>
    </>
  );
}
