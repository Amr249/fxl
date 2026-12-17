'use client';
// The customer agent in the portal: a round button above the WhatsApp button, and a chat panel (full screen on phones).
// Talks to POST /api/agent (plain-text stream, chat id in x-chat-id) and reads a conversation from GET /api/agent/chats/<id>,
// which also gives the buttons to show under the last answer (choices, uploads, product cards, the confirm card).
import { Fragment, useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import Link from '@/ui/link';
import { Icon, IconButton, cx } from '@/ui';
import { Face } from '@/modules/assistant/face';
import { Markdown, inferTextDirection } from '@/modules/assistant/markdown';
import { dict } from './i18n';

type Msg = { role: 'user' | 'assistant' | 'note' | 'staff'; text: string; name?: string | null };
type Ui = {
  choices?: string[]; upload?: string[]; products?: { slug: string; name: string; summary: string; image: string | null; category: string }[]; confirm?: { label: string; value: string }[];
  uploadOrder?: { id: string; orderNo: string };
  quote?: { orderId: string; orderNo: string; total: number; currency: string; validUntil: string | null; decision: 'accept' | 'reject'; reason?: string; details?: string };
};
type ChatState = { id: string; status: string; ui: Ui; orderId: string | null; orderNo: string | null; ticketNo: string | null; uploaded?: Record<string, number>; staffJoined?: boolean };
type ChatRow = { id: string; title: string; status: string; updatedAt: string };

const KEY = 'fxl.agent.chat';

// The place on the assistant's own page (/assistant). While it is on screen the widget draws the conversation there,
// with the saved chats beside it, instead of the floating button and panel. Same conversation in both.
let pageSlot: HTMLElement | null = null;
const slotListeners = new Set<() => void>();
const slotStore = {
  subscribe(cb: () => void) { slotListeners.add(cb); return () => { slotListeners.delete(cb); }; },
  get: () => pageSlot,
  set(el: HTMLElement | null) { pageSlot = el; slotListeners.forEach((l) => l()); },
};
const markPlace = (el: HTMLElement | null) => slotStore.set(el);

/** The assistant's own page: an empty frame the AgentWidget in the layout fills. */
export function AgentPage({ locale }: { locale: string }) {
  return (
    <div ref={markPlace} role="region" aria-label={dict(locale).name}
      className="-mx-4 -my-6 flex h-[calc(100dvh-72px)] min-h-[480px] gap-[5px] bg-white sm:-mx-6 sm:-my-8 lg:-mx-8" />
  );
}

export function AgentWidget({ locale }: { locale: string }) {
  const t = dict(locale);
  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  const slot = useSyncExternalStore(slotStore.subscribe, slotStore.get, () => null);
  const [panel, setOpen] = useState(false);
  const open = panel || !!slot;
  const [view, setView] = useState<'chat' | 'history'>('chat');
  const [chat, setChat] = useState<ChatState | null>(null);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [live, setLive] = useState<string | null>(null); // the answer being written
  const [handoverAt, setHandoverAt] = useState<number | null>(null); // the hand-over notice sits after this many messages
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [chats, setChats] = useState<ChatRow[] | null>(null);
  const [query, setQuery] = useState('');
  const [ack, setAck] = useState(false);
  const [uploading, setUploading] = useState<string | null>(null);
  /** Files picked with the clip button, sent together with the next message. */
  const [staged, setStaged] = useState<File[]>([]);
  /** Files added in this window to an existing request, per order and kind (the tick on its button). */
  const [orderUploads, setOrderUploads] = useState<Record<string, number>>({});
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const contentRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true); // the reader is at the bottom: new text keeps it in view
  const [away, setAway] = useState(false); // scrolled up: the arrow shows
  const toBottom = (smooth = false) => { const el = listRef.current; if (el) el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' }); };
  /** Back to the latest message, and stay there while the answer grows. */
  const scrollDown = (smooth = false) => { stick.current = true; setAway(false); requestAnimationFrame(() => toBottom(smooth)); };
  const onScroll = () => {
    const el = listRef.current;
    if (!el) return;
    const atEnd = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
    stick.current = atEnd;
    setAway(!atEnd);
  };
  // whatever makes the conversation taller (a new line of the answer, buttons, a picture loading) follows the bottom
  useEffect(() => {
    const box = contentRef.current;
    if (!box || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => { if (stick.current) toBottom(); });
    ro.observe(box);
    return () => ro.disconnect();
  });
  const touch = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;

  /** Reads a conversation from the server (messages, buttons, status). */
  const load = useCallback(async (id: string) => {
    const res = await fetch(`/api/agent/chats/${id}`, { headers: { accept: 'application/json' } }).catch(() => null);
    if (!res?.ok) { if (res?.status === 404) { sessionStorage.removeItem(KEY); setChat(null); setMsgs([]); } return; }
    const j = (await res.json()) as { chat: ChatState; messages: { role: Msg['role']; text: string }[]; staff: { author: string; name: string | null; body: string; file: { id: string; name: string } | null }[] };
    setChat(j.chat);
    setHandoverAt(j.chat.status === 'human' ? j.messages.length : null);
    setMsgs([...j.messages, ...j.staff.map((m) => ({ role: m.author === 'staff' ? 'staff' as const : 'user' as const, text: [m.body, m.file && `[📎 ${m.file.name.replace(/[[\]]/g, '')}](/api/files/${m.file.id})`].filter(Boolean).join('\n\n'), name: m.name })).filter((m) => m.text)]);
  }, []);

  // reopen the conversation of this tab
  useEffect(() => {
    const id = sessionStorage.getItem(KEY);
    if (id) { scrollDown(); void load(id); }
  }, [load]);
  useEffect(() => { if (open) { scrollDown(); requestAnimationFrame(() => inputRef.current?.focus()); } }, [open]);
  // with an employee: their replies arrive while the chat is open
  useEffect(() => {
    if (!open || chat?.status !== 'human') return;
    const tick = setInterval(() => void load(chat.id), 10_000);
    return () => clearInterval(tick);
  }, [open, chat?.status, chat?.id, load]);

  async function send(text: string, shown = true, chatId?: string) {
    const message = text.trim();
    if (!message || busy) return;
    setError(null);
    setInput('');
    if (inputRef.current) inputRef.current.style.height = '';
    if (shown) setMsgs((m) => [...m, { role: 'user', text: message }]);
    setChat((c) => (c ? { ...c, ui: c.ui.upload?.length ? { upload: c.ui.upload, ...(c.ui.uploadOrder ? { uploadOrder: c.ui.uploadOrder } : {}) } : {} } : c));
    setAck(false);
    setBusy(true);
    scrollDown(true);
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    try {
      const res = await fetch('/api/agent', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chatId: chatId ?? chat?.id, message, locale }), signal: ctrl.signal });
      if (!res.ok) {
        const code = ((await res.json().catch(() => ({}))) as { error?: string }).error ?? 'failed';
        setError(t.errors[code] ?? t.errors.failed);
        return;
      }
      if (res.headers.get('content-type')?.includes('application/json')) { const cid = chatId ?? chat?.id; if (cid) await load(cid); return; } // went to the employee
      const id = res.headers.get('x-chat-id');
      if (id) sessionStorage.setItem(KEY, id);
      const reader = res.body!.getReader();
      const dec = new TextDecoder();
      let acc = '';
      setLive('');
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        acc += dec.decode(value, { stream: true });
        setLive(acc);
      }
      if (id) await load(id);
      if (slot) void loadChats();
    } catch {
      if (!ctrl.signal.aborted) setError(t.errors.failed);
      else if (chat) await load(chat.id);
    } finally {
      setLive(null);
      setBusy(false);
      abortRef.current = null;
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }

  async function upload(kind: string, file: File) {
    if (!chat) return;
    setUploading(kind);
    setError(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('kind', kind);
      // for an existing request the file is saved on it directly; otherwise it joins the request being prepared
      const target = chat.ui.uploadOrder;
      if (target) fd.append('orderId', target.id);
      const up = await fetch('/api/files', { method: 'POST', body: fd });
      const f = (await up.json().catch(() => ({}))) as { id?: string; name?: string };
      if (!up.ok || !f.id) throw new Error('upload');
      if (!target) {
        const at = await fetch('/api/agent/attach', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chatId: chat.id, kind, fileId: f.id }) });
        if (!at.ok) throw new Error('attach');
      } else setOrderUploads((u) => ({ ...u, [`${target.id}:${kind}`]: (u[`${target.id}:${kind}`] ?? 0) + 1 }));
      setMsgs((m) => [...m, { role: 'user', text: `📎 ${f.name}` }]);
      await send(`${t.uploaded(kind, f.name ?? file.name)}${target ? ` (saved on request ${target.orderNo})` : ''}`, false);
    } catch {
      setError(t.uploadFailed);
    } finally {
      setUploading(null);
    }
  }

  /** The clip button: every picked file is uploaded, kept with this chat, and sent in one message the assistant reads at once. */
  async function sendWithFiles() {
    if (!staged.length || busy || uploading) return;
    const text = input.trim();
    setError(null);
    setUploading('attach');
    try {
      let id = chat?.id;
      if (!id) {
        const r = await fetch('/api/agent/chats', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title: text || staged.map((f) => f.name).join('، ') }) });
        const j = (await r.json().catch(() => ({}))) as { id?: string };
        if (!r.ok || !j.id) throw new Error('chat');
        id = j.id;
        sessionStorage.setItem(KEY, id);
      }
      const done: string[] = [];
      const failed: string[] = [];
      for (const file of staged) {
        try {
          const fd = new FormData();
          fd.append('file', file);
          fd.append('kind', 'other');
          const up = await fetch('/api/files', { method: 'POST', body: fd });
          const f = (await up.json().catch(() => ({}))) as { id?: string; name?: string };
          if (!up.ok || !f.id) throw new Error('upload');
          const at = await fetch('/api/agent/attach', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chatId: id, kind: 'auto', fileId: f.id }) });
          if (!at.ok) throw new Error('attach');
          done.push(f.name ?? file.name);
        } catch {
          failed.push(file.name);
        }
      }
      setStaged([]);
      if (failed.length) setError(t.someFailed(failed.join('، ')));
      if (!done.length) { if (text) await send(text, true, id); return; }
      setMsgs((m) => [...m, { role: 'user', text: `${text ? `${text}\n` : ''}📎 ${done.join('، ')}` }]);
      setUploading(null);
      await send(`${text ? `${text}\n` : ''}[upload] attached: ${done.join(', ')}`, false, id);
    } catch {
      setError(t.uploadFailed);
    } finally {
      setUploading(null);
    }
  }

  function pick(list: FileList | null) {
    const files = [...(list ?? [])];
    if (!files.length) return;
    setStaged((s) => {
      const all = [...s, ...files];
      if (all.length > 10) setError(t.tooMany);
      return all.slice(0, 10);
    });
  }

  async function confirm() {
    if (!chat || !ack) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/agent/confirm', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chatId: chat.id, prohibitedAck: true, locale }) });
      if (!res.ok) { setError(((await res.json().catch(() => ({}))) as { error?: string }).error ?? t.errors.failed); return; }
      await load(chat.id);
    } finally {
      setBusy(false);
    }
  }

  async function answerQuote() {
    if (!chat) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/agent/quote', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chatId: chat.id, locale }) });
      if (!res.ok) { setError(((await res.json().catch(() => ({}))) as { error?: string }).error ?? t.errors.failed); return; }
      await load(chat.id);
    } finally {
      setBusy(false);
    }
  }

  async function backToAi() {
    if (!chat) return;
    await fetch('/api/agent/resume', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chatId: chat.id }) });
    await load(chat.id);
  }

  function newChat() {
    abortRef.current?.abort();
    sessionStorage.removeItem(KEY);
    setChat(null); setMsgs([]); setError(null); setView('chat'); setAck(false); scrollDown();
    requestAnimationFrame(() => inputRef.current?.focus());
  }

  const loadChats = useCallback(async () => {
    const res = await fetch('/api/agent/chats').catch(() => null);
    setChats(res?.ok ? ((await res.json()) as { chats: ChatRow[] }).chats : []);
  }, []);
  async function showHistory() {
    setView('history');
    await loadChats();
  }
  function openChat(id: string) {
    sessionStorage.setItem(KEY, id);
    setView('chat');
    scrollDown();
    void load(id);
  }
  // on the page the saved chats are always beside the conversation; ?chat=<id> opens one
  useEffect(() => {
    if (!slot) return;
    void loadChats();
    const id = new URLSearchParams(window.location.search).get('chat');
    if (id && /^[0-9a-f-]{36}$/i.test(id)) openChat(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slot, loadChats]);

  const ui = chat?.ui ?? {};
  const human = chat?.status === 'human';
  const empty = !msgs.length && live === null;

  const q = query.trim().toLowerCase();
  const shown = (chats ?? []).filter((c) => !q || c.title.toLowerCase().includes(q));
  const historyList = (
    chats === null ? <p className="p-3 text-sm text-muted">…</p> : !shown.length ? <p className="p-3 text-sm text-muted">{t.noChats}</p> : (
      <ul className="space-y-1">
        {shown.map((c) => (
          <li key={c.id}>
            <button type="button" onClick={() => openChat(c.id)}
              className={cx('w-full rounded-xs px-3 py-2.5 text-start text-sm transition-colors', c.id === chat?.id ? 'bg-primary text-white' : 'text-ink hover:bg-tint hover:text-primary')}>
              <span dir="auto" className="block truncate">{c.title}</span>
              <span className={cx('text-xs', c.id === chat?.id ? 'text-white/70' : 'text-muted')}>{new Date(c.updatedAt).toLocaleDateString(locale === 'ar' ? 'ar-SA' : locale)}</span>
            </button>
          </li>
        ))}
      </ul>
    )
  );
  const chatBody = (
    <>
              <div className="relative flex min-h-0 flex-1 flex-col">
              <div ref={listRef} onScroll={onScroll} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
              <div ref={contentRef} className={cx('space-y-3 p-3', slot && 'sm:px-6')}
                // On a phone the floating panel covers the whole screen: a portal link opened behind it looked dead.
                onClick={(e) => { const a = (e.target as HTMLElement).closest('a'); if (a && !slot && a.getAttribute('href')?.startsWith('/') && !window.matchMedia('(min-width: 640px)').matches) setOpen(false); }}>
                {empty && (
                  <div className="flex flex-col items-center gap-2 pt-6 text-center">
                    <Face size={84} moving />
                    <p className="text-lg text-ink">{t.hello}</p>
                    <p className="max-w-xs text-sm text-muted">{t.helloSub}</p>
                    <div className="mt-3 flex flex-wrap justify-center gap-2">
                      {t.tips.map((tip) => <button key={tip} type="button" onClick={() => void send(tip)} className="min-h-10 rounded-full border border-line px-3.5 py-2 text-sm text-ink hover:border-primary hover:text-primary">{tip}</button>)}
                    </div>
                  </div>
                )}
                {msgs.map((m, i) => <Fragment key={i}>
                  <Bubble m={m} t={t} />
                  {human && i === (handoverAt ?? msgs.length) - 1 && <div className="rounded-xs bg-tint p-3 text-sm text-ink">
                    {t.human(chat?.ticketNo ?? null)}
                    {!chat?.staffJoined && <button type="button" onClick={() => void backToAi()} className="mt-2 block text-primary underline">{t.backToAi}</button>}
                  </div>}
                </Fragment>)}
                {human && (handoverAt ?? 0) === 0 && <div className="rounded-xs bg-tint p-3 text-sm text-ink">
                    {t.human(chat?.ticketNo ?? null)}
                    {!chat?.staffJoined && <button type="button" onClick={() => void backToAi()} className="mt-2 block text-primary underline">{t.backToAi}</button>}
                  </div>}
                {live ? <Bubble m={{ role: 'assistant', text: live }} t={t} /> : busy && !human && (
                  <p role="status" className="flex items-center gap-2 text-sm text-muted">
                    <Face size={26} moving />{t.thinking}
                    <span aria-hidden className="flex gap-1">{[0, 1, 2].map((i) => <span key={i} className="size-1.5 animate-bounce rounded-full bg-primary/60" style={{ animationDelay: `${i * 150}ms` }} />)}</span>
                  </p>
                )}

                {!human && !!ui.upload?.length && (!chat?.orderId || ui.uploadOrder) && (
                  <div className="flex flex-wrap gap-2">
                    {ui.uploadOrder && <p className="w-full text-xs text-muted">{t.forOrder(ui.uploadOrder.orderNo)}</p>}
                    {ui.upload.map((k) => {
                      const n = ui.uploadOrder ? (orderUploads[`${ui.uploadOrder.id}:${k}`] ?? 0) : (chat?.uploaded?.[k] ?? 0);
                      return (
                        <label key={k} className={cx('inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xs border px-3 py-2 text-sm transition-colors', n ? 'border-success bg-success/5 text-success' : 'border-dashed border-primary text-primary hover:bg-tint', (uploading || busy) && 'pointer-events-none opacity-60')}>
                          <Icon name={n ? 'check' : 'upload'} size={16} />{uploading === k ? t.uploading : (t.upload[k] ?? k)}{n > 0 && <span className="text-xs">({n})</span>}
                          <input type="file" className="sr-only" accept=".pdf,.png,.jpg,.jpeg,.webp,.xls,.xlsx,.csv,.doc,.docx"
                            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void upload(k, f); }} />
                        </label>
                      );
                    })}
                  </div>
                )}

                {!busy && live === null && !human && (
                  <>
                    {!!ui.products?.length && (
                      <div className="grid grid-cols-2 gap-2">
                        {ui.products.map((p) => (
                          <Link key={p.slug} href={`/${locale}/products/${p.slug}`} className="overflow-hidden rounded-xs border border-line hover:border-primary">
                            {p.image ? <img src={p.image} alt="" className="aspect-[4/3] w-full bg-bg object-contain" /> : <div className="aspect-[4/3] bg-bg" />}
                            <span className="block p-2"><span className="block truncate text-sm text-ink">{p.name}</span><span className="line-clamp-2 text-xs text-muted">{p.summary}</span></span>
                          </Link>
                        ))}
                      </div>
                    )}
                    {!!ui.choices?.length && (
                      <div className="flex flex-wrap gap-2">
                        {ui.choices.map((c) => <button key={c} type="button" onClick={() => void send(c)} className="min-h-10 rounded-full border border-primary px-3.5 py-2 text-sm text-primary hover:bg-tint">{c}</button>)}
                      </div>
                    )}
                    {ui.quote && (
                      <div className="rounded-xs border border-primary bg-tint/40 p-3">
                        <p className="mb-2 text-sm text-ink">{t.quoteTitle(ui.quote.orderNo)}</p>
                        <dl className="space-y-1 text-sm">
                          <div className="flex gap-2"><dt className="w-28 shrink-0 text-muted">{t.quoteTotal}</dt><dd className="text-ink" dir="ltr">{ui.quote.total.toLocaleString('en-US', { maximumFractionDigits: 2 })} {ui.quote.currency}</dd></div>
                          {ui.quote.validUntil && <div className="flex gap-2"><dt className="w-28 shrink-0 text-muted">{t.quoteValid}</dt><dd className="text-ink">{ui.quote.validUntil}</dd></div>}
                          {ui.quote.decision === 'reject' && <div className="flex gap-2"><dt className="w-28 shrink-0 text-muted">{t.quoteReason}</dt><dd className="min-w-0 break-words text-ink">{[t.reasons[ui.quote.reason ?? 'other'], ui.quote.details].filter(Boolean).join(' — ')}</dd></div>}
                        </dl>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <button type="button" disabled={busy} onClick={() => void answerQuote()} className={cx('rounded-xs px-4 py-2 text-sm text-white disabled:opacity-40', ui.quote.decision === 'accept' ? 'bg-primary hover:bg-primary-deep' : 'bg-danger hover:opacity-90')}>
                            {busy ? t.confirming : ui.quote.decision === 'accept' ? t.quoteAccept : t.quoteReject}
                          </button>
                          <button type="button" onClick={() => void send(t.edit)} className="rounded-xs border border-line px-4 py-2 text-sm text-ink hover:border-primary">{t.edit}</button>
                        </div>
                      </div>
                    )}
                    {!!ui.confirm?.length && !chat?.orderId && (
                      <div className="rounded-xs border border-primary bg-tint/40 p-3">
                        <p className="mb-2 text-sm text-ink">{t.confirmTitle}</p>
                        <dl className="space-y-1 text-sm">
                          {ui.confirm.map((r) => <div key={r.label} className="flex gap-2"><dt className="w-28 shrink-0 text-muted">{r.label}</dt><dd className="min-w-0 break-words text-ink">{r.value}</dd></div>)}
                        </dl>
                        <label className="mt-3 flex items-start gap-2 text-sm text-ink">
                          <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} className="mt-1" />{t.ack}
                        </label>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <button type="button" disabled={!ack || busy} onClick={() => void confirm()} className="rounded-xs bg-primary px-4 py-2 text-sm text-white hover:bg-primary-deep disabled:opacity-40">{busy ? t.confirming : t.confirm}</button>
                          <button type="button" onClick={() => void send(t.edit)} className="rounded-xs border border-line px-4 py-2 text-sm text-ink hover:border-primary">{t.edit}</button>
                        </div>
                      </div>
                    )}
                  </>
                )}
                {error && <p role="alert" className="rounded-xs bg-danger-tint p-2 text-sm text-accent-text">{error}</p>}
              </div>
              </div>
              {away && (
                <button type="button" onClick={() => scrollDown(true)} aria-label={t.latest} title={t.latest}
                  className="absolute bottom-3 left-1/2 grid size-10 -translate-x-1/2 place-items-center rounded-full border border-line bg-white text-ink shadow-lg hover:text-primary">
                  <Icon name="chevron-down" size={20} />
                </button>
              )}
              </div>

              <form className="border-t border-line p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]" onSubmit={(e) => { e.preventDefault(); void (staged.length ? sendWithFiles() : send(input)); }}>
                {staged.length > 0 && (
                  <ul className="mb-2 flex flex-wrap gap-1.5">
                    {staged.map((f, i) => (
                      <li key={`${f.name}-${i}`} className="inline-flex max-w-full items-center gap-1 rounded-xs border border-line bg-bg py-1 ps-2 pe-1 text-xs text-ink">
                        <span className="truncate" dir="auto">{f.name}</span>
                        <button type="button" aria-label={t.removeFile} title={t.removeFile} disabled={!!uploading} onClick={() => setStaged((s) => s.filter((_, j) => j !== i))}
                          className="grid size-6 shrink-0 place-items-center rounded-xs text-muted hover:text-danger"><Icon name="close" size={14} /></button>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="flex items-end gap-2">
                  {chat?.status !== 'human' && (
                    <label aria-label={t.attach} title={t.attach}
                      className={cx('grid size-11 shrink-0 cursor-pointer place-items-center rounded-xs text-body hover:bg-bg hover:text-primary', (busy || uploading) && 'pointer-events-none opacity-50')}>
                      <svg viewBox="0 0 24 24" className="size-[22px] fill-none stroke-current" strokeWidth={1.5} aria-hidden><path d="M20 11.5l-8.1 8.1a5 5 0 0 1-7.1-7.1l8.5-8.5a3.3 3.3 0 0 1 4.7 4.7l-8.5 8.5a1.7 1.7 0 0 1-2.4-2.4l7.8-7.8" /></svg>
                      <input type="file" multiple className="sr-only" accept=".pdf,.png,.jpg,.jpeg,.webp,.xls,.xlsx,.csv,.doc,.docx,image/*"
                        onChange={(e) => { pick(e.target.files); e.target.value = ''; }} />
                    </label>
                  )}
                  <textarea ref={inputRef} value={input} rows={1} maxLength={4000} placeholder={t.placeholder} enterKeyHint={touch ? 'enter' : 'send'} dir="auto"
                    onChange={(e) => { setInput(e.target.value); const el = e.target; el.style.height = 'auto'; el.style.height = `${Math.min(el.scrollHeight, 160)}px`; }}
                    onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !touch && !e.nativeEvent.isComposing) { e.preventDefault(); void (staged.length ? sendWithFiles() : send(input)); } }}
                    className="max-h-40 min-h-11 flex-1 resize-none rounded-xs border border-line px-3 py-2.5 text-base outline-none focus:border-primary sm:text-sm" />
                  {busy
                    ? <IconButton name="close" label={t.stop} tone="tint" onClick={() => abortRef.current?.abort()} />
                    : <IconButton type="submit" name="send" label={uploading === 'attach' ? t.uploading : t.send} tone="primary" disabled={(!input.trim() && !staged.length) || busy || !!uploading} />}
                </div>
                <p className="mt-1 text-center text-[11px] text-muted">{t.disclaimer}</p>
              </form>
    </>
  );

  if (slot) {
    return createPortal(
      <>
        {/* saved chats beside the conversation on a computer, behind the clock button on a phone */}
        <aside className="hidden w-[280px] shrink-0 flex-col gap-2 p-2 lg:flex">
          <button type="button" onClick={newChat} className="inline-flex items-center justify-center gap-2 rounded-xs bg-accent px-3 py-2.5 text-sm text-white hover:bg-primary"><Icon name="plus" size={16} />{t.newChat}</button>
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t.search} className="rounded-xs border border-line px-3 py-2 text-sm outline-none focus:border-primary" />
          <div className="min-h-0 flex-1 overflow-y-auto">{historyList}</div>
        </aside>
        <div dir={dir} className="flex min-w-0 flex-1 flex-col overflow-hidden border-s border-line bg-white">
          <header className="flex shrink-0 items-center gap-2 border-b border-line px-3 py-2">
            <Face size={32} />
            <h2 className="flex-1 truncate text-base text-ink">{t.name}</h2>
            <span className="lg:hidden"><IconButton name="clock" label={t.history} tone="plain" onClick={() => (view === 'history' ? setView('chat') : void showHistory())} /></span>
            <span className="lg:hidden"><IconButton name="plus" label={t.newChat} tone="plain" onClick={newChat} /></span>
          </header>
          {view === 'history'
            ? <div className="min-h-0 flex-1 overflow-y-auto p-2 lg:hidden">{historyList}</div>
            : <div className="mx-auto flex min-h-0 w-full max-w-3xl flex-1 flex-col">{chatBody}</div>}
        </div>
      </>,
      slot,
    );
  }

  return (
    <>
      {!open && (
        <button type="button" onClick={() => setOpen(true)} aria-label={t.open} title={t.open}
          className="fixed bottom-[92px] end-5 z-20 grid size-14 place-items-center rounded-full border border-line bg-white shadow-lg transition-transform hover:scale-105">
          <Face size={40} />
        </button>
      )}
      {open && (
        <section role="dialog" aria-label={t.name} dir={dir}
          className="fixed inset-x-0 top-0 z-40 flex h-dvh flex-col bg-white shadow-2xl sm:inset-auto sm:h-auto sm:bottom-5 sm:end-5 sm:h-[min(720px,calc(100vh-40px))] sm:w-[420px] sm:rounded-md sm:border sm:border-line">
          <header className="flex items-center gap-2 border-b border-line px-3 py-2">
            <Face size={32} />
            <h2 className="flex-1 truncate text-base text-ink">{t.name}</h2>
            <IconButton name="clock" label={t.history} tone="plain" onClick={() => (view === 'history' ? setView('chat') : void showHistory())} />
            <IconButton name="plus" label={t.newChat} tone="plain" onClick={newChat} />
            <Link href={`/${locale}/assistant${chat ? `?chat=${chat.id}` : ''}`} aria-label={t.openPage} title={t.openPage} onClick={() => setOpen(false)}
              className="inline-flex size-10 items-center justify-center rounded-xs text-body hover:bg-bg hover:text-primary"><Icon name="expand" size={18} /></Link>
            <IconButton name="close" label={t.close} tone="plain" onClick={() => setOpen(false)} />
          </header>
          {view === 'history' ? <div className="flex-1 overflow-y-auto p-2">{historyList}</div> : chatBody}
        </section>
      )}
    </>
  );
}

function Bubble({ m, t }: { m: Msg; t: ReturnType<typeof dict> }) {
  if (m.role === 'user') return <div className="flex justify-end"><p dir="auto" className="max-w-[85%] whitespace-pre-wrap rounded-md rounded-ee-none bg-primary px-3 py-2 text-sm text-white">{m.text}</p></div>;
  if (m.role === 'note') return <div className="rounded-xs border border-success/40 bg-success-tint p-3 text-sm text-ink"><Markdown content={m.text} dir={inferTextDirection(m.text)} /></div>;
  return (
    <div className="max-w-[92%] text-sm text-ink">
      {m.role === 'staff' && <p className="mb-1 text-xs text-accent-text">{m.name ?? t.staff}</p>}
      <div className={cx('rounded-md rounded-es-none px-3 py-2', m.role === 'staff' ? 'bg-accent/10' : 'bg-bg')}><Markdown content={m.text} dir={inferTextDirection(m.text)} /></div>
    </div>
  );
}
