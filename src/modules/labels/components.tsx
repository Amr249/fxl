'use client';

import { useState } from 'react';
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
 * Makes a PDF of the labels on the page (every `[data-label]` sheet, one page each, at its printed size) and hands
 * it to the phone's share sheet (WhatsApp, WeChat, mail…). Where files cannot be shared (most computers) the PDF is
 * downloaded instead. The two libraries load only when the button is pressed.
 */
export function SharePdf({ fileName, title, label, busyLabel, failLabel, widthMm, heightMm }: {
  fileName: string; title: string; label: string; busyLabel: string; failLabel: string; widthMm: number; heightMm: number;
}) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const run = async () => {
    setBusy(true); setFailed(false);
    try {
      const [{ toJpeg }, { jsPDF }] = await Promise.all([import('html-to-image'), import('jspdf')]);
      await document.fonts?.ready;
      const sheets = [...document.querySelectorAll<HTMLElement>('[data-label]')];
      const pdf = new jsPDF({ unit: 'mm', format: [widthMm, heightMm], orientation: heightMm >= widthMm ? 'portrait' : 'landscape' });
      for (const [i, el] of sheets.entries()) {
        const img = await toJpeg(el, { quality: 0.9, pixelRatio: 3, backgroundColor: '#ffffff', cacheBust: true });
        if (i) pdf.addPage([widthMm, heightMm], heightMm >= widthMm ? 'portrait' : 'landscape');
        pdf.addImage(img, 'JPEG', 0, 0, widthMm, heightMm, undefined, 'FAST');
      }
      const file = new File([pdf.output('blob')], fileName, { type: 'application/pdf' });
      if (navigator.canShare?.({ files: [file] })) {
        try { await navigator.share({ files: [file], title }); } catch (e) { if ((e as Error).name !== 'AbortError') throw e; }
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
