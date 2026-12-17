'use client';

import { useEffect, useRef, useState, type ComponentProps } from 'react';
import { Icon } from './index';

/**
 * Feedback after every action, bottom-left of the screen: "saved", "done", or what went wrong.
 * `useFormAction` and `ActionForm` call `toast()` for every form in the portal and the staff console,
 * so a new form gets it without any extra code.
 */
type Kind = 'success' | 'error';
type Item = { id: number; kind: Kind; text: string; href?: string };
const EVENT = 'fxl:toast';

const fallback = (kind: Kind) => {
  const l = window.location.pathname.slice(1, 3);
  if (kind === 'success') return l === 'zh' ? '操作成功。' : l === 'en' ? 'Done successfully.' : 'تمت العملية بنجاح.';
  return l === 'zh' ? '出现问题，请重试。' : l === 'en' ? 'Something went wrong. Please try again.' : 'تعذّر تنفيذ العملية. حاول مرة أخرى.';
};

/** Shows a message; with no text, a general "done" or "failed" in the page's language. `href`: the message is a link (a new notification) and stays longer. */
export function toast(kind: Kind, text?: string, href?: string) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(EVENT, { detail: { kind, text: text || fallback(kind), href } }));
}

/** Mounted once in the root layout, so a message survives the move to the next page. */
export function Toaster() {
  const [items, setItems] = useState<Item[]>([]);
  const seq = useRef(0);
  useEffect(() => {
    const on = (e: Event) => {
      const { kind, text, href } = (e as CustomEvent<{ kind: Kind; text: string; href?: string }>).detail;
      const id = ++seq.current;
      // the same message again replaces the one on screen instead of stacking
      setItems((list) => [...list.filter((i) => !(i.kind === kind && i.text === text)), { id, kind, text, href }].slice(-4));
      setTimeout(() => setItems((list) => list.filter((i) => i.id !== id)), href ? 15000 : kind === 'error' ? 8000 : 4000);
    };
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);
  const en = typeof window !== 'undefined' && /^\/(en|zh)(\/|$)/.test(window.location.pathname);
  return (
    <div aria-live="polite" className="pointer-events-none fixed bottom-4 left-4 z-[100] flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2 print:hidden">
      {items.map((i) => (
        <div key={i.id} role={i.kind === 'error' ? 'alert' : 'status'} className="pointer-events-auto flex items-start gap-3 rounded-xs border border-line bg-white px-4 py-3 text-sm leading-relaxed text-ink shadow-lg">
          <Icon name={i.kind === 'error' ? 'error' : 'success'} size={20} className={i.kind === 'error' ? 'mt-0.5 shrink-0 text-accent-text' : 'mt-0.5 shrink-0 text-success'} />
          {i.href
            ? <a href={i.href} className="min-w-0 flex-1 break-words underline-offset-2 hover:text-primary hover:underline" onClick={() => setItems((list) => list.filter((x) => x.id !== i.id))}>{i.text}</a>
            : <p className="min-w-0 flex-1 break-words">{i.text}</p>}
          <button type="button" onClick={() => setItems((list) => list.filter((x) => x.id !== i.id))} aria-label={en ? 'Close' : 'إغلاق'} className="shrink-0 text-muted hover:text-ink">
            <Icon name="close" size={16} />
          </button>
        </div>
      ))}
    </div>
  );
}

export type ActionResult = { ok?: string; error?: string } | void;

/**
 * A plain button form (block, delete, mark done…) that reports its result.
 * The action returns `{ error }` when it refuses, `{ ok }` for a specific message, or nothing for a general "done".
 */
export function ActionForm({ action, children, ...p }: Omit<ComponentProps<'form'>, 'action'> & { action: (fd: FormData) => Promise<ActionResult> }) {
  return (
    <form
      {...p}
      action={async (fd: FormData) => {
        let r: ActionResult;
        try {
          r = await action(fd);
        } catch (e) {
          // a redirect is thrown through here: the action worked
          if (String((e as { digest?: string })?.digest ?? '').startsWith('NEXT_REDIRECT')) { toast('success'); throw e; }
          toast('error');
          return;
        }
        if (r && r.error) toast('error', r.error);
        else toast('success', (r && r.ok) || undefined);
      }}
    >
      {children}
    </form>
  );
}
