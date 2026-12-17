'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { fmtDate } from '@/lib/format';
import { Markdown, inferTextDirection } from '@/modules/assistant/markdown';
import { IconButton, cx } from '@/ui';
import { staffReplyAction } from './staff-actions';

// A ticket that came from the customer assistant, shown to the employee as a plain chat: what the customer said to the
// assistant, then the conversation with the employee, and one line to write in. New customer messages appear by
// themselves. Files, status and assignment stay in the side panel and the ticket's other controls.

export type ChatItem = { id: string; who: 'customer' | 'ai' | 'staff' | 'note'; name?: string | null; text: string; at: string; files?: { id: string; name: string }[] };

const TXT = {
  ar: { customer: 'العميل', ai: 'المساعد الذكي', you: 'أنت', note: 'ملخص المساعد للموظف', handover: 'تحوّلت المحادثة إلى موظف', placeholder: 'اكتب رسالتك للعميل…', send: 'إرسال', attach: 'إرفاق ملفات', remove: 'إزالة', uploadFailed: 'تعذّر رفع ملف:', failed: 'تعذّر الإرسال. حاول مرة أخرى.', closed: 'هذه التذكرة مغلقة.' },
  en: { customer: 'Customer', ai: 'AI assistant', you: 'You', note: 'Assistant summary for staff', handover: 'Handed over to an employee', placeholder: 'Write to the customer…', send: 'Send', attach: 'Attach files', remove: 'Remove', uploadFailed: 'Could not upload:', failed: 'Could not send. Try again.', closed: 'This ticket is closed.' },
};

export function StaffChat({ items, ticketId, customerId, locale, customerName, closed }: { items: ChatItem[]; ticketId: string; customerId: string; locale: string; customerName: string; closed: boolean }) {
  const t = locale === 'ar' ? TXT.ar : TXT.en;
  const router = useRouter();
  const [text, setText] = useState('');
  const [staged, setStaged] = useState<File[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const firstStaff = items.findIndex((m) => m.who === 'note');

  // new customer messages while the page is open
  useEffect(() => {
    const tick = setInterval(() => { if (document.visibilityState === 'visible') router.refresh(); }, 8000);
    return () => clearInterval(tick);
  }, [router]);
  useEffect(() => { const el = listRef.current; if (el) el.scrollTop = el.scrollHeight; }, [items.length]);

  async function send() {
    const typed = text.trim();
    if ((!typed && !staged.length) || sending) return;
    setSending(true);
    setError(null);
    // the chosen files go up first, then the message carries them
    const ids: string[] = [];
    const failed: string[] = [];
    for (const f of staged) {
      const up = new FormData();
      up.append('file', f);
      up.append('kind', 'ticket');
      up.append('customerId', customerId);
      const r = await fetch('/api/files', { method: 'POST', body: up }).catch(() => null);
      const j = r?.ok ? ((await r.json().catch(() => null)) as { id?: string } | null) : null;
      if (j?.id) ids.push(j.id); else failed.push(f.name);
    }
    if (failed.length) { setSending(false); setError(`${t.uploadFailed} ${failed.join('، ')}`); return; }
    const body = typed;
    const fd = new FormData();
    fd.set('locale', locale);
    fd.set('ticketId', ticketId);
    fd.set('body', body);
    for (const id of ids) fd.append('files', id);
    fd.set('after', 'answered');
    const r = await staffReplyAction(null, fd).catch(() => ({ error: t.failed }));
    setSending(false);
    if (r && 'error' in r && r.error) { setError(r.error); return; }
    setText('');
    setStaged([]);
    router.refresh();
  }

  return (
    <div className="flex h-[calc(100dvh-220px)] min-h-[460px] flex-col overflow-hidden rounded-md border border-line bg-white">
      <div ref={listRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
        {items.map((m, i) => {
          const right = m.who === 'staff';
          return (
            <div key={m.id}>
              {i === firstStaff && <p className="my-3 text-center text-xs text-muted">— {t.handover} —</p>}
              {m.who === 'note' ? (
                <details className="mx-auto max-w-[90%] rounded-xs border border-line bg-bg px-3 py-2 text-xs text-body">
                  <summary className="cursor-pointer">{t.note}</summary>
                  <p dir="auto" className="mt-2 whitespace-pre-wrap">{m.text}</p>
                </details>
              ) : (
                <div className={cx('flex flex-col gap-1', right ? 'items-end' : 'items-start')}>
                  <span className="px-1 text-[11px] text-muted">
                    {m.who === 'customer' ? customerName || t.customer : m.who === 'ai' ? t.ai : m.name ?? t.you} · {fmtDate(m.at, locale, true)}
                  </span>
                  <div className={cx('max-w-[85%] rounded-md px-3 py-2 text-[15px] leading-relaxed',
                    m.who === 'customer' ? 'rounded-ss-none bg-bg text-ink' : m.who === 'ai' ? 'rounded-ss-none border border-line bg-white text-body' : 'rounded-se-none bg-primary text-white')}>
                    {m.who === 'ai' ? <Markdown content={m.text} dir={inferTextDirection(m.text)} /> : m.text && <p dir="auto" className="break-words whitespace-pre-wrap">{m.text}</p>}
                    {m.files?.map((f) => (
                      <a key={f.id} href={`/api/files/${f.id}`} target="_blank" rel="noopener" className={cx('mt-1 block truncate text-sm underline', right ? 'text-white' : 'text-primary')}>📎 <bdi>{f.name}</bdi></a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
      {error && <p role="alert" className="mx-3 mb-2 rounded-xs bg-danger-tint p-2 text-sm text-accent-text">{error}</p>}
      {closed ? (
        <p className="border-t border-line p-3 text-center text-sm text-muted">{t.closed}</p>
      ) : (
        <form className="border-t border-line p-2" onSubmit={(e) => { e.preventDefault(); void send(); }}>
          {!!staged.length && (
            <div className="mb-2 flex flex-wrap gap-1.5">
              {staged.map((f, i) => (
                <span key={i} className="flex max-w-[220px] items-center gap-1 rounded-full bg-tint px-2.5 py-1 text-xs text-ink">
                  <span className="truncate"><bdi>{f.name}</bdi></span>
                  <button type="button" aria-label={t.remove} onClick={() => setStaged((s) => s.filter((_, j) => j !== i))} className="text-muted hover:text-danger">×</button>
                </span>
              ))}
            </div>
          )}
          <div className="flex items-end gap-2">
          <label title={t.attach} className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-xs text-muted hover:bg-tint hover:text-primary">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48" /></svg>
            <span className="sr-only">{t.attach}</span>
            <input type="file" multiple className="sr-only" accept=".pdf,.png,.jpg,.jpeg,.webp,.heic,.xls,.xlsx,.csv,.doc,.docx,image/*"
              onChange={(e) => { const l = e.target.files; if (l?.length) setStaged((s) => [...s, ...[...l].filter((f) => f.size <= 15 * 1024 * 1024)].slice(0, 10)); e.target.value = ''; }} />
          </label>
          <textarea value={text} rows={1} maxLength={5000} dir="auto" placeholder={t.placeholder}
            onChange={(e) => { setText(e.target.value); const el = e.target; el.style.height = 'auto'; el.style.height = `${Math.min(el.scrollHeight, 160)}px`; }}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(); } }}
            className="max-h-40 min-h-11 flex-1 resize-none rounded-xs border border-line px-3 py-2.5 text-base outline-none focus:border-primary sm:text-sm" />
          <IconButton type="submit" name="send" label={t.send} tone="primary" disabled={(!text.trim() && !staged.length) || sending} />
          </div>
        </form>
      )}
    </div>
  );
}
