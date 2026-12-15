import { approves } from '@/modules/billing/access';
import { NewInvoiceForm } from '@/modules/billing/forms';
import { dict } from '@/modules/billing/i18n';
import { requireStaff } from '@/modules/staff/session';
import { Card, PageHead } from '@/ui';

/** A new invoice on an order. The accountant's and management's are approved at once; an employee's waits for the accountant. */
export default async function NewInvoicePage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ order?: string }> }) {
  const { locale } = await params;
  const me = await requireStaff(locale, ['finance', 'ops', 'support']);
  const t = dict(locale);
  const approver = approves(me.role);
  const order = (await searchParams).order;
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col">
      <PageHead title={t.staff.newInvoice} back={{ href: `/${locale}/staff/invoices`, label: t.staff.title }} />
      <Card>
        <p className="mb-6 text-sm leading-relaxed text-body">{approver ? t.staff.newSubApprover : t.staff.newSubTeam}</p>
        <NewInvoiceForm locale={locale} approver={approver} orderNo={typeof order === 'string' ? order.slice(0, 40) : undefined} />
      </Card>
    </div>
  );
}
