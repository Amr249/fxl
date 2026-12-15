'use client';

import { useRef, useState, type ReactNode } from 'react';
import { Icon } from './icons';
import { LiveFilter } from './live-filter';

const box = 'w-full h-12 rounded-xs border border-transparent bg-bg ps-11 pe-11 text-[15px] text-ink placeholder:text-muted transition-colors focus:border-primary focus:bg-white focus:outline-none [&::-webkit-search-cancel-button]:hidden';

/**
 * The search field of every list: a magnifier, the box (name="q", at most 80 characters) and a clear button.
 * It goes first in the page's filter row, inside a LiveFilter or a plain GET form; clearing submits that form.
 * `placeholder` says what can be searched and is also the accessible name. No other text.
 */
export function SearchInput({ q, placeholder, clearLabel, name = 'q', className }: { q?: string; placeholder: string; clearLabel: string; name?: string; className?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [has, setHas] = useState(!!q);
  const clear = () => {
    const el = input.current;
    if (!el) return;
    el.value = '';
    setHas(false);
    el.form?.requestSubmit();
    el.focus();
  };
  return (
    <span className={['relative block min-w-0', className].filter(Boolean).join(' ')}>
      <Icon name="search" size={18} className="pointer-events-none absolute top-1/2 -translate-y-1/2 text-muted [inset-inline-start:14px]" />
      <input ref={input} type="search" name={name} defaultValue={q ?? ''} maxLength={80} placeholder={placeholder} aria-label={placeholder}
        autoComplete="off" enterKeyHint="search" className={box} onInput={(e) => setHas(!!e.currentTarget.value)} />
      {has && (
        <button type="button" onClick={clear} aria-label={clearLabel} title={clearLabel}
          className="absolute top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-xs text-muted hover:bg-tint hover:text-primary [inset-inline-end:8px]">
          <Icon name="close" size={16} />
        </button>
      )}
    </span>
  );
}

/** The same field for a tick list that is already in the browser: typing filters at once and ticks are kept. */
export function LocalSearch({ value, onChange, placeholder, className }: { value: string; onChange: (v: string) => void; placeholder: string; className?: string }) {
  return (
    <span className={['relative block min-w-0', className].filter(Boolean).join(' ')}>
      <Icon name="search" size={18} className="pointer-events-none absolute top-1/2 -translate-y-1/2 text-muted [inset-inline-start:14px]" />
      <input type="search" value={value} maxLength={80} placeholder={placeholder} aria-label={placeholder} autoComplete="off" className={box}
        onChange={(e) => onChange(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }} />
    </span>
  );
}

/**
 * A list's search box on its own: above the table, inside its card, full width on phones. The list updates shortly
 * after typing stops. `keep` are the page's other filters and tabs (sent again as hidden fields); the page number is
 * left out, so a new search starts at page 1. `children` = more filter fields for the same row, after the box.
 */
export function SearchBox({ action, q, placeholder, clearLabel, keep = {}, name = 'q', className = 'border-b border-line p-5 sm:p-6', children }: {
  action: string; q?: string; placeholder: string; clearLabel: string; keep?: Record<string, string | number | null | undefined | false>; name?: string; className?: string; children?: ReactNode;
}) {
  return (
    <LiveFilter action={action} className={['flex flex-col gap-3 sm:flex-row sm:items-center', className].join(' ')}>
      {Object.entries(keep).map(([k, v]) => (v !== undefined && v !== null && v !== false && v !== '' && k !== name ? <input key={k} type="hidden" name={k} value={String(v)} /> : null))}
      <SearchInput q={q} placeholder={placeholder} clearLabel={clearLabel} name={name} className="sm:max-w-md sm:flex-1" />
      {children}
    </LiveFilter>
  );
}
