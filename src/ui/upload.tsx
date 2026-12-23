'use client';

import { useRef, useState } from 'react';
import { cx, Icon } from './index';
import { toast } from './toast';

const TXT = {
  ar: { pick: 'اختر ملفات أو اسحبها هنا', hint: 'PDF، صور، Excel أو Word — حتى 15 ميجابايت للملف', uploading: 'جارٍ الرفع…', remove: 'حذف', size: 'الملف أكبر من 15 ميجابايت', type: 'نوع الملف غير مدعوم', save: 'تعذّر رفع الملف، حاول مرة أخرى', auth: 'انتهت الجلسة، سجّل الدخول من جديد', uploaded: 'تم رفع الملف.', download: 'تحميل' },
  en: { pick: 'Choose files or drop them here', hint: 'PDF, images, Excel or Word — up to 15 MB each', uploading: 'Uploading…', remove: 'Remove', size: 'The file is larger than 15 MB', type: 'This file type is not supported', save: 'Upload failed, try again', auth: 'Your session ended, sign in again', uploaded: 'File uploaded.', download: 'Download' },
  zh: { pick: '选择文件或拖到这里', hint: 'PDF、图片、Excel 或 Word，每个文件不超过 15 MB', uploading: '正在上传…', remove: '删除', size: '文件超过 15 MB', type: '不支持此文件类型', save: '上传失败，请重试', auth: '登录已过期，请重新登录', uploaded: '文件已上传。', download: '下载' },
};

export type Uploaded = { id: string; name: string; size: number; mime: string };

/**
 * Uploads each file to /api/files as soon as it is chosen, then keeps the ids in hidden inputs named `name`
 * (one input per file), so the surrounding form posts them with its other fields: formData.getAll(name).
 */
export function FileUpload({ name, kind = 'other', orderId, customerId, internal, multiple = true, locale, accept, initial = [], onChange, compact }: {
  name: string; kind?: string; orderId?: string; customerId?: string; internal?: boolean; multiple?: boolean; locale: string;
  accept?: string; initial?: Uploaded[]; onChange?: (files: Uploaded[]) => void; compact?: boolean;
}) {
  const t = locale === 'zh' ? TXT.zh : locale !== 'ar' ? TXT.en : TXT.ar;
  const [files, setFiles] = useState<Uploaded[]>(initial);
  const [busy, setBusy] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const update = (next: Uploaded[]) => { setFiles(next); onChange?.(next); };

  async function upload(list: FileList | null) {
    if (!list?.length) return;
    setError(null);
    const fail = (m: string) => { setError(m); toast('error', m); };
    const chosen = multiple ? [...list] : [list[0]];
    let next = multiple ? [...files] : [];
    let added = 0;
    for (const f of chosen) {
      if (accept === '.xlsx,.xls' && !/\.xlsx?$/i.test(f.name)) { fail(t.type); continue; }
      if (f.size > 15 * 1024 * 1024) { fail(t.size); continue; }
      setBusy((b) => b + 1);
      const fd = new FormData();
      fd.append('file', f);
      fd.append('kind', kind);
      if (orderId) fd.append('orderId', orderId);
      if (customerId) fd.append('customerId', customerId);
      if (internal) fd.append('internal', '1');
      try {
        const r = await fetch('/api/files', { method: 'POST', body: fd });
        const j = await r.json();
        if (!r.ok) fail(t[(j.error as keyof typeof t) ?? 'save'] ?? t.save);
        else { next = [...next, j as Uploaded]; added++; }
      } catch { fail(t.save); }
      setBusy((b) => b - 1);
    }
    if (added) toast('success', t.uploaded);
    update(next);
    if (input.current) input.current.value = '';
  }

  return (
    <div className="flex flex-col gap-2">
      {files.map((f) => <input key={f.id} type="hidden" name={name} value={f.id} />)}
      {(multiple || !files.length) && (
        <label
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); upload(e.dataTransfer.files); }}
          className={cx('flex cursor-pointer items-center gap-4 rounded-xs border border-dashed bg-bg transition-colors hover:border-primary hover:bg-tint', compact ? 'p-3' : 'p-5', over ? 'border-primary bg-tint' : 'border-line')}>
          <span className="grid size-10 shrink-0 place-items-center rounded-xs bg-white text-primary"><Icon name="upload" /></span>
          <span className="flex flex-col gap-0.5">
            <span className="text-sm text-ink">{busy ? t.uploading : t.pick}</span>
            {!compact && <span className="text-xs text-muted">{t.hint}</span>}
          </span>
          <input ref={input} type="file" className="sr-only" multiple={multiple} accept={accept ?? '.pdf,.jpg,.jpeg,.png,.webp,.heic,.xls,.xlsx,.csv,.doc,.docx'} onChange={(e) => upload(e.target.files)} />
        </label>
      )}
      {error && <p className="text-xs text-accent-text" role="alert">{error}</p>}
      {!!files.length && (
        <ul className="flex flex-col gap-1.5">
          {files.map((f) => (
            <li key={f.id} className="flex items-center gap-3 rounded-xs bg-bg px-3 py-2">
              <Icon name={f.mime.startsWith('image/') ? 'eye' : 'document'} size={18} className="text-primary" />
              <a href={`/api/files/${f.id}`} target="_blank" rel="noopener" className="min-w-0 flex-1 truncate text-sm text-ink hover:text-primary"><bdi>{f.name}</bdi></a>
              <span className="text-xs text-muted" dir="ltr">{(f.size / 1024 / 1024).toFixed(1)} MB</span>
              <button type="button" onClick={() => update(files.filter((x) => x.id !== f.id))} aria-label={t.remove} className="grid size-8 place-items-center rounded-xs text-muted hover:bg-white hover:text-accent-text"><Icon name="close" size={16} /></button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Read-only list of files with open / download links. */
export function FileList({ files, locale, empty }: { files: { id: string; name: string; size: number; mime: string; createdAt?: Date | string; kindLabel?: string }[]; locale: string; empty?: string }) {
  if (!files.length) return empty ? <p className="text-sm text-muted">{empty}</p> : null;
  return (
    <ul className="flex flex-col gap-1.5">
      {files.map((f) => (
        <li key={f.id} className="flex items-center gap-3 rounded-xs bg-bg px-3 py-2.5">
          <Icon name={f.mime.startsWith('image/') ? 'eye' : 'document'} size={18} className="text-primary" />
          <a href={`/api/files/${f.id}`} target="_blank" rel="noopener" className="min-w-0 flex-1 truncate text-sm text-ink hover:text-primary"><bdi>{f.name}</bdi></a>
          {f.kindLabel && <span className="hidden rounded-xs bg-white px-2 py-0.5 text-xs text-body sm:inline">{f.kindLabel}</span>}
          <span className="text-xs text-muted" dir="ltr">{(f.size / 1024 / 1024).toFixed(1)} MB</span>
          <a href={`/api/files/${f.id}?download=1`} aria-label={(TXT[locale as keyof typeof TXT] ?? TXT.en).download} className="grid size-8 place-items-center rounded-xs text-primary hover:bg-white"><Icon name="download" size={16} /></a>
        </li>
      ))}
    </ul>
  );
}
