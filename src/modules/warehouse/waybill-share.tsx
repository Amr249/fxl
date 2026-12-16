'use client';

// Shares the waybill as one PDF file (the slip, then a page per photo of the goods) to WhatsApp / WeChat through the
// phone's share sheet. The slip is DRAWN on a canvas (not a screenshot of the page): canvas text handles Arabic and
// Chinese on every phone, and nothing depends on copying the page (which iPhone Safari often renders blank).
// A photo that fails to load is left out instead of failing the file.
// Phones open the share sheet only right after a tap, so the file is made as soon as the page is ready.
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/ui';

export type WaybillCell = { zh: string; ar: string; value: string; wide?: boolean };
export type WaybillShareData = {
  receiptNo: string; cells: WaybillCell[]; lines: string[]; noteZh: string; noteAr: string; photoIds: string[];
};
type Labels = { share: string; busy: string; fail: string; inApp: string; hint: string };

const W = 2100; // A5 landscape at 10 px per mm
const H = 1480;
const FONT = '"Bukra", "Noto Naskh Arabic", "Geeza Pro", "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';
const C = { primary: '#452874', accent: '#c2361a', ink: '#1b1530', body: '#4a4458', line: '#d9d3e3' };
const isArabic = (s: string) => /[؀-ۿ]/.test(s);

function lines(ctx: CanvasRenderingContext2D, text: string, max: number, limit: number) {
  const words = text.split(/\s+/).filter(Boolean);
  const out: string[] = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(next).width <= max || !cur) cur = next;
    else { out.push(cur); cur = w; }
    // a long word with no spaces (Chinese): cut it by characters
    while (ctx.measureText(cur).width > max && cur.length > 1) {
      let i = cur.length - 1;
      while (i > 1 && ctx.measureText(cur.slice(0, i)).width > max) i--;
      out.push(cur.slice(0, i)); cur = cur.slice(i);
    }
  }
  if (cur) out.push(cur);
  if (out.length > limit) { out.length = limit; out[limit - 1] = `${out[limit - 1].replace(/.{2}$/, '')}…`; }
  return out;
}

/** Writes text in a box: right-aligned for Arabic, left-aligned otherwise. Returns the height used. */
function text(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, w: number, size: number, color: string, limit = 3, lh = 1.3, force?: 'ltr' | 'rtl') {
  ctx.font = `${size}px ${FONT}`;
  ctx.fillStyle = color;
  ctx.textBaseline = 'top';
  const rtl = force ? force === 'rtl' : isArabic(s);
  ctx.direction = rtl ? 'rtl' : 'ltr';
  ctx.textAlign = rtl ? 'right' : 'left';
  const ls = lines(ctx, s, w, limit);
  ls.forEach((l, i) => ctx.fillText(l, rtl ? x + w : x, y + i * size * lh));
  return ls.length * size * lh;
}

const loadImage = (src: string) => new Promise<HTMLImageElement>((ok, no) => {
  const i = new Image();
  i.onload = () => ok(i);
  i.onerror = no;
  i.src = src;
});

async function slip(d: WaybillShareData) {
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d')!;
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = C.primary; ctx.lineWidth = 12; ctx.strokeRect(36, 36, W - 72, H - 72);

  const m = 80;
  try {
    const logo = await loadImage('/brand/fxl-logo-primary.svg');
    const h = 100;
    ctx.drawImage(logo, m, m, (logo.width / logo.height) * h || 260, h);
  } catch { /* no logo: the receipt number still names the slip */ }
  ctx.font = `64px ${FONT}`; ctx.fillStyle = C.accent; ctx.textAlign = 'right'; ctx.direction = 'ltr'; ctx.textBaseline = 'top';
  ctx.fillText(d.receiptNo, W - m, m + 20);

  // the grid: two boxes a row, the wide one across
  const top = m + 150;
  const gw = W - 2 * m;
  const half = gw / 2;
  const rowH = 140;
  ctx.lineWidth = 3; ctx.strokeStyle = C.line;
  let y = top;
  let col = 0;
  for (const c of d.cells) {
    if (c.wide && col === 1) { y += rowH; col = 0; }
    const x = m + (c.wide ? 0 : col * half);
    const w = c.wide ? gw : half;
    const lw = c.wide ? gw * 0.21 : half * 0.42;
    ctx.strokeRect(x, y, w, rowH);
    ctx.beginPath(); ctx.moveTo(x + lw, y); ctx.lineTo(x + lw, y + rowH); ctx.stroke();
    text(ctx, c.zh, x + 18, y + 18, lw - 36, 30, C.accent, 2, 1.2);
    text(ctx, c.ar, x + 18, y + 18 + 76, lw - 36, 26, C.body, 1);
    const vs = c.value || '';
    ctx.font = `40px ${FONT}`;
    const vh = Math.min(2, lines(ctx, vs, w - lw - 40, 2).length) * 40 * 1.25;
    text(ctx, vs, x + lw + 20, y + (rowH - vh) / 2, w - lw - 40, 40, C.ink, 2, 1.25);
    if (c.wide) { y += rowH; col = 0; } else if (col === 1) { y += rowH; col = 0; } else col = 1;
  }
  if (col === 1) y += rowH;

  // the footer: contacts, then the warehouse notes in Chinese and Arabic
  y += 30;
  y += text(ctx, d.lines.join('      '), m, y, gw, 30, C.accent, 1, 1.3, 'ltr') + 10;
  y += text(ctx, d.noteZh, m, y, gw, 24, C.body, 2) + 8;
  text(ctx, d.noteAr, m, y, gw, 24, C.body, 3);
  return cv;
}

/** A photo as a JPEG at most 1600 px wide, or null if it cannot be read. */
async function photo(id: string): Promise<{ data: string; w: number; h: number } | null> {
  try {
    const r = await fetch(`/api/files/${id}`, { credentials: 'same-origin' });
    if (!r.ok) return null;
    const url = URL.createObjectURL(await r.blob());
    try {
      const img = await loadImage(url);
      const k = Math.min(1, 1600 / img.naturalWidth);
      const cv = document.createElement('canvas');
      cv.width = Math.round(img.naturalWidth * k); cv.height = Math.round(img.naturalHeight * k);
      const ctx = cv.getContext('2d')!;
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
      ctx.drawImage(img, 0, 0, cv.width, cv.height);
      return { data: cv.toDataURL('image/jpeg', 0.85), w: cv.width, h: cv.height };
    } finally { URL.revokeObjectURL(url); }
  } catch { return null; }
}

async function makePdf(d: WaybillShareData, fileName: string) {
  const { jsPDF } = await import('jspdf');
  await document.fonts?.ready;
  try { await document.fonts?.load(`40px "Bukra"`); } catch { /* system font */ }
  const pdf = new jsPDF({ unit: 'mm', format: [210, 148], orientation: 'landscape' });
  pdf.addImage((await slip(d)).toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, 210, 148, undefined, 'FAST');
  for (const id of d.photoIds) {
    const p = await photo(id);
    if (!p) continue;
    const h = Math.max(20, (210 * p.h) / p.w);
    pdf.addPage([210, h], h >= 210 ? 'portrait' : 'landscape');
    pdf.addImage(p.data, 'JPEG', 0, 0, 210, h, undefined, 'FAST');
  }
  return new File([pdf.output('blob')], fileName, { type: 'application/pdf' });
}

/** WeChat's and other apps' own browsers cannot hand a file to other apps. */
const inAppBrowser = () => /MicroMessenger|WeChat|FBAN|FBAV|Instagram|Line\//i.test(navigator.userAgent);

export function WaybillShare({ data, fileName, title, labels }: { data: WaybillShareData; fileName: string; title: string; labels: Labels }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const ready = useRef<Promise<File> | null>(null);
  const prepare = () => {
    if (!ready.current) ready.current = makePdf(data, fileName).catch((e) => { ready.current = null; throw e; });
    return ready.current;
  };
  useEffect(() => {
    const t = setTimeout(() => { prepare().catch(() => {}); }, 500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const download = (file: File) => {
    const url = URL.createObjectURL(file);
    const a = Object.assign(document.createElement('a'), { href: url, download: fileName });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  };

  const run = async () => {
    setMsg(null);
    if (inAppBrowser()) { setMsg(labels.inApp); return; }
    setBusy(true);
    try {
      const file = await prepare();
      if (navigator.canShare?.({ files: [file] })) {
        try { await navigator.share({ files: [file], title }); }
        catch (e) {
          const n = (e as Error).name;
          if (n === 'NotAllowedError') { setMsg(labels.hint); return; } // the tap went stale while the file was made: it is ready now
          if (n !== 'AbortError') throw e;
        }
      } else download(file);
    } catch (e) {
      console.error('[waybill-share]', e instanceof Error ? e.message : e);
      setMsg(labels.fail);
    } finally {
      setBusy(false);
    }
  };
  return (
    <span className="inline-flex flex-col items-end gap-1">
      <Button type="button" variant="accent" size="sm" icon="share" disabled={busy} onClick={run}>{busy ? labels.busy : labels.share}</Button>
      {msg && <span className="max-w-64 text-end text-xs leading-relaxed text-accent-text">{msg}</span>}
    </span>
  );
}
