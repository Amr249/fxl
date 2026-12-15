import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { requireCustomer } from '@/modules/auth/session';
import { CopyText, PrintNow } from '@/modules/labels/components';
import { labelsDict } from '@/modules/labels/i18n';
import { ordersRepo } from '@/modules/orders/repo';
import { SUPPLIER_RULES_ZH } from '@/modules/warehouse/i18n';

// One A4 sheet in Chinese for the supplier: the mark to put on every carton, then the warehouse's own packing
// and delivery rules. The same text can be copied and pasted into WeChat.
export const metadata: Metadata = { title: 'Supplier instructions' };

export default async function SupplierSheetPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const c = await requireCustomer(locale);
  const d = await ordersRepo.detail(c.id, id); // ownership check
  if (!d || d.order.type !== 'shipping') notFound();
  const t = labelsDict(locale);
  const head = `FXL / Flex Logistic\n客户唛头 Shipping Mark：${c.accountCode}\n订单号 Order No.：${d.order.orderNo}`;
  const text = `${head}\n\n${SUPPLIER_RULES_ZH}`;

  return (
    <div className="min-h-dvh bg-bg py-8 print:bg-white print:py-0" dir="ltr" lang="zh">
      <style>{'@page { size: A4; margin: 14mm; } @media print { html, body { background: #fff !important; } }'}</style>
      <div className="mx-auto mb-4 flex max-w-[210mm] justify-end gap-2 px-4 print:hidden">
        <CopyText text={text} label={t.copy} done={t.copied} />
        <PrintNow label={t.printBtn} />
      </div>
      <article className="mx-auto flex w-full max-w-[210mm] flex-col gap-6 bg-white p-[14mm] font-sans text-ink print:p-0">
        <header className="flex items-end justify-between gap-6 border-b-2 border-primary pb-4">
          <div className="flex flex-col gap-1">
            <span className="text-[11px] text-muted">客户唛头 Shipping Mark</span>
            <span className="text-[40px] font-bold leading-none text-primary">{c.accountCode}</span>
          </div>
          <div className="flex flex-col items-end gap-1 text-[12px]">
            <span>FXL / Flex Logistic</span>
            <span>订单号 Order No.：{d.order.orderNo}</span>
          </div>
        </header>
        <pre className="whitespace-pre-wrap font-sans text-[13px] leading-[1.9]">{SUPPLIER_RULES_ZH}</pre>
      </article>
    </div>
  );
}
