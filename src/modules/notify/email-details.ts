import { esc } from '@/lib/email-layout';

type Row = [string, string];
const value = (v: unknown) => typeof v === 'string' || typeof v === 'number' ? String(v).trim() : '';

/** Only fields explicitly intended for the recipient. Never dump internal notes or raw payloads. */
export function emailDetails(event: string, p: Record<string, unknown>, locale: string): Row[] {
  const ar = locale === 'ar';
  const rows: Row[] = [];
  const add = (arabic: string, english: string, v: unknown) => {
    const s = value(v);
    if (s) rows.push([ar ? arabic : english, s.slice(0, 320)]);
  };
  const date = (v: unknown) => {
    const d = new Date(value(v));
    return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(ar ? 'ar-EG-u-nu-latn' : 'en-GB',
      { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Riyadh' });
  };
  const measure = (v: unknown, unit: string) => value(v) && Number.isFinite(Number(v)) ? Number(v) + ' ' + unit : '';
  if (event.startsWith('warehouse.') && event !== 'warehouse.cbm_difference') {
    add('تاريخ الاستلام', 'Received', date(p.receivedAt));
    add('رقم الطلب', 'Order', p.orderNo);
    add('رقم الإيصال', 'Receipt', p.receiptNo);
    add('المورّد', 'Supplier', p.supplier);
    add('عدد الكراتين', 'Cartons', p.cartons);
    if (p.goodsMatch === 'mismatch') add('مطابقة البضاعة', 'Goods check', ar ? 'غير مطابقة' : 'Not matching');
    if (p.goodsMatch === 'match') add('مطابقة البضاعة', 'Goods check', ar ? 'مطابقة' : 'Matching');
    if (p.condition === 'damaged') add('الحالة', 'Condition', ar ? 'تلف' : 'Damaged');
    if (p.condition === 'short') add('الحالة', 'Condition', ar ? 'نقص في العدد' : 'Short quantity');
    if (event === 'warehouse.mismatch' && p.expectedCbm != null && p.receivedCbm != null) {
      add('حجم الطلب المتوقع', 'Expected order volume', measure(p.expectedCbm, 'm³'));
      add('إجمالي المستلم حتى الآن', 'Received to date', measure(p.receivedCbm, 'm³'));
      const delta = Math.round((Number(p.receivedCbm) - Number(p.expectedCbm)) * 1000);
      if (delta) add(delta > 0 ? 'الزيادة' : 'النقص', delta > 0 ? 'Excess' : 'Shortfall', measure(Math.abs(delta) / 1000, 'm³'));
    }
  }
  if (event === 'shipment.stage') {
    add('رقم الطلب', 'Order', p.orderNo);
    add('رقم التتبع', 'Tracking number', p.trackingNo);
    add('الموقع', 'Location', p.location);
    add('الناقل', 'Carrier', p.carrier);
    add('رقم الحاوية', 'Container', p.containerNo);
    if (p.stage !== 'delivered') add('الوصول المتوقع', 'Estimated arrival', date(p.eta));
  }
  if (event === 'shipment.stage' || event.startsWith('warehouse.')) {
    add('الوزن', 'Weight', measure(p.weightKg, 'kg'));
    add(event.startsWith('warehouse.') ? 'حجم الإيصال' : 'حجم الشحنة', 'Volume', measure(p.cbm, 'm³'));
  }
  if (event === 'invoice.issued') {
    add('تاريخ الإصدار', 'Issued', date(p.issuedAt));
    add('تاريخ الاستحقاق', 'Due date', date(p.dueDate));
    if (Array.isArray(p.items)) {
      for (const item of p.items.slice(0, 3)) {
        if (!item || !value(item.amount) || !Number.isFinite(Number(item.amount))) continue;
        const label = value(ar ? item.ar : item.en) || value(item.ar || item.en);
        const amount = Number(item.amount).toFixed(2) + ' ' + value(p.currency);
        add(label.slice(0, 80), label.slice(0, 80), amount);
      }
      if (p.items.length > 3) add('بقية البنود', 'More items', ar ? 'في معاينة الفاتورة' : 'See invoice preview');
    }
  }
  if (event === 'quote.sent') add('صالح حتى', 'Valid until', date(p.validUntil));
  if (event.startsWith('payment.')) add('رقم الطلب', 'Order', p.orderNo);
  return rows;
}

export function detailsHtml(rows: Row[], ar: boolean) {
  if (!rows.length) return '';
  const cell = 'padding:9px 12px;border-bottom:1px solid #e6e1ee;font-size:14px;overflow-wrap:anywhere';
  return `<table role="presentation" dir="${ar ? 'rtl' : 'ltr'}" width="100%" style="border-collapse:collapse;background:#f8f6fb;margin:0 0 22px;text-align:${ar ? 'right' : 'left'}">
    ${rows.map(([label, text]) => `<tr><td style="${cell};color:#514861">${esc(label)}</td><td style="${cell};color:#452874"><span dir="auto">${esc(text)}</span></td></tr>`).join('')}
  </table>`;
}
