import { PrintNow } from '@/modules/labels/components';
import { WaybillShare } from './waybill-share';
import { pick } from '@/lib/i18n';
import { ksaDay } from '@/modules/crm/dates';
import Link from '@/ui/link';
import type { Photo, ReceiptRow } from './repo';
import { SLIP, waybillDict } from './waybill-i18n';

const num = (v: string | number | null) => (v == null || v === '' ? '' : Number(v).toLocaleString('en-US', { maximumFractionDigits: 3 }));

/** The waybill as FXL's paper slip (A5 landscape), and under it the photos of the goods. */
export function WaybillSheet({ r, accountCode, photos, locale, back }: { r: ReceiptRow; accountCode: string; photos: Photo[]; locale: string; back: string }) {
  const t = waybillDict(locale);
  const images = photos.filter((p) => p.mime.startsWith('image/'));
  /** One box of the slip: the printed label and what was written in it. On a phone the boxes stand under each other. */
  const cell = ([zh, ar]: readonly [string, string], v: string, wide = false) => (
    <div className={`flex border-b border-e border-line ${wide ? 'sm:col-span-2 print:col-span-2 [.pdf-wide_&]:col-span-2' : ''}`}>
      <dt className={`shrink-0 border-e border-line p-2.5 ${wide ? 'w-[42%] sm:w-[21%] print:w-[21%] [.pdf-wide_&]:w-[21%]' : 'w-[42%]'}`}><span lang="zh" className="block text-[12px] leading-snug text-accent-text">{zh}</span><span lang="ar" className="block text-[11px] leading-snug text-body">{ar}</span></dt>
      <dd className="flex min-w-0 flex-1 items-center p-2.5 text-[15px] text-ink"><bdi className="min-w-0 break-words">{v}</bdi></dd>
    </div>
  );
  return (
    <div className="min-h-dvh bg-bg px-4 py-8 print:bg-white print:p-0">
      <style>{'@page { size: A5 landscape; margin: 6mm; } @media print { html, body { background: #fff !important; } }'}</style>
      <div className="mx-auto mb-4 flex max-w-[198mm] items-center justify-between print:hidden">
        <Link href={back} className="text-sm text-primary hover:text-accent-text">{t.back}</Link>
        <span className="flex items-start gap-2">
          <WaybillShare fileName={`FXL-waybill-${r.receiptNo}.pdf`} title={`FXL ${r.receiptNo}`}
            data={{
              receiptNo: r.receiptNo, photoIds: images.map((p) => p.id), noteZh: SLIP.noteZh, noteAr: SLIP.noteAr,
              lines: [SLIP.air, SLIP.sea].map((x) => `${x[0]} ${x[2]}`),
              cells: [
                [SLIP.code, accountCode], [SLIP.date, ksaDay(r.receivedAt)], [SLIP.mark, r.shippingMark ?? ''], [SLIP.phone, r.contactPhone ?? ''],
                [SLIP.pcs, num(r.pieces)], [SLIP.kg, num(r.weightKg)], [SLIP.ctns, num(r.cartons)],
                [SLIP.mode, r.mode === 'air' || r.mode === 'sea' ? `${SLIP[r.mode][0]} ${SLIP[r.mode][1]}` : ''],
                [SLIP.cbm, num(r.cbm)], [SLIP.goods, r.description ?? ''],
              ].map(([l, v]) => ({ zh: (l as readonly string[])[0], ar: (l as readonly string[])[1], value: v as string }))
                .concat([{ zh: SLIP.sizes[0], ar: SLIP.sizes[1], value: r.cartonSizes ?? '', wide: true } as never]),
            }}
            labels={{
              share: pick(locale, 'مشاركة PDF', 'Share PDF', '分享 PDF'), busy: pick(locale, 'جاري التجهيز…', 'Preparing…', '正在生成…'),
              fail: pick(locale, 'تعذّر تجهيز الملف، حاول مرة ثانية.', 'Could not make the file, try again.', '无法生成文件，请重试。'),
              hint: pick(locale, 'الملف جاهز، اضغط مشاركة مرة ثانية.', 'The file is ready, tap Share again.', '文件已准备好，请再点一次分享。'),
              inApp: pick(locale, 'المشاركة لا تعمل داخل متصفح واتساب أو ويتشات. افتح الصفحة في Safari أو Chrome ثم اضغط مشاركة.', 'Sharing does not work inside the WhatsApp or WeChat browser. Open the page in Safari or Chrome, then tap Share.', '微信或 WhatsApp 内置浏览器无法分享文件。请在 Safari 或 Chrome 中打开此页面再分享。'),
            }} />
          <PrintNow label={t.print} />
        </span>
      </div>
      <article dir="ltr" className="mx-auto w-full max-w-[198mm] border-[3px] border-primary bg-white p-4 text-left">
        <header className="mb-3 flex items-center justify-between gap-4">
          {/* eslint-disable-next-line @next/next/no-img-element -- a plain image prints reliably */}
          <img src="/brand/fxl-logo-primary.svg" alt="FXL" className="h-9 w-auto" />
          <h1 className="sr-only">{t.title}</h1>
          <span className="text-[20px] tabular-nums text-accent-text">{r.receiptNo}</span>
        </header>
        <dl className="grid border-s border-t border-line sm:grid-cols-2 print:grid-cols-2 [.pdf-wide_&]:grid-cols-2">
          {cell(SLIP.code, accountCode)}{cell(SLIP.date, ksaDay(r.receivedAt))}
          {cell(SLIP.mark, r.shippingMark ?? '')}{cell(SLIP.phone, r.contactPhone ?? '')}
          {cell(SLIP.pcs, num(r.pieces))}{cell(SLIP.kg, num(r.weightKg))}
          {cell(SLIP.ctns, num(r.cartons))}{cell(SLIP.mode, r.mode === 'air' || r.mode === 'sea' ? `${SLIP[r.mode][0]} ${SLIP[r.mode][1]}` : '')}
          {cell(SLIP.cbm, num(r.cbm))}{cell(SLIP.goods, r.description ?? '')}
          {cell(SLIP.sizes, r.cartonSizes ?? '', true)}
        </dl>
        <footer className="mt-3 flex flex-col gap-1.5 text-[10px] leading-relaxed text-body">
          <p className="text-[12px] text-accent-text">{[SLIP.air, SLIP.sea].map((x) => <span key={x[2]} className="mr-6 inline-block">{x[0]} <span lang="ar">{x[1]}</span> <bdi>{x[2]}</bdi></span>)}</p>
          <p lang="zh">{SLIP.noteZh}</p>
          <p lang="ar" dir="rtl" className="text-right">{SLIP.noteAr}</p>
        </footer>
      </article>
      {images.length > 0 && (
        <section className="mx-auto mt-6 w-full max-w-[198mm] print:mt-0 print:break-before-page">
          <h2 className="mb-3 text-[15px] text-ink">{t.photos}</h2>
          <ul className="grid grid-cols-2 gap-3">
            {images.map((p) => (
              <li key={p.id} className="break-inside-avoid">
                <a href={`/api/files/${p.id}`} target="_blank" rel="noopener">
                  {/* eslint-disable-next-line @next/next/no-img-element -- private file, served by /api/files after the session check */}
                  <img src={`/api/files/${p.id}`} alt={p.name} className="max-h-[120mm] w-full rounded-xs bg-white object-contain" />
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
