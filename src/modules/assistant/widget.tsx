'use client';
import { screenControls } from './screen';
// Staff AI assistant: a button in the header (AssistantButton) + a full-height chat panel at the far side of the page
// (left in Arabic, right in English, so it never covers the sidebar; full screen on phones).
// AssistantPage is the same assistant on its own page (/staff/assistant): it only marks the place, and AssistantWidget, which
// lives in the layout, draws the conversation there instead of in the panel. So a chat (even a running answer) carries over.
// Talks to POST /api/assistant (plain-text stream, chat id in the x-chat-id header) and reads the employee's
// saved chats from GET /api/assistant/chats[/<id>]. Messages live in component state only.
import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import Link from '@/ui/link';
import { Alert, Button, Icon, IconButton, SectionLabel, cx, inputCls, type IconName } from '@/ui';
import { Face } from './face';
import { dict, type ModDict } from './i18n';
import { Markdown, inferTextDirection } from './markdown';
import { type Mode } from './modes';
import { readStream, type Step } from './steps';
import { ToolSwitches } from './tool-switch';
import { Thinking } from './thinking';

/** steps, startedAt, ms: how this answer was found; only for answers given since the page was opened. */
type Msg = { role: 'user' | 'assistant'; content: string; steps?: Step[]; startedAt?: number; ms?: number };
type ChatRow = { id: string; title: string; updatedAt: string };
type ErrCode = keyof ModDict['errors'];
type GroupKey = keyof ModDict['groups'];

const STATUS_CODE: Record<number, ErrCode> = { 400: 'invalid', 401: 'auth', 429: 'limit', 502: 'busy', 503: 'config' };
const GROUPS: GroupKey[] = ['today', 'yesterday', 'week', 'older'];

// ---------------------------------------------------------------- open / closed (remembered for the tab)
const OPEN_KEY = 'fxl.assistant.open';
let openState: boolean | null = null;
const openListeners = new Set<() => void>();
const openStore = {
  subscribe(cb: () => void) {
    openListeners.add(cb);
    return () => { openListeners.delete(cb); };
  },
  get() {
    if (openState === null) {
      try { openState = sessionStorage.getItem(OPEN_KEY) === '1'; } catch { openState = false; }
    }
    return openState;
  },
  set(v: boolean) {
    openState = v;
    try {
      if (v) sessionStorage.setItem(OPEN_KEY, '1');
      else sessionStorage.removeItem(OPEN_KEY);
    } catch { /* private mode: keep it in memory only */ }
    openListeners.forEach((l) => l());
  },
};

// ---------------------------------------------------------------- the place on the assistant's own page (null = not on it)
let pageSlot: HTMLElement | null = null;
const slotListeners = new Set<() => void>();
const slotStore = {
  subscribe(cb: () => void) {
    slotListeners.add(cb);
    return () => { slotListeners.delete(cb); };
  },
  get: () => pageSlot,
  set(el: HTMLElement | null) {
    pageSlot = el;
    slotListeners.forEach((l) => l());
  },
};

const markPlace = (el: HTMLElement | null) => slotStore.set(el);
export function AssistantPage({ locale }: { locale: string }) {
  return (
    <div ref={markPlace} role="region" aria-label={dict(locale).name}
      className="-mx-4 -my-6 flex h-[calc(100dvh-72px)] min-h-[480px] gap-[5px] bg-white sm:-mx-6 sm:-my-8 lg:-mx-8" />
  );
}

function groupOf(iso: string): GroupKey {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return 'older';
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  const t0 = d.getTime();
  if (ts >= t0) return 'today';
  if (ts >= t0 - 86400000) return 'yesterday';
  if (ts >= t0 - 7 * 86400000) return 'week';
  return 'older';
}

/** Reads the error code of a failed answer: `{ error }` in the body, else from the status. */
async function errorCode(res: Response): Promise<ErrCode> {
  try {
    const j: unknown = await res.json();
    const code = j && typeof j === 'object' && 'error' in j ? (j as { error: unknown }).error : null;
    if (code === 'auth' || code === 'limit' || code === 'quota' || code === 'config' || code === 'busy' || code === 'invalid') return code;
  } catch { /* not JSON */ }
  return STATUS_CODE[res.status] ?? (res.redirected ? 'auth' : 'busy');
}

// ---------------------------------------------------------------- small pieces
function HeadBtn({ icon, label, active, onClick }: { icon: IconName; label: string; active?: boolean; onClick: () => void }) {
  return <IconButton name={icon} label={label} tone={active ? 'primary' : 'tint'} aria-pressed={active} onClick={onClick} className="shrink-0" />;
}

function Note({ children }: { children: ReactNode }) {
  return <p className="px-3 py-6 text-center text-sm text-muted">{children}</p>;
}

const DAY_MS = 86_400_000;
/** "Renews in 5 hours 20 minutes · midnight Saudi time, 5 AM China time". The daily limit starts again at 00:00 Saudi time (21:00 UTC). */
const KSA_MS = 3 * 3_600_000;
function Renewal({ locale, onRenew, line }: { locale: string; onRenew: () => void; line?: boolean }) {
  const t = dict(locale);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(id);
  }, []);
  const day = Math.floor((now + KSA_MS) / DAY_MS);
  const firstDay = useRef(day);
  useEffect(() => {
    if (firstDay.current === day) return;
    firstDay.current = day;
    onRenew();
  }, [day, onRenew]);
  const mins = Math.max(1, Math.ceil(((day + 1) * DAY_MS - KSA_MS - now) / 60_000));
  const en = locale !== 'ar';
  const unit = (n: number, u: 'hour' | 'minute') => new Intl.NumberFormat(en ? 'en' : 'ar-u-nu-latn', { style: 'unit', unit: u, unitDisplay: 'long' }).format(n);
  const parts = [mins >= 60 ? unit(Math.floor(mins / 60), 'hour') : '', mins % 60 ? unit(mins % 60, 'minute') : ''].filter(Boolean);
  if (line) return <span>{t.renewsIn(parts.join(en ? ' ' : ' و'))} · {t.renewsAt}</span>;
  return <><span className="block">{t.renewsIn(parts.join(en ? ' ' : ' و'))}</span><span className="block">{t.renewsAt}</span></>;
}

// ---------------------------------------------------------------- usage chip
/** A small ring with the answers left today, beside the send button. A click opens the details above it. */
function UsageChip({ usage, locale, onRenew }: { usage: { left: number; total: number }; locale: string; onRenew: () => void }) {
  const t = dict(locale);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc); };
  }, [open]);
  const share = usage.total ? Math.max(0, Math.min(1, usage.left / usage.total)) : 0;
  const low = share <= 0.2;
  const r = 7;
  const c = 2 * Math.PI * r;
  return (
    <div ref={box} className="relative shrink-0">
      <button type="button" aria-expanded={open} aria-label={t.left(usage.left)} title={t.left(usage.left)} onClick={() => setOpen(!open)}
        className={cx('inline-flex h-9 items-center gap-1.5 rounded-xs px-2.5 text-[13px] tabular-nums transition-colors', open ? 'bg-tint text-primary' : 'text-body hover:bg-tint hover:text-primary')}>
        <svg aria-hidden="true" viewBox="0 0 18 18" width="18" height="18" className="-rotate-90">
          <circle cx="9" cy="9" r={r} fill="none" stroke="currentColor" strokeOpacity=".18" strokeWidth="2.2" />
          <circle cx="9" cy="9" r={r} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - share)}
            className={low ? 'text-accent' : 'text-primary'} />
        </svg>
        <bdi>{usage.left}</bdi>
      </button>
      {open && (
        <div role="dialog" aria-label={t.usageTitle} className="absolute bottom-full end-0 z-10 mb-2 w-[270px] rounded-xs border border-line bg-white p-4 text-start shadow-lg">
          <p className="text-sm text-ink">{t.usageTitle}</p>
          <p className="mt-3 flex items-baseline justify-between gap-3 text-xs text-body">
            <span>{t.left(usage.left)}</span>
            <bdi dir="ltr" className="tabular-nums text-muted">{usage.left} / {usage.total}</bdi>
          </p>
          <span aria-hidden="true" className="mt-2 block h-[5px] rounded-xs bg-tint"><span className={cx('block h-full rounded-xs', low ? 'bg-accent' : 'bg-primary')} style={{ width: `${share * 100}%` }} /></span>
          <div className="mt-3 border-t border-line pt-3 text-xs leading-relaxed text-muted"><Renewal locale={locale} onRenew={onRenew} /></div>
          <p className="mt-2 text-xs leading-relaxed text-muted">{t.leftHint}</p>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- header button
const NO_STEPS: Step[] = [];
const PANEL_ID = 'fxl-assistant-panel';
const BUTTON_ID = 'fxl-assistant-button';
const INPUT_ID = 'fxl-assistant-input';
const focusSoon = (id: string) => requestAnimationFrame(() => document.getElementById(id)?.focus());

/** Opens / closes the assistant panel. Sits in the staff header; the panel itself is rendered by AssistantWidget. */
export function AssistantButton({ locale }: { locale: string }) {
  const t = dict(locale);
  const open = useSyncExternalStore(openStore.subscribe, openStore.get, () => false);
  const onPage = useSyncExternalStore(slotStore.subscribe, slotStore.get, () => null);
  if (onPage) return null; // already in front of them
  return (
    <button id={BUTTON_ID} type="button" aria-label={t.name} title={t.name}
      aria-expanded={open} aria-controls={open ? PANEL_ID : undefined} aria-haspopup="dialog"
      onClick={() => { openStore.set(!open); if (!open) focusSoon(INPUT_ID); }}
      className={cx('inline-flex h-10 min-w-10 shrink-0 items-center justify-center gap-2 rounded-xs border px-1.5 text-sm transition-colors sm:px-3', open ? 'border-primary bg-tint text-primary' : 'border-line text-ink hover:bg-tint hover:text-primary')}>
      <Face size={26} />
      <span className="hidden whitespace-nowrap sm:block">{t.name}</span>
    </button>
  );
}

// ---------------------------------------------------------------- panel
export function AssistantWidget({ locale, suggestions }: { locale: string; suggestions: string[] }) {
  const t = dict(locale);
  const lang = locale !== 'ar' ? 'en' : 'ar';
  const dir = lang === 'ar' ? 'rtl' : 'ltr';

  const slot = useSyncExternalStore(slotStore.subscribe, slotStore.get, () => null);
  const panelOpen = useSyncExternalStore(openStore.subscribe, openStore.get, () => false) && !slot;
  const open = panelOpen || !!slot;
  const [view, setView] = useState<'chat' | 'history'>('chat');
  const [chatId, setChatId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState('');
  const [mode, setMode] = useState<Mode | null>(null); // the tool switched on under the message box
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadingChat, setLoadingChat] = useState(false);
  const [chats, setChats] = useState<ChatRow[]>([]);
  const [chatsState, setChatsState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [query, setQuery] = useState('');
  const [usage, setUsage] = useState<{ left: number; total: number } | null>(null); // answers left today; null = not known

  const inputRef = useRef<HTMLTextAreaElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const runRef = useRef(0); // bumps whenever the open chat changes, so a late stream cannot write into another chat
  const stickRef = useRef(true); // keep the list pinned to the newest text unless the employee scrolled up

  const focusInput = () => requestAnimationFrame(() => inputRef.current?.focus());

  function close() {
    openStore.set(false);
    focusSoon(BUTTON_ID);
  }

  useEffect(() => {
    if (!panelOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      openStore.set(false);
      focusSoon(BUTTON_ID);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [panelOpen]);

  /** Reads how many answers are left today. A failed read keeps the last number. */
  const loadUsage = useCallback(async (fresh: boolean) => {
    try {
      const res = await fetch(`/api/assistant/usage${fresh ? '?fresh=1' : ''}`, { headers: { accept: 'application/json' } });
      if (!res.ok) return;
      const u = ((await res.json()) as { usage?: { left?: unknown; total?: unknown } | null }).usage;
      setUsage(u && typeof u.left === 'number' && typeof u.total === 'number' ? { left: u.left, total: u.total } : null);
    } catch { /* offline: nothing to show */ }
  }, []);
  useEffect(() => {
    if (!open) return;
    const now = setTimeout(() => void loadUsage(false), 0);
    const tick = setInterval(() => void loadUsage(false), 5 * 60_000); // it renews at midnight Saudi time
    return () => { clearTimeout(now); clearInterval(tick); };
  }, [open, loadUsage]);

  useEffect(() => () => abortRef.current?.abort(), []);

  // Auto-growing composer.
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  }, [input, open, slot, view]);

  useLayoutEffect(() => {
    const el = listRef.current;
    if (el && stickRef.current) el.scrollTop = el.scrollHeight;
  }, [messages, open, slot, view, loadingChat]);

  /** Leaves the current chat: stops any running answer and makes its late chunks harmless. */
  function resetRun() {
    runRef.current++;
    abortRef.current?.abort();
    abortRef.current = null;
    setStreaming(false);
    setError(null);
    stickRef.current = true;
  }

  function newChat() {
    resetRun();
    setChatId(null);
    setMessages([]);
    setLoadingChat(false);
    setView('chat');
    focusInput();
  }

  /** `quiet` keeps the list on screen while it is read again. */
  async function loadChats(quiet = false) {
    if (!quiet) setChatsState('loading');
    try {
      const res = await fetch('/api/assistant/chats', { headers: { accept: 'application/json' } });
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as { chats?: unknown };
      const rows = Array.isArray(data.chats) ? (data.chats as Partial<ChatRow>[]) : [];
      setChats(rows.filter((c): c is ChatRow => typeof c?.id === 'string').map((c) => ({ id: c.id, title: typeof c.title === 'string' ? c.title : '', updatedAt: String(c.updatedAt ?? '') })));
      setChatsState('ready');
    } catch {
      if (!quiet) setChatsState('error');
    }
  }

  function toggleHistory() {
    if (view === 'history') { setView('chat'); focusInput(); return; }
    setView('history');
    setQuery('');
    void loadChats();
  }

  async function openChat(id: string) {
    resetRun();
    const run = runRef.current;
    setView('chat');
    setLoadingChat(true);
    try {
      const res = await fetch(`/api/assistant/chats/${encodeURIComponent(id)}`, { headers: { accept: 'application/json' } });
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as { messages?: unknown };
      if (runRef.current !== run) return;
      const rows = Array.isArray(data.messages) ? (data.messages as Partial<Msg>[]) : [];
      setMessages(rows.filter((m): m is Msg => (m?.role === 'user' || m?.role === 'assistant') && typeof m.content === 'string'));
      setChatId(id);
      focusInput();
    } catch {
      if (runRef.current === run) setError(t.errors.chat);
    } finally {
      if (runRef.current === run) setLoadingChat(false);
    }
  }

  // On its own page: the list of chats is always there, and the address names the open chat so a refresh brings it back.
  const enteredPage = useRef(false);
  const enterPage = useEffectEvent(() => {
    openStore.set(false);
    setView('chat');
    void loadChats();
    const id = new URLSearchParams(window.location.search).get('chat');
    if (id && id !== chatId && !messages.length) void openChat(id);
    enteredPage.current = true;
    focusInput();
  });
  useEffect(() => {
    if (!slot) return;
    const now = setTimeout(enterPage, 0);
    return () => { clearTimeout(now); enteredPage.current = false; };
  }, [slot]);
  useEffect(() => {
    if (!slot || !enteredPage.current || loadingChat) return;
    window.history.replaceState(window.history.state, '', window.location.pathname + (chatId ? `?chat=${chatId}` : ''));
  }, [slot, chatId, loadingChat]);

  const out = usage?.left === 0;
  const renewed = useCallback(() => void loadUsage(true), [loadUsage]);

  async function send(override?: string) {
    const text = (override ?? input).trim();
    if (!text || streaming || loadingChat || out) return;
    const run = ++runRef.current;
    const startedAt = Date.now();
    const ac = new AbortController();
    abortRef.current = ac;
    stickRef.current = true;
    setError(null);
    setInput('');
    setMessages((ms) => [...ms, { role: 'user', content: text }, { role: 'assistant', content: '', startedAt }]);
    setStreaming(true);

    let acc = '';
    let tookMs: number | undefined;
    const dropEmptyBubble = () => setMessages((ms) => {
      const last = ms[ms.length - 1];
      return last?.role === 'assistant' && !last.content.trim() ? ms.slice(0, -1) : ms;
    });
    try {
      const res = await fetch('/api/assistant', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ...(chatId ? { chatId } : {}), message: text, locale: lang, steps: true, controls: screenControls(), ...(mode ? { mode } : {}), page: window.location.pathname.replace(/^\/(ar|en)(?=\/)/, '') }),
        signal: ac.signal,
      });
      if (!res.ok || !res.body || !(res.headers.get('content-type') ?? '').startsWith('text/plain')) throw await errorCode(res);
      const id = res.headers.get('x-chat-id');
      if (id && runRef.current === run) setChatId(id);
      if (slot) void loadChats(true);

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      const show = () => {
        if (runRef.current !== run) return;
        const { text: content, steps } = readStream(acc);
        if (content.trim()) tookMs ??= Date.now() - startedAt;
        setMessages((ms) => {
          const i = ms.length - 1;
          if (i < 0 || ms[i].role !== 'assistant') return ms;
          const next = ms.slice();
          next[i] = { role: 'assistant', content, steps, startedAt, ms: tookMs };
          return next;
        });
      };
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        acc += decoder.decode(value, { stream: true });
        show();
      }
      acc += decoder.decode();
      show();
      if (!readStream(acc).text.trim()) throw 'busy' satisfies ErrCode;
    } catch (e) {
      if (runRef.current !== run) return; // the employee moved to another chat
      dropEmptyBubble();
      // Stopped by the employee: keep whatever was written so far, no error.
      if (!ac.signal.aborted) setError(t.errors[typeof e === 'string' && e in t.errors ? (e as ErrCode) : 'network']);
    } finally {
      if (runRef.current === run) {
        setStreaming(false);
        abortRef.current = null;
      }
      void loadUsage(true);
    }
  }

  const grouped = useMemo(() => {
    const q = query.trim().toLowerCase();
    const buckets: Record<GroupKey, ChatRow[]> = { today: [], yesterday: [], week: [], older: [] };
    for (const c of chats) if (!q || c.title.toLowerCase().includes(q)) buckets[groupOf(c.updatedAt)].push(c);
    return buckets;
  }, [chats, query]);
  const shown = GROUPS.reduce((n, g) => n + grouped[g].length, 0);

  const hero = messages.length === 0;
  const tips = mode ? t.modes[mode].tips : suggestions;

  const historyBody = (
            <div className="flex min-h-0 flex-1 flex-col">
              <div className="shrink-0 p-4 pb-3">
                <div className="relative">
                  <Icon name="search" size={18} className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-muted" />
                  <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t.searchPlaceholder} aria-label={t.searchPlaceholder}
                    className={cx(inputCls, !slot && 'bg-white', 'ps-11 text-base sm:text-[15px]')} />
                </div>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4">
                {chatsState === 'loading' || chatsState === 'idle' ? <Note>{t.loading}</Note>
                  : chatsState === 'error' ? (
                    <Note>
                      {t.errors.history}{' '}
                      <button type="button" onClick={() => void loadChats()} className="text-primary underline underline-offset-2 hover:text-accent-text">{t.retry}</button>
                    </Note>
                  )
                  : chats.length === 0 ? <Note>{t.noChats}</Note>
                  : shown === 0 ? <Note>{t.noResults}</Note>
                  : GROUPS.map((g) => grouped[g].length > 0 && (
                    <div key={g} className="mb-5 last:mb-0">
                      <SectionLabel className="mb-2.5">{t.groups[g]}</SectionLabel>
                      <ul className="flex flex-col gap-[3px]">
                        {grouped[g].map((c) => (
                          <li key={c.id}>
                            <button type="button" dir="auto" onClick={() => void openChat(c.id)} aria-current={c.id === chatId ? 'true' : undefined}
                              className={cx('block w-full truncate rounded-xs px-4 py-3 text-start text-sm transition-colors', c.id !== chatId && (slot ? 'bg-bg' : 'bg-white'), c.id === chatId ? 'bg-primary text-white' : 'text-ink hover:bg-tint hover:text-primary')}>
                              {c.title.trim() || t.untitled}
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
              </div>
            </div>
  );

  const chatBody = (
            <>
              {loadingChat ? (
                <div className="grid min-h-0 flex-1 place-items-center"><Note>{t.loading}</Note></div>
              ) : hero ? (
                <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain p-4">
                  <div className={cx('mx-auto flex w-full flex-col gap-5', slot && 'my-auto max-w-2xl')}>
                  <div className="flex flex-col items-center px-5 pb-3 pt-6">
                    <Face size={148} moving />
                    <h3 className="mt-5 text-center text-2xl text-ink">{t.heroTitle}</h3>
                    <p className="mt-2 text-center text-sm leading-relaxed text-body">{t.heroSub}</p>
                  </div>
                  {tips.length > 0 && (
                    <div>
                      <SectionLabel className="mb-3">{t.suggested}</SectionLabel>
                      <ul className="flex flex-col gap-[3px]">
                        {tips.map((s) => (
                          <li key={s}>
                            <button type="button" disabled={streaming || out} onClick={() => void send(s)}
                              className="group flex w-full items-stretch gap-[3px] text-start text-sm text-ink disabled:opacity-50">
                              <span className="flex min-h-12 min-w-0 flex-1 items-center rounded-xs bg-white px-4 py-2.5 leading-relaxed transition-colors group-hover:bg-tint group-hover:text-primary"><bdi>{s}</bdi></span>
                              <span className="grid w-12 shrink-0 place-items-center rounded-xs bg-white text-primary transition-colors group-hover:bg-primary group-hover:text-white"><Icon name="arrow-up-right" size={16} className="rtl:-scale-x-100" /></span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
                </div>
              ) : (
                <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4"
                  // on a phone the panel covers the page: a link inside an answer closes it, so the page it opened is seen
                  onClick={(e) => { if (!slot && window.innerWidth < 640 && (e.target as HTMLElement).closest('a[href*="/staff/"]')) close(); }}
                  onScroll={(e) => { const el = e.currentTarget; stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 64; }}>
                  <div className={cx('mx-auto w-full space-y-6', slot && 'max-w-3xl')}>
                  {messages.map((m, i) => {
                    const live = streaming && i === messages.length - 1;
                    const textDir = m.content.trim() ? inferTextDirection(m.content) : dir;
                    return (
                      <div key={i} className={cx('flex', m.role === 'user' ? 'justify-end' : 'justify-start')}>
                        {m.role === 'user' ? (
                          <div dir={textDir} className="max-w-[85%] whitespace-pre-wrap break-words rounded-xs bg-primary px-4 py-3 text-sm leading-relaxed text-white">{m.content}</div>
                        ) : (
                          <div className="flex w-full min-w-0 items-start gap-3">
                            <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-xs bg-white"><Face size={28} moving={live} /></span>
                            <div className="min-w-0 flex-1 space-y-1.5">
                              <Thinking locale={lang} steps={m.steps ?? NO_STEPS} working={live && !m.content.trim()} startedAt={m.startedAt} ms={m.ms} />
                              {m.content.trim() && <Markdown content={m.content} dir={textDir} />}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                  </div>
                </div>
              )}

              {error && (
                <div className={cx('mx-auto flex w-full shrink-0 items-stretch gap-[3px] px-4 pb-3', slot && 'max-w-[800px]')}>
                  <div className="min-w-0 flex-1"><Alert>{error}</Alert></div>
                  <IconButton name="close" label={t.dismiss} onClick={() => setError(null)} className="h-auto shrink-0 bg-danger-tint text-accent-text" />
                </div>
              )}

              <div className="shrink-0 border-t border-line bg-white p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
                <div className={cx('mx-auto w-full', slot && 'max-w-3xl')}>
                {out ? <Alert tone="warning" title={t.outTitle}><Renewal locale={lang} onRenew={renewed} /></Alert> : (
                  <div className="rounded-xs bg-bg transition-shadow focus-within:ring-2 focus-within:ring-primary/25">
                    <textarea id={INPUT_ID} ref={inputRef} rows={1} value={input} dir="auto" placeholder={mode ? t.modes[mode].ask : t.placeholder} aria-label={t.placeholder} enterKeyHint="send"
                      onChange={(e) => setInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(); }
                      }}
                      className="block max-h-[160px] min-h-12 w-full resize-none bg-transparent px-4 pb-1 pt-3 text-base leading-6 text-ink outline-none placeholder:text-muted sm:text-[15px]" />
                    <div className="flex items-center gap-2 p-2 pt-1">
                      <div className="min-w-0 flex-1"><ToolSwitches value={mode} label={t.tools} names={t.modes} onChange={(m) => { setMode(m); focusInput(); }} /></div>
                      {usage && <UsageChip usage={usage} locale={lang} onRenew={renewed} />}
                      <button type="button" aria-label={streaming ? t.stop : t.send} title={streaming ? t.stop : t.send} disabled={!streaming && (!input.trim() || loadingChat)}
                        onClick={() => (streaming ? abortRef.current?.abort() : void send())}
                        className={cx('grid size-9 shrink-0 place-items-center rounded-xs text-white transition-colors disabled:opacity-40', streaming ? 'bg-primary hover:bg-primary-deep' : 'bg-accent hover:bg-primary')}>
                        {streaming ? <span aria-hidden="true" className="size-3 rounded-xs bg-current" /> : <Icon name="send" size={16} />}
                      </button>
                    </div>
                  </div>
                )}
                </div>
              </div>
            </>
  );

  if (slot) {
    return createPortal(
      <>
        {/* saved chats: beside the conversation on a computer, behind the clock button on a phone */}
        <aside className="hidden w-[300px] shrink-0 flex-col lg:flex">
          {historyBody}
          <div className="shrink-0 p-4 pt-3"><Button type="button" size="sm" icon="plus" full onClick={newChat}>{t.newChat}</Button></div>
        </aside>
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-xs bg-bg">
          <header className="flex shrink-0 items-center gap-1.5 border-b border-line bg-white px-4 py-3 lg:hidden">
            <h2 className="min-w-0 flex-1 truncate text-lg text-ink">{t.name}</h2>
            <HeadBtn icon="plus" label={t.newChat} onClick={newChat} />
            <HeadBtn icon="clock" label={view === 'history' ? t.backToChat : t.history} active={view === 'history'} onClick={toggleHistory} />
          </header>
          <div className={cx('min-h-0 flex-1 flex-col lg:hidden', view === 'history' ? 'flex' : 'hidden')}>{historyBody}</div>
          <div className={cx('min-h-0 flex-1 flex-col lg:flex', view === 'history' ? 'hidden' : 'flex')}>{chatBody}</div>
        </div>
      </>,
      slot,
    );
  }

  return (
    <>
      {panelOpen && (
        <section id={PANEL_ID} role="dialog" aria-label={t.name} dir={dir} lang={lang}
          className="fixed inset-0 z-[60] flex flex-col overflow-hidden bg-bg sm:start-auto sm:end-0 sm:w-[440px] sm:border-s sm:border-line sm:shadow-xl">
          <header className="flex shrink-0 items-center gap-1.5 border-b border-line bg-white px-4 py-3">
            {hero && <span className="hidden shrink-0 sm:block"><Face size={36} /></span>}
            <h2 className="ms-1.5 min-w-0 flex-1 truncate text-lg text-ink">{t.name}</h2>
            <HeadBtn icon="plus" label={t.newChat} onClick={newChat} />
            <HeadBtn icon="clock" label={view === 'history' ? t.backToChat : t.history} active={view === 'history'} onClick={toggleHistory} />
            <Link href={`/${lang}/staff/assistant${chatId ? `?chat=${chatId}` : ''}`} aria-label={t.openPage} title={t.openPage}
              className="inline-flex size-10 shrink-0 items-center justify-center rounded-xs bg-bg text-primary transition-colors hover:bg-tint"><Icon name="expand" size={18} /></Link>
            <HeadBtn icon="close" label={t.close} onClick={close} />
          </header>

          {view === 'history' ? historyBody : chatBody}
        </section>
      )}
    </>
  );
}
