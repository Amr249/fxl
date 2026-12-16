'use client';

// Searchable country field for sign-up: every country in the world, found by typing its name (Arabic or
// English), its two-letter code, or its dialing code (966, +966, 00966). The countries FXL serves come first.
// Submits the ISO code in a hidden input, like the plain <select> it replaces.
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { intlTag } from '@/lib/i18n';
import { WORLD_CODES, WORLD_DIAL, worldNames } from '@/lib/world';
import { cx, Icon } from '@/ui';

const FIRST = ['SA', 'SD', 'AE', 'QA', 'KW', 'OM', 'CN'];

/** Lower-case, and for Arabic: no diacritics, one form of alef / yaa / taa marbuta, so typing is forgiving. */
const fold = (s: string) => s.toLowerCase().replace(/[ً-ْـ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').trim();

export function CountryPicker({ name, locale, defaultValue = 'SA', className, searchLabel, emptyLabel, onChange }: {
  name: string; locale: string; defaultValue?: string; className?: string; searchLabel: string; emptyLabel: string;
  onChange?: (code: string) => void;
}) {
  const [value, setValue] = useState(WORLD_DIAL[defaultValue] ? defaultValue : 'SA');
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const listId = useId();

  const all = useMemo(() => {
    const main = worldNames(locale);
    const other = worldNames(locale !== 'ar' ? 'ar' : 'en');
    const rest = WORLD_CODES.filter((c) => !FIRST.includes(c)).sort((a, b) => main[a].localeCompare(main[b], intlTag(locale)));
    return [...FIRST, ...rest].map((c) => ({ code: c, name: main[c], dial: WORLD_DIAL[c], key: `${fold(main[c])} ${fold(other[c])} ${c.toLowerCase()}` }));
  }, [locale]);

  const shown = useMemo(() => {
    const t = fold(q);
    if (!t) return all;
    const digits = t.replace(/^(\+|00)/, '');
    if (/^\d+$/.test(digits)) {
      // Dialing code: exact matches first, then codes that start with what was typed.
      return [...all.filter((c) => c.dial === digits), ...all.filter((c) => c.dial !== digits && c.dial.startsWith(digits))];
    }
    return all.filter((c) => c.key.includes(t));
  }, [q, all]);

  useEffect(() => {
    if (!open) return;
    search.current?.focus();
    const away = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, [open]);

  const current = all.find((c) => c.code === value) ?? all[0];
  const pick = (code: string) => { setValue(code); onChange?.(code); setOpen(false); setQ(''); };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => Math.min(i + 1, shown.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)); }
    else if (e.key === 'Enter') { e.preventDefault(); if (shown[active]) pick(shown[active].code); }
    else if (e.key === 'Escape') { e.preventDefault(); setOpen(false); }
  };

  return (
    <div ref={root} className="relative">
      <input type="hidden" name={name} value={value} />
      <button type="button" aria-haspopup="listbox" aria-expanded={open} aria-controls={listId}
        onClick={() => { setOpen((o) => !o); setActive(0); }}
        className={cx(className, 'flex items-center justify-between gap-2 text-start')}>
        <span className="min-w-0 truncate" suppressHydrationWarning>{current.name}</span>
        <span className="flex shrink-0 items-center gap-1.5 text-muted"><bdi dir="ltr" className="text-[13px]">+{current.dial}</bdi><Icon name="chevron-down" size={16} /></span>
      </button>
      {open && (
        <div className="absolute inset-x-0 top-full z-20 mt-1 rounded-xs border border-line bg-white shadow-lg">
          <div className="border-b border-line p-2">
            <input ref={search} value={q} onChange={(e) => { setQ(e.target.value); setActive(0); }} onKeyDown={onKey}
              placeholder={searchLabel} aria-label={searchLabel} role="combobox" aria-expanded aria-controls={listId} aria-autocomplete="list"
              className="w-full min-h-[40px] rounded-xs bg-bg px-3 text-[14px] text-ink placeholder:text-muted focus:outline-none" />
          </div>
          <ul id={listId} role="listbox" className="max-h-[220px] overflow-y-auto py-1">
            {shown.length === 0 && <li className="px-3 py-2 text-[13px] text-muted">{emptyLabel}</li>}
            {shown.map((c, i) => (
              <li key={c.code} role="option" aria-selected={c.code === value}
                ref={i === active ? (el) => el?.scrollIntoView({ block: 'nearest' }) : undefined}
                onMouseEnter={() => setActive(i)} onMouseDown={(e) => { e.preventDefault(); pick(c.code); }}
                className={cx('flex cursor-pointer items-center justify-between gap-3 px-3 py-2 text-[14px]', i === active ? 'bg-tint text-primary' : 'text-body', c.code === value && 'font-medium text-primary')}>
                <span className="min-w-0 truncate">{c.name}</span>
                <bdi dir="ltr" className="shrink-0 text-[13px] text-muted">+{c.dial}</bdi>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
