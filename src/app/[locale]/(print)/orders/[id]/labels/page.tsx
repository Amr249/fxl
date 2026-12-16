import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { countryName } from '@/lib/world';
import { requireCustomer } from '@/modules/auth/session';
import { pick } from '@/lib/i18n';
import { PrintNow, SharePdf } from '@/modules/labels/components';
import { labelsDict, WAREHOUSE_ZH } from '@/modules/labels/i18n';
import { qrPath } from '@/modules/labels/qr';
import { ordersRepo } from '@/modules/orders/repo';

// One 100 × 150 mm label per carton (the common thermal label size), for the supplier to print and stick on.
// English + Chinese, because the supplier and the warehouse read it. Numbers come from the address bar
// (?n=14&kg=320&cbm=2.4) so nothing is stored: the customer can reprint with other numbers at any time.
export const metadata: Metadata = { title: 'Carton labels' };

const MAX = 500;
const num = (v: string | undefined, max: number) => { const x = Number(v); return Number.isFinite(x) && x > 0 ? Math.min(x, max) : 0; };

function Row({ en, zh, children }: { en: string; zh: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-[1mm] border-t border-black py-[2mm]">
      <span className="text-[8pt] leading-none">{en} {zh}</span>
      <span className="text-[13pt] leading-tight">{children}</span>
    </div>
  );
}

export default async function LabelsPage({ params, searchParams }: { params: Promise<{ locale: string; id: string }>; searchParams: Promise<{ n?: string; kg?: string; cbm?: string }> }) {
  const { locale, id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const c = await requireCustomer(locale);
  const d = await ordersRepo.detail(c.id, id); // ownership check
  if (!d || d.order.type !== 'shipping') notFound();
  const t = labelsDict(locale);

  const n = Math.floor(num(sp.n, MAX));
  if (!n) notFound();
  const kg = num(sp.kg, 1e7), cbm = num(sp.cbm, 1e5);
  const pad = String(n).length < 2 ? 2 : String(n).length;
  const two = (x: number) => String(x).padStart(pad, '0');
  const s = d.ship;
  const dest = [d.destEn, countryName(s?.destCountry ?? 'SA', 'en')].filter(Boolean).join(', ');
  const tail = c.phone.replace(/\D/g, '').slice(-4); // tells customers with the same name apart
  const mode = s?.mode === 'air' ? ['AIR', '空运'] : s?.mode === 'sea' ? ['SEA', '海运'] : null;
  const kind = s?.mode === 'sea' ? (s.seaMethod === 'fcl' ? ['FCL', '整柜'] : s.seaMethod === 'lcl' ? ['LCL', '拼柜'] : null) : null;

  return (
    <div className="min-h-dvh bg-bg py-8 print:bg-white print:py-0" dir="ltr" lang="en">
      <style>{'@page { size: 100mm 150mm; margin: 0; } @media print { html, body { background: #fff !important; } }'}</style>
      <div className="mx-auto mb-4 flex w-[100mm] items-start justify-end gap-2 print:hidden">
        <SharePdf fileName={`FXL-labels-${d.order.orderNo}.pdf`} title={`FXL ${d.order.orderNo}`} widthMm={100} heightMm={150}
          label={pick(locale, 'مشاركة', 'Share', '分享')} busyLabel={pick(locale, 'جاري التجهيز…', 'Preparing…', '正在生成…')}
          failLabel={pick(locale, 'تعذّر تجهيز الملف. جرّب الطباعة.', 'Could not make the file. Try Print.', '无法生成文件，请使用打印。')} />
        <PrintNow label={t.printBtn} />
      </div>

      <div className="mx-auto flex w-[100mm] flex-col gap-4 print:gap-0">
        {Array.from({ length: n }, (_, i) => {
          const no = `${two(i + 1)}/${two(n)}`;
          const qr = qrPath(`FXL|${c.accountCode}|${d.order.orderNo}|${no}`);
          return (
            <section key={i} data-label className="flex h-[150mm] w-[100mm] break-after-page flex-col overflow-hidden bg-white p-[5mm] font-sans text-black">
              {/* eslint-disable-next-line @next/next/no-img-element -- a plain image prints reliably; next/image adds nothing here */}
              <img src="/brand/fxl-logo-primary.svg" alt="FXL" className="mb-[3mm] h-[11mm] w-auto self-start" />
              <div className="flex items-start justify-between gap-[3mm] pb-[2mm]">
                <div className="flex min-w-0 flex-col gap-[1mm]">
                  <span className="text-[8pt] leading-none">SHIPPING MARK 唛头</span>
                  <span className="text-[28pt] font-bold leading-none">{c.accountCode}</span>
                  <span className="text-[10pt] leading-none">{d.order.orderNo}</span>
                </div>
                <svg viewBox={`-1 -1 ${qr.size + 2} ${qr.size + 2}`} className="size-[25mm] shrink-0" shapeRendering="crispEdges" aria-hidden><path d={qr.d} fill="#000" /></svg>
              </div>

              <Row en="CUSTOMER" zh="客户">
                <span className="flex items-baseline justify-between gap-[3mm] font-bold">
                  <bdi className="min-w-0 truncate">{c.fullName}</bdi>
                  {tail && <span className="shrink-0"><span className="text-[8pt] font-normal">TEL 尾号</span> {tail}</span>}
                </span>
              </Row>
              <Row en="CARTON" zh="箱号"><span className="text-[26pt] font-bold leading-none">{no}</span></Row>
              <Row en="DESTINATION" zh="目的地">{dest}</Row>
              <div className="grid grid-cols-2 gap-x-[4mm]">
                {mode && <Row en="BY" zh="运输方式">{mode[0]} {mode[1]}</Row>}
                {kind && <Row en="TYPE" zh="类型">{kind[0]} {kind[1]}</Row>}
                {kg > 0 && <Row en="TOTAL G.W." zh="总毛重">{kg.toLocaleString('en-US')} KG</Row>}
                {cbm > 0 && <Row en="TOTAL VOLUME" zh="总体积">{cbm.toLocaleString('en-US')} CBM</Row>}
              </div>

              <div className="mt-auto flex flex-col gap-[1mm] border-t-2 border-black pt-[2mm] text-[10pt] leading-snug" lang="zh">
                <span className="text-[8pt] leading-none">DELIVER TO 送货地址</span>
                <span>{WAREHOUSE_ZH.address}</span>
                <span>{WAREHOUSE_ZH.amap} · {WAREHOUSE_ZH.contact}</span>
                <span className="pt-[1mm] text-[9pt] font-bold">FXL / Flex Logistic · MADE IN CHINA</span>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
