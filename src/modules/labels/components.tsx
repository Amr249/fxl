'use client';

import { useEffect, useRef, useState } from 'react';
import { Button } from '@/ui';

export function PrintNow({ label }: { label: string }) {
  return <Button type="button" variant="primary" size="sm" icon="download" onClick={() => window.print()}>{label}</Button>;
}

export function CopyText({ text, label, done }: { text: string; label: string; done: string }) {
  const [ok, setOk] = useState(false);
  return (
    <Button type="button" variant="outline" size="sm" icon={ok ? 'check' : 'document'}
      onClick={async () => { try { await navigator.clipboard.writeText(text); setOk(true); setTimeout(() => setOk(false), 2000); } catch { /* clipboard blocked */ } }}>
      {ok ? done : label}
    </Button>
  );
}

/**
 * Makes a PDF of the sheets on the page and hands it to the phone's share sheet (WhatsApp, WeChat, mail…). Where files
 * cannot be shared (most computers) the PDF is downloaded instead.
 * - Labels: every `[data-label]` sheet, one page each, at its printed size (`widthMm` × `heightMm`).
 * - `fit`: every `[data-pdf]` element (the waybill slip, each photo) on its own page `widthMm` wide, as tall as it needs.
 *   An element with `data-pdf-wide` is laid out at desktop width for the capture (class `pdf-wide`), so a phone
 *   gets the same two-column slip as a computer.
 * Phones open the share sheet only right after a tap, so the PDF is built in the background as soon as the page is
 * ready, and the tap shares it at once. If the phone still refuses (the file was not ready), the next tap shares.
 */
export function SharePdf({ fileName, title, label, busyLabel, failLabel, widthMm, heightMm, fit = false }: {
  fileName: string; title: string; label: string; busyLabel: string; failLabel: string; widthMm: number; heightMm: number; fit?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const ready = useRef<Promise<File> | null>(null);

  const build = async (): Promise<File> => {
    const [{ toJpeg }, { jsPDF }] = await Promise.all([import('html-to-image'), import('jspdf')]);
    await document.fonts?.ready;
    const sheets = [...document.querySelectorAll<HTMLElement>(fit ? '[data-pdf]' : '[data-label]')];
    let pdf: InstanceType<typeof jsPDF> | null = null;
    for (const el of sheets) {
      const wide = el.hasAttribute('data-pdf-wide');
      if (wide) { el.classList.add('pdf-wide'); el.style.width = '760px'; el.style.maxWidth = 'none'; }
      if (el instanceof HTMLImageElement && !el.complete) await new Promise((r) => { el.onload = r; el.onerror = r; });
      try {
        const img = await toJpeg(el, { quality: 0.88, pixelRatio: fit ? 2 : 3, backgroundColor: '#ffffff', cacheBust: true });
        const w = widthMm;
        const h = fit ? Math.max(20, (w * el.offsetHeight) / Math.max(1, el.offsetWidth)) : heightMm;
        const o = h >= w ? 'portrait' : 'landscape';
        if (!pdf) pdf = new jsPDF({ unit: 'mm', format: [w, h], orientation: o });
        else pdf.addPage([w, h], o);
        pdf.addImage(img, 'JPEG', 0, 0, w, h, undefined, 'FAST');
      } finally {
        if (wide) { el.classList.remove('pdf-wide'); el.style.width = ''; el.style.maxWidth = ''; }
      }
    }
    if (!pdf) throw new Error('nothing to share');
    return new File([pdf.output('blob')], fileName, { type: 'application/pdf' });
  };
  const prepare = () => {
    if (!ready.current) ready.current = build().catch((e) => { ready.current = null; throw e; });
    return ready.current;
  };
  useEffect(() => {
    // build while the person reads the page; on a slow phone the tap still waits for it
    const t = setTimeout(() => { prepare().catch(() => {}); }, 800);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const run = async () => {
    setFailed(false);
    setBusy(true);
    try {
      const file = await prepare();
      if (navigator.canShare?.({ files: [file] })) {
        try { await navigator.share({ files: [file], title }); }
        catch (e) {
          const n = (e as Error).name;
          if (n === 'NotAllowedError') { setFailed(false); setBusy(false); return; } // the tap expired while waiting: the file is ready now, the next tap shares
          if (n !== 'AbortError') throw e;
        }
      } else {
        const url = URL.createObjectURL(file);
        const a = Object.assign(document.createElement('a'), { href: url, download: fileName });
        document.body.append(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
      }
    } catch (e) {
      console.error('[share-pdf]', e instanceof Error ? e.message : e);
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <span className="inline-flex flex-col items-end gap-1">
      <Button type="button" variant="outline" size="sm" icon="share" disabled={busy} onClick={run}>{busy ? busyLabel : label}</Button>
      {failed && <span className="text-xs text-accent-text">{failLabel}</span>}
    </span>
  );
}
