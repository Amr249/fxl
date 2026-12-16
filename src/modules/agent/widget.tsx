'use client';
// The customer agent in the portal: a round button above the WhatsApp button, and a chat panel (full screen on phones).
// Talks to POST /api/agent (plain-text stream, chat id in x-chat-id) and reads a conversation from GET /api/agent/chats/<id>,
// which also gives the buttons to show under the last answer (choices, uploads, product cards, the confirm card).
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from '@/ui/link';
import { Icon, IconButton, cx } from '@/ui';
import { Face } from '@/modules/assistant/face';
import { Markdown, inferTextDirection } from '@/modules/assistant/markdown';
import { dict } from './i18n';

type Msg = { role: 'user' | 'assistant' | 'note' | 'staff'; text: string; name?: string | null };
type Ui = { choices?: string[]; upload?: string[]; products?: { slug: string; name: string; summary: string; image: string | null; category: string }[]; confirm?: { label: string; value: string }[] };
type ChatState = { id: string; status: string; ui: Ui; orderId: string | null; orderNo: string | null; ticketNo: string | null };
type ChatRow = { id: string; title: string; status: string; updatedAt: string };

const KEY = 'fxl.agent.chat';

export function AgentWidget({ locale }: { locale: string }) {
  const t = dict(locale);
  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<'chat' | 'history'>('chat');
  const [chat, setChat] = useState<ChatState | null>(null);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [live, setLive] = useState<string | null>(null); // the answer being written
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [chats, setChats] = useState<ChatRow[] | null>(null);
  const [ack, setAck] = useState(false);
  const [uploading, setUploading] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const scrollDown = () => requestAnimationFrame(() => { const el = listRef.current; if (el) el.scrollTop = el.scrollHeight; });

  /** Reads a conversation from the server (messages, buttons, status). */
  const load = useCallback(async (id: string) => {
    const res = await fetch(`/api/agent/chats/${id}`, { headers: { accept: 'application/json' } }).catch(() => null);
    if (!res?.ok) { if (res?.status === 404) { sessionStorage.removeItem(KEY); setChat(null); setMsgs([]); } return; }
    const j = (await res.json()) as { chat: ChatState; messages: { role: Msg['role']; text: string }[]; staff: { author: string; name: string | null; body: string }[] };
    setChat(j.chat);
    setMsgs([...j.messages, ...j.staff.map((m) => ({ role: m.author === 'staff' ? 'staff' as const : 'user' as const, text: m.body, name: m.name }))]);
    scrollDown();
  }, []);

  // reopen the conversation of this tab
  useEffect(() => {
    const id = sessionStorage.getItem(KEY);
    if (id) void load(id);
  }, [load]);
  useEffect(() => { if (open) { scrollDown(); requestAnimationFrame(() => inputRef.current?.focus()); } }, [open]);
  // with an employee: their replies arrive while the chat is open
  useEffect(() => {
    if (!open || chat?.status !== 'human') return;
    const tick = setInterval(() => void load(chat.id), 10_000);
    return () => clearInterval(tick);
  }, [open, chat?.status, chat?.id, load]);

  async function send(text: string, shown = true) {
    const message = text.trim();
    if (!message || busy) return;
    setError(null);
    setInput('');
    if (shown) setMsgs((m) => [...m, { role: 'user', text: message }]);
    setChat((c) => (c ? { ...c, ui: {} } : c));
    setAck(false);
    setBusy(true);
    scrollDown();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    try {
      const res = await fetch('/api/agent', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chatId: chat?.id, message, locale }), signal: ctrl.signal });
      if (!res.ok) {
        const code = ((await res.json().catch(() => ({}))) as { error?: string }).error ?? 'failed';
        setError(t.errors[code] ?? t.errors.failed);
        return;
      }
      if (res.headers.get('content-type')?.includes('application/json')) { if (chat) await load(chat.id); return; } // went to the employee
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
        scrollDown();
      }
      if (id) await load(id);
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
      const up = await fetch('/api/files', { method: 'POST', body: fd });
      const f = (await up.json().catch(() => ({}))) as { id?: string; name?: string };
      if (!up.ok || !f.id) throw new Error('upload');
      const at = await fetch('/api/agent/attach', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chatId: chat.id, kind, fileId: f.id }) });
      if (!at.ok) throw new Error('attach');
      setMsgs((m) => [...m, { role: 'user', text: `📎 ${f.name}` }]);
      await send(t.uploaded(kind, f.name ?? file.name), false);
    } catch {
      setError(t.uploadFailed);
    } finally {
      setUploading(null);
    }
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

  async function backToAi() {
    if (!chat) return;
    await fetch('/api/agent/resume', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chatId: chat.id }) });
    await load(chat.id);
  }

  function newChat() {
    abortRef.current?.abort();
    sessionStorage.removeItem(KEY);
    setChat(null); setMsgs([]); setError(null); setView('chat'); setAck(false);
    requestAnimationFrame(() => inputRef.current?.focus());
  }

  async function showHistory() {
    setView('history');
    const res = await fetch('/api/agent/chats').catch(() => null);
    setChats(res?.ok ? ((await res.json()) as { chats: ChatRow[] }).chats : []);
  }

  const ui = chat?.ui ?? {};
  const human = chat?.status === 'human';
  const empty = !msgs.length && live === null;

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
          className="fixed inset-0 z-40 flex flex-col bg-white shadow-2xl sm:inset-auto sm:bottom-5 sm:end-5 sm:h-[min(720px,calc(100vh-40px))] sm:w-[420px] sm:rounded-md sm:border sm:border-line">
          <header className="flex items-center gap-2 border-b border-line px-3 py-2">
            <Face size={32} />
            <h2 className="flex-1 truncate text-base text-ink">{t.name}</h2>
            <IconButton name="clock" label={t.history} tone="plain" onClick={() => void showHistory()} />
            <IconButton name="plus" label={t.newChat} tone="plain" onClick={newChat} />
            <IconButton name="close" label={t.close} tone="plain" onClick={() => setOpen(false)} />
          </header>

          {view === 'history' ? (
            <div className="flex-1 overflow-y-auto p-3">
              <button type="button" onClick={() => setView('chat')} className="mb-2 text-sm text-primary">{t.back}</button>
              {chats === null ? <p className="text-sm text-muted">…</p> : !chats.length ? <p className="text-sm text-muted">{t.noChats}</p> : (
                <ul className="divide-y divide-line">
                  {chats.map((c) => (
                    <li key={c.id}>
                      <button type="button" className="w-full py-2.5 text-start text-sm text-ink hover:text-primary"
                        onClick={() => { sessionStorage.setItem(KEY, c.id); setView('chat'); void load(c.id); }}>
                        <span className="block truncate">{c.title}</span>
                        <span className="text-xs text-muted">{new Date(c.updatedAt).toLocaleDateString(locale === 'ar' ? 'ar-SA' : locale)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : (
            <>
              <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto p-3">
                {empty && (
                  <div className="flex flex-col items-center gap-2 pt-6 text-center">
                    <Face size={84} moving />
                    <p className="text-lg text-ink">{t.hello}</p>
                    <p className="max-w-xs text-sm text-muted">{t.helloSub}</p>
                    <div className="mt-3 flex flex-wrap justify-center gap-2">
                      {t.tips.map((tip) => <button key={tip} type="button" onClick={() => void send(tip)} className="rounded-full border border-line px-3 py-1.5 text-sm text-ink hover:border-primary hover:text-primary">{tip}</button>)}
                    </div>
                  </div>
                )}
                {msgs.map((m, i) => <Bubble key={i} m={m} t={t} />)}
                {live !== null && (live ? <Bubble m={{ role: 'assistant', text: live }} t={t} /> : <p className="flex items-center gap-2 text-sm text-muted"><Face size={22} moving />{t.thinking}</p>)}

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
                        {ui.choices.map((c) => <button key={c} type="button" onClick={() => void send(c)} className="rounded-full border border-primary px-3 py-1.5 text-sm text-primary hover:bg-tint">{c}</button>)}
                      </div>
                    )}
                    {!!ui.upload?.length && (
                      <div className="flex flex-wrap gap-2">
                        {ui.upload.map((k) => (
                          <label key={k} className={cx('inline-flex cursor-pointer items-center gap-2 rounded-xs border border-dashed border-primary px-3 py-2 text-sm text-primary hover:bg-tint', uploading && 'pointer-events-none opacity-60')}>
                            <Icon name="upload" size={16} />{uploading === k ? t.uploading : (t.upload[k] ?? k)}
                            <input type="file" className="sr-only" accept=".pdf,.png,.jpg,.jpeg,.webp,.xls,.xlsx,.csv,.doc,.docx"
                              onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void upload(k, f); }} />
                          </label>
                        ))}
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
                {human && (
                  <div className="rounded-xs bg-tint p-3 text-sm text-ink">
                    {t.human(chat?.ticketNo ?? null)}
                    <button type="button" onClick={() => void backToAi()} className="mt-2 block text-primary underline">{t.backToAi}</button>
                  </div>
                )}
                {error && <p role="alert" className="rounded-xs bg-danger-tint p-2 text-sm text-accent-text">{error}</p>}
              </div>

              <form className="border-t border-line p-2" onSubmit={(e) => { e.preventDefault(); void send(input); }}>
                <div className="flex items-end gap-2">
                  <textarea ref={inputRef} value={input} onChange={(e) => setInput(e.target.value)} rows={1} maxLength={4000} placeholder={t.placeholder}
                    onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(input); } }}
                    className="max-h-32 min-h-10 flex-1 resize-none rounded-xs border border-line px-3 py-2 text-sm outline-none focus:border-primary" />
                  {busy && live !== null
                    ? <IconButton name="close" label={t.stop} tone="tint" onClick={() => abortRef.current?.abort()} />
                    : <IconButton type="submit" name="send" label={t.send} tone="primary" disabled={!input.trim() || busy} />}
                </div>
                <p className="mt-1 text-center text-[11px] text-muted">{t.disclaimer}</p>
              </form>
            </>
          )}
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
