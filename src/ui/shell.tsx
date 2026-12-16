'use client';

import Image from 'next/image';
import Link from '@/ui/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { LANG_NAMES, LOCALES, type Locale } from '@/lib/i18n';
import { cx, Icon, TabLinks, type IconName } from './index';
import { RAIL_COOKIE, closedCookie } from './shell-cookies';

/** href is relative to /[locale]/; exact = only highlight on that exact path (e.g. a console home). */
export type NavItem = { href: string; label: string; icon: IconName; badge?: number; exact?: boolean; tabs?: NavTab[]; also?: string[] };
/** Pages that live inside a sidebar page, shown as tabs above its title (SectionTabs). */
export type NavTab = { href: string; label: string };
/** No label: the items stand on their own, with no header. `key` names the group in the open/closed cookie. */
export type NavGroup = { key?: string; label: string; items: NavItem[] };

const saveCookie = (name: string, value: string) => {
  document.cookie = `${name}=${encodeURIComponent(value)}; path=/; max-age=31536000; samesite=lax`;
};

/**
 * Sidebar on the start side (right in Arabic, left in English), like the website nav:
 * white surface, active page filled orange, hover lavender.
 * Desktop: collapses to an icon rail (toggle button or Ctrl/⌘+B); hovering an icon shows the page name.
 * Each group opens and closes. Both choices are kept in cookies so the server renders them without a flash.
 * Phones: slides in as a drawer, always full width.
 * The page content is passed as children so its start padding follows the sidebar width.
 */
export function Sidebar({ locale, groups, brand, footer, labels, home = 'dashboard', tagline, scope, rail: initialRail = false, closedGroups = [], children }: {
  locale: string; groups: NavGroup[]; brand: string; footer: ReactNode; home?: string; tagline?: string;
  labels: { open: string; close: string; collapse: string; expand: string };
  scope: string; rail?: boolean; closedGroups?: string[]; children: ReactNode;
}) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [rail, setRail] = useState(initialRail);
  const [closed, setClosed] = useState(() => new Set(closedGroups));
  const [tip, setTip] = useState<{ label: string; top: number } | null>(null);
  const [shownPath, setShownPath] = useState(path);
  if (shownPath !== path) { setShownPath(path); setOpen(false); setTip(null); } // close the drawer after navigating

  useEffect(() => {
    document.documentElement.style.overflow = open ? 'hidden' : '';
    return () => { document.documentElement.style.overflow = ''; };
  }, [open]);

  const toggleRail = () => setRail((r) => { saveCookie(RAIL_COOKIE, r ? '0' : '1'); setTip(null); return !r; });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'b') return;
      e.preventDefault();
      setTip(null);
      setRail((r) => { saveCookie(RAIL_COOKIE, r ? '0' : '1'); return !r; });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const toggleGroup = (key: string) => setClosed((prev) => {
    const next = new Set(prev);
    if (next.has(key)) next.delete(key); else next.add(key);
    saveCookie(closedCookie(scope), [...next].join(','));
    return next;
  });

  const isOn = (href: string, exact?: boolean) => {
    const full = `/${locale}/${href}`;
    if (exact) return path === full;
    if (href.endsWith('orders')) return path === full || (path.startsWith(full + '/') && !path.startsWith(full + '/new'));
    return path === full || path.startsWith(full + '/');
  };

  const showTip = (label: string) => (e: React.SyntheticEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setTip({ label, top: r.top + r.height / 2 });
  };
  const hideTip = () => setTip(null);

  const panel = (mode: 'desk' | 'drawer') => {
    const isRail = mode === 'desk' && rail;
    const railBtn = (
      <button type="button" onClick={toggleRail} aria-label={isRail ? labels.expand : labels.collapse} aria-expanded={!isRail} title={`${isRail ? labels.expand : labels.collapse} (Ctrl+B)`}
        className="grid size-10 shrink-0 place-items-center rounded-xs text-ink hover:bg-tint hover:text-primary">
        <Icon name="sidebar" />
      </button>
    );
    return (
      <div className="flex h-full flex-col">
        <div className={cx('flex h-[72px] shrink-0 items-center', isRail ? 'justify-center' : 'justify-between gap-2 ps-6 pe-4')}>
          {!isRail && (
            <div className="flex min-w-0 items-center gap-3">
              <Link href={`/${locale}/${home}`} className="shrink-0">
                <Image src="/brand/fxl-logo-primary.svg" alt={brand} width={96} height={32} className="h-9 w-auto" priority />
              </Link>
              {/* a label, not a link */}
              {tagline && <span className="cursor-default truncate rounded-xs bg-primary px-2 py-0.5 text-[11px] text-white select-none">{tagline}</span>}
            </div>
          )}
          {mode === 'desk'
            ? railBtn
            : <button type="button" onClick={() => setOpen(false)} aria-label={labels.close} className="grid size-10 place-items-center rounded-xs text-ink hover:bg-bg"><Icon name="close" /></button>}
        </div>

        <nav className={cx('flex-1 overflow-y-auto overflow-x-hidden py-4', isRail ? 'px-3' : 'px-4')} onScroll={hideTip}>
          {groups.map((g, gi) => {
            const key = g.key ?? String(gi);
            const shut = !isRail && !!g.label && closed.has(key);
            const listId = `${mode}-nav-${scope}-${gi}`;
            return (
              <div key={key} className={cx(isRail ? 'border-t border-line pt-3 first:border-t-0 first:pt-0' : '', 'mb-3 last:mb-0')}>
                {!isRail && g.label && (
                  <button type="button" onClick={() => toggleGroup(key)} aria-expanded={!shut} aria-controls={listId}
                    className="mb-1 flex h-8 w-full items-center gap-2 rounded-xs px-3 text-[11px] uppercase tracking-wide text-muted hover:bg-bg hover:text-ink">
                    <span className="size-1.5 shrink-0 bg-accent" />
                    <span className="flex-1 truncate text-start">{g.label}</span>
                    <Icon name="chevron-down" size={16} className={cx('transition-transform duration-200', shut && '-rotate-90 rtl:rotate-90')} />
                  </button>
                )}
                <ul id={listId} hidden={shut} className="flex flex-col gap-0.5">
                  {g.items.map((i) => {
                    const on = isOn(i.href, i.exact) || [...(i.tabs ?? []).map((x) => x.href), ...(i.also ?? [])].some((h) => isOn(h));
                    const badge = i.badge ? (i.badge > 99 ? '99+' : String(i.badge)) : '';
                    return (
                      <li key={i.href}>
                        <Link href={`/${locale}/${i.href}`} aria-current={on ? 'page' : undefined}
                          aria-label={isRail ? (badge ? `${i.label} (${badge})` : i.label) : undefined}
                          onMouseEnter={isRail ? showTip(i.label) : undefined} onMouseLeave={isRail ? hideTip : undefined}
                          onFocus={isRail ? showTip(i.label) : undefined} onBlur={isRail ? hideTip : undefined}
                          className={cx('relative flex h-11 items-center rounded-xs text-[15px] transition-colors', isRail ? 'justify-center' : 'gap-3 px-3',
                            on ? 'bg-accent text-white' : 'text-ink hover:bg-tint hover:text-primary')}>
                          <Icon name={i.icon} size={20} className={on ? 'text-white' : 'text-primary'} />
                          {!isRail && <span className="flex-1 truncate">{i.label}</span>}
                          {badge && !isRail && <span className={cx('min-w-6 rounded-xs px-1.5 text-center text-xs leading-6', on ? 'bg-white/25 text-white' : 'bg-accent text-white')}>{badge}</span>}
                          {badge && isRail && <span aria-hidden className={cx('absolute top-1.5 end-1.5 size-2 rounded-full', on ? 'bg-white' : 'bg-accent')} />}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </nav>
        <div className={cx('border-t border-line', isRail ? 'px-3 py-4' : 'p-4')}>{footer}</div>
      </div>
    );
  };

  return (
    <>
      <aside data-rail={rail} className={cx('group/sb fixed inset-y-0 start-0 z-30 hidden border-e border-line bg-white transition-[width] duration-200 lg:block', rail ? 'w-[72px]' : 'w-[245px]')}>
        {panel('desk')}
      </aside>
      {tip && rail && (
        <div role="tooltip" style={{ top: tip.top }}
          className="pointer-events-none fixed start-[80px] z-40 hidden -translate-y-1/2 whitespace-nowrap rounded-xs bg-primary-deep px-3 py-1.5 text-sm text-white shadow-lg lg:block">
          {tip.label}
        </div>
      )}
      <button type="button" onClick={() => setOpen(true)} aria-label={labels.open} aria-expanded={open}
        className="fixed top-4 start-4 z-40 grid size-10 place-items-center rounded-xs bg-white text-ink shadow-sm lg:hidden">
        <Icon name="menu" />
      </button>
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true">
          <button type="button" aria-label={labels.close} onClick={() => setOpen(false)} className="absolute inset-0 bg-primary-deep/50" />
          <aside data-rail="false" className="group/sb absolute inset-y-0 start-0 w-[86%] max-w-80 bg-white shadow-xl">{panel('drawer')}</aside>
        </div>
      )}
      <div className={cx('transition-[padding] duration-200', rail ? 'lg:ps-[72px]' : 'lg:ps-[245px]')}>{children}</div>
    </>
  );
}

/** Tabs of the sidebar page that the current page belongs to. Nothing on record pages, which have their own way back. */
export function SectionTabs({ locale, groups }: { locale: string; groups: NavGroup[] }) {
  const path = usePathname();
  const tabs = groups.flatMap((g) => g.items).find((i) => i.tabs?.some((x) => path === `/${locale}/${x.href}`))?.tabs;
  if (!tabs) return null;
  return <div className="mb-6"><TabLinks tabs={tabs.map((x) => ({ href: `/${locale}/${x.href}`, label: x.label, active: path === `/${locale}/${x.href}` }))} /></div>;
}

/** Language menu: the same page in another language. `locales` limits the choice (the staff system has no Chinese). */
export function LangSwitch({ locale, locales = LOCALES, className }: { locale: string; label?: string; locales?: readonly Locale[]; className?: string }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [open]);
  const current = LANG_NAMES[locale as Locale] ?? LANG_NAMES.ar;
  return (
    <div ref={box} className={cx('relative', className)}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open}
        className="inline-flex h-10 items-center gap-2 rounded-xs border border-line px-3 text-sm text-ink hover:bg-tint hover:text-primary">
        <Icon name="globe" size={18} />{current}<Icon name="chevron-down" size={14} />
      </button>
      {open && (
        <ul role="menu" className="absolute end-0 top-full z-40 mt-1 min-w-36 rounded-xs border border-line bg-white py-1 shadow-lg">
          {locales.map((l) => (
            <li key={l} role="none">
              <Link role="menuitem" href={path.replace(/^\/(ar|en|zh)(?=\/|$)/, `/${l}`)} lang={l} onClick={() => setOpen(false)} aria-current={l === locale ? 'true' : undefined}
                className={cx('flex h-10 items-center px-4 text-sm', l === locale ? 'bg-tint text-primary' : 'text-ink hover:bg-bg')}>
                {LANG_NAMES[l]}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
