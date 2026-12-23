'use client';

import { useEffect, useState } from 'react';

async function renderPdf() {
  const [{ jsPDF }, { toCanvas, getFontEmbedCSS }] = await Promise.all([import('jspdf'), import('html-to-image')]);
  const source = document.getElementById('invoice-sheet');
  if (!source) throw new Error('Missing invoice');
  // Measure at A4 width regardless of the customer's phone or desktop viewport.
  const sheet = source.cloneNode(true) as HTMLElement;
  sheet.removeAttribute('id');
  const frame = document.createElement('div');
  frame.style.cssText = 'position:fixed;left:-12000px;top:0;width:794px;pointer-events:none';
  frame.setAttribute('aria-hidden', 'true');
  sheet.style.cssText = 'width:794px;max-width:none;min-height:0;margin:0;overflow-wrap:anywhere';
  frame.append(sheet);
  document.body.append(frame);
  try {
    await Promise.all([...sheet.querySelectorAll('img')].map(img => img.decode()));
    await document.fonts.ready;
    const fontEmbedCSS = await getFontEmbedCSS(sheet);
    const pdf = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
    const top = sheet.getBoundingClientRect().top;
    const blocks = [...sheet.querySelectorAll('header, tr, dt, dd, p, img, .break-inside-avoid, footer')]
      .map(el => el.getBoundingClientRect()).map(r => [Math.floor(r.top - top), Math.ceil(r.bottom - top)]);
    const height = sheet.scrollHeight;
    const max = Math.floor(794 * 277 / 200);
    // Capture one page at a time so long invoices do not exceed mobile canvas limits.
    const clip = document.createElement('div');
    clip.style.cssText = 'width:794px;overflow:hidden;background:white';
    frame.append(clip);
    clip.append(sheet);
    for (let y = 0; y < height;) {
      let end = Math.min(y + max, height);
      if (end < height) {
        for (const [a,b] of blocks) if (a > y && a < end && b > end && b - a <= max) end = a;
      }
      clip.style.height = (end - y) + 'px';
      sheet.style.transform = 'translateY(-' + y + 'px)';
      const canvas = await toCanvas(clip, { pixelRatio: 2, backgroundColor: '#fff', fontEmbedCSS });
      if (y) pdf.addPage();
      pdf.addImage(canvas.toDataURL('image/jpeg', 0.94), 'JPEG', 5, 10, 200, (end - y) * 200 / 794);
      y = end;
    }
    return pdf.output('blob');
  } finally {
    frame.remove();
  }
}

export function InvoicePdf({ locale, number, preview, download }: {
  locale: string; number: string; preview: boolean; download: boolean;
}) {
  const [url, setUrl] = useState('');
  const [failed, setFailed] = useState(false);
  const ar = locale === 'ar', zh = locale === 'zh';
  const file = number.replace(/[^a-z0-9_-]/gi, '_') + '.pdf';
  const save = ar ? 'تحميل PDF' : zh ? '下载 PDF' : 'Download PDF';
  useEffect(() => {
    let active = true, objectUrl = '';
    renderPdf().then(blob => {
      if (!active) return;
      objectUrl = URL.createObjectURL(blob);
      setUrl(objectUrl);
      if (download) {
        const link = document.createElement('a');
        link.href = objectUrl;
        link.download = file;
        document.body.append(link);
        link.click();
        link.remove();
      }
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [file, download]);

  return <div className="mx-auto mb-4 max-w-[210mm] px-4 print:hidden">
    <div className="flex flex-wrap items-center justify-end gap-3">
      {url ? <a href={url} download={file} className="rounded-xs bg-primary px-4 py-2 text-sm text-white">{save}</a>
        : <span role="status" className="text-sm text-body">{failed
          ? (ar ? 'تعذّر تجهيز الملف. اختر طباعة ثم حفظ PDF.' : zh ? '生成失败，请打印并保存为 PDF。' : 'Could not generate the file. Print and save as PDF.')
          : (ar ? 'جارٍ تجهيز PDF…' : zh ? '正在生成 PDF…' : 'Preparing PDF…')}</span>}
      {failed && <button type="button" className="underline" onClick={() => window.print()}>{save}</button>}
    </div>
    {preview && url && navigator.pdfViewerEnabled && <>
      <style>{'@media screen { #invoice-sheet { display: none; } }'}</style>
      <iframe src={url} title={number} className="mt-4 h-[80dvh] w-full border-0" />
    </>}
  </div>;
}
