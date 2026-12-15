import { notFound } from 'next/navigation';
import { getDict } from '@/lib/i18n';
import { ksaDay } from '@/modules/crm/dates';
import { isUuid } from '@/modules/staff-entry/access';
import { CustomerPicker, pageOf, PickedCustomer } from '@/modules/staff-entry/picker';
import { entryRepo } from '@/modules/staff-entry/repo';
import { requireStaff } from '@/modules/staff/session';
import { ReceiptForm } from '@/modules/warehouse/components';
import { dict } from '@/modules/warehouse/i18n';
import { opsDict } from '@/modules/warehouse/ops-i18n';
import { opsRepo } from '@/modules/warehouse/ops-repo';
import { ButtonLink, Card, PageHead } from '@/ui';

/** Goods that arrived at the China warehouse: customer → the receipt form. The form stays open after saving, to record the next receipt. */
export default async function StaffNewReceiptPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ customer?: string; order?: string; q?: string; page?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  const me = await requireStaff(locale, ['ops']);
  const s = dict(locale).staff;
  const list = `/${locale}/staff/warehouse`;
  const base = `${list}/new`;
  const c = isUuid(sp.customer) ? await entryRepo.customer(sp.customer) : null;
  if (sp.customer && !c) notFound();
  const orders = c ? await opsRepo.orderOptions(c.id) : [];
  const types = getDict(locale).orders.tabs as Record<string, string>;
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col">
      <PageHead title={s.record} back={{ href: list, label: s.title }}
        action={c && <ButtonLink href={`${list}/statement/${c.id}`} variant="outline" size="sm" icon="document">{opsDict(locale).statementShort}</ButtonLink>} />
      {!c ? <CustomerPicker locale={locale} me={me} base={base} flow="receipt" q={(sp.q ?? '').trim().slice(0, 80)} page={pageOf(sp.page)} /> : (
        <div className="flex flex-col gap-5">
          <PickedCustomer locale={locale} base={base} c={c} />
          <Card label={`02 · ${s.colGoods}`}>
            <ReceiptForm key={c.id} locale={locale} customerId={c.id} mark={c.accountCode} today={ksaDay(new Date())} orderId={orders.find((x) => x.id === sp.order)?.id} orders={orders.map((x) => ({ id: x.id, label: `${x.orderNo} · ${types[x.type] ?? x.type}` }))} />
          </Card>
        </div>
      )}
    </div>
  );
}
