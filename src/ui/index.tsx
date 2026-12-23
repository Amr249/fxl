// FXL design system for the portal (website design files/Design System.pdf + ciketo-clone/design-system).
// Rules: 2px corners, purple takes black, orange is the single accent (one orange action per page),
// split buttons with a square arrow block, filled fields without heavy borders, flat blocks framed in white,
// section labels = 8px orange square + small text, green only for delivered / paid.
import Link from '@/ui/link';
import type { ComponentProps, ReactNode } from 'react';
import { Icon, type IconName } from './icons';

export { Icon, type IconName };
const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');
export { cx };
export { LiveFilter } from './live-filter';
export { LocalSearch, SearchBox, SearchInput } from './search-box';

// ---------------------------------------------------------------- Buttons
// Split button: a label block + a separate square icon block. Hover: label goes deep, block swaps to the other brand colour.
const SPLIT = {
  primary: { label: 'bg-primary text-white group-hover:bg-primary-deep', block: 'bg-primary text-white group-hover:bg-accent' },
  accent: { label: 'bg-accent text-white group-hover:bg-accent-text', block: 'bg-accent text-white group-hover:bg-primary' },
  white: { label: 'bg-white text-ink group-hover:bg-tint group-hover:text-primary', block: 'bg-white text-primary group-hover:bg-primary group-hover:text-white' },
  outline: { label: 'border border-primary text-primary group-hover:bg-primary group-hover:text-white', block: 'border border-primary text-primary group-hover:bg-primary group-hover:text-white' },
  danger: { label: 'border border-accent-text text-accent-text group-hover:bg-accent-text group-hover:text-white', block: 'border border-accent-text text-accent-text group-hover:bg-accent-text group-hover:text-white' },
};
export type BtnVariant = keyof typeof SPLIT;
type BtnOpts = { variant?: BtnVariant; size?: 'md' | 'sm'; icon?: IconName | false; full?: boolean };

function BtnInner({ variant = 'primary', size = 'md', icon = 'arrow-up-right', full, children }: BtnOpts & { children: ReactNode }) {
  const s = SPLIT[variant];
  const h = size === 'sm' ? 'h-10 text-sm' : 'h-12 text-[15px]';
  const sq = size === 'sm' ? 'w-10' : 'w-12';
  return (
    <>
      <span data-guide-action="" className={cx('flex items-center justify-center gap-2 rounded-xs px-5 transition-colors', h, s.label, full && 'flex-1')}>{children}</span>
      {icon && <span className={cx('flex items-center justify-center rounded-xs transition-colors', h, sq, s.block)}><Icon name={icon} size={size === 'sm' ? 16 : 18} /></span>}
    </>
  );
}
const btnWrap = (full?: boolean, className?: string) =>
  cx('group inline-flex items-stretch gap-[3px] whitespace-nowrap disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50', full && 'w-full', className);

export function Button({ variant, size, icon, full, className, children, ...p }: ComponentProps<'button'> & BtnOpts) {
  return <button className={btnWrap(full, className)} {...p}><BtnInner {...{ variant, size, icon, full }}>{children}</BtnInner></button>;
}
export function ButtonLink({ variant, size, icon, full, className, children, ...p }: ComponentProps<typeof Link> & BtnOpts) {
  return <Link className={btnWrap(full, className)} {...p}><BtnInner {...{ variant, size, icon, full }}>{children}</BtnInner></Link>;
}

/** A plain link styled as a button: for file downloads and API routes, which client-side navigation must not handle. */
export function ButtonA({ variant, size, icon, full, className, children, ...p }: ComponentProps<'a'> & BtnOpts) {
  return <a className={btnWrap(full, className)} {...p}><BtnInner {...{ variant, size, icon, full }}>{children}</BtnInner></a>;
}

/** Square icon-only button (table rows, toolbars, steppers). */
export function IconButton({ name, label, tone = 'tint', className, ...p }: ComponentProps<'button'> & { name: IconName; label: string; tone?: 'tint' | 'primary' | 'plain' }) {
  const t = { tint: 'bg-bg text-primary hover:bg-tint', primary: 'bg-primary text-white hover:bg-primary-deep', plain: 'text-body hover:bg-bg hover:text-primary' }[tone];
  return <button type="button" aria-label={label} title={label} className={cx('inline-flex size-10 items-center justify-center rounded-xs transition-colors disabled:opacity-40', t, className)} {...p}><Icon name={name} size={18} /></button>;
}

/** Text link with an arrow and underline (inline, cards). */
export function TextLink({ className, children, ...p }: ComponentProps<typeof Link>) {
  return (
    <Link className={cx('group inline-flex items-center gap-1.5 border-b border-primary pb-0.5 text-sm text-primary hover:border-accent-text hover:text-accent-text', className)} {...p}>
      {children}<Icon name="arrow-up-right" size={14} />
    </Link>
  );
}

// ---------------------------------------------------------------- Labels, tags, badges
/** 8px orange square + small label. */
export function SectionLabel({ children, onDark, className }: { children: ReactNode; onDark?: boolean; className?: string }) {
  return <p data-guide-section="" className={cx('flex items-center gap-2 text-xs uppercase tracking-wide', onDark ? 'text-white' : 'text-ink', className)}><span className="size-2 shrink-0 bg-accent" />{children}</p>;
}

export function Tag({ children, selected, className }: { children: ReactNode; selected?: boolean; className?: string }) {
  return <span className={cx('inline-flex items-center gap-1.5 whitespace-nowrap rounded-xs px-2.5 py-1 text-xs', selected ? 'bg-primary text-white' : 'bg-bg text-ink', className)}>{children}</span>;
}

const BADGE = {
  muted: 'bg-bg text-muted', primary: 'bg-tint text-primary', accent: 'bg-danger-tint text-accent-text',
  warning: 'bg-warning-tint text-warning', success: 'bg-success-tint text-success', deep: 'bg-primary text-white',
};
export type BadgeTone = keyof typeof BADGE;
/** Pill with a dot (status). */
export function Badge({ tone = 'muted', children }: { tone?: BadgeTone; children: ReactNode }) {
  return <span className={cx('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs', BADGE[tone])}><span className="size-1.5 rounded-full bg-current" />{children}</span>;
}

/** Tone per status for orders, quotes, shipments, invoices, payments, tickets. Green only for done / paid. */
export const STATUS_TONE: Record<string, BadgeTone> = {
  // orders
  draft: 'muted', awaiting_pricing: 'warning', under_review: 'primary', needs_action: 'accent', quote_ready: 'deep', accepted: 'primary',
  processing: 'primary', completed: 'success', rejected: 'accent', cancelled: 'muted',
  // shipments
  awaiting: 'muted', warehouse: 'primary', reserved: 'primary', shipped: 'primary', at_port: 'deep', invoiced: 'deep', clearing: 'warning', customs_notice: 'warning', in_transit: 'accent', delivered: 'success',
  // quotes / invoices / payments
  sent: 'deep', expired: 'muted', approved: 'deep', unpaid: 'accent', pending: 'warning', paid: 'success', failed: 'accent', void: 'muted', partially_paid: 'warning',
  // tickets
  open: 'primary', waiting: 'warning', answered: 'deep', resolved: 'success', closed: 'muted',
};
export function StatusBadge({ status, label }: { status: string; label: string }) {
  return <Badge tone={STATUS_TONE[status] ?? 'muted'}>{label}</Badge>;
}

// ---------------------------------------------------------------- Form fields (filled, no heavy borders)
export function Field({ label, hint, error, children, optional, className }: { label: string; hint?: string; error?: string; children: ReactNode; optional?: string; className?: string }) {
  return (
    <label className={cx('flex flex-col gap-2', className)}>
      <span className="text-sm text-ink">{label}{optional && <span className="text-muted"> ({optional})</span>}</span>
      {children}
      {hint && !error && <span className="text-xs leading-relaxed text-muted">{hint}</span>}
      {error && <span className="text-xs text-accent-text">{error}</span>}
    </label>
  );
}
export const inputCls =
  'w-full h-12 rounded-xs border border-transparent bg-bg px-4 text-[15px] text-ink placeholder:text-muted transition-colors focus:border-primary focus:bg-white focus:outline-none disabled:opacity-60 aria-[invalid=true]:border-accent-text aria-[invalid=true]:bg-danger-tint';
// Number fields are plain text inputs with a numeric keyboard: Chrome renders type="number" with the browser's
// locale digits (Arabic-Indic on Arabic systems), and the design system requires Latin digits. The server validates.
export const Input = ({ className, type, ...p }: ComponentProps<'input'>) =>
  type === 'number' ? (
    <input type="text" inputMode={p.step && String(p.step) !== '1' ? 'decimal' : 'numeric'} dir="ltr" autoComplete="off"
      className={cx(inputCls, 'text-start', className)} {...p} />
  ) : (
    <input type={type} lang={type === 'date' || type === 'datetime-local' ? 'en' : undefined} className={cx(inputCls, className)} {...p} />
  );
export const Select = ({ className, ...p }: ComponentProps<'select'>) => <select className={cx(inputCls, 'appearance-auto', className)} {...p} />;
export const Textarea = ({ className, ...p }: ComponentProps<'textarea'>) => <textarea className={cx(inputCls, 'h-auto min-h-28 py-3 leading-relaxed', className)} {...p} />;

/** Divider heading inside a form: "Contact information ———". */
export function FormSection({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  return (
    <fieldset className={cx('flex flex-col gap-5', className)}>
      <legend className="mb-5 flex w-full items-center gap-4 text-base text-ink">{title}<span className="h-px flex-1 bg-line" /></legend>
      {children}
    </fieldset>
  );
}

/** Radio cards: channel switch, shipping mode, yes / no. */
export function Choice({ name, options, defaultValue, cols = 2 }: { name: string; options: { value: string; label: string; hint?: string; icon?: IconName }[]; defaultValue?: string; cols?: 1 | 2 | 3 | 4 }) {
  const grid = { 1: 'grid-cols-1', 2: 'grid-cols-1 sm:grid-cols-2', 3: 'grid-cols-1 sm:grid-cols-3', 4: 'grid-cols-2 sm:grid-cols-4' }[cols];
  return (
    <div className={cx('grid gap-2', grid)}>
      {options.map((o) => (
        <label key={o.value} className="flex cursor-pointer items-start gap-3 rounded-xs border border-transparent bg-bg p-4 transition-colors hover:bg-tint has-[:checked]:border-primary has-[:checked]:bg-tint">
          <input type="radio" name={name} value={o.value} defaultChecked={o.value === defaultValue} className="mt-1 accent-primary" />
          <span className="flex flex-col gap-1">
            <span className="flex items-center gap-2 text-[15px] text-ink">{o.icon && <Icon name={o.icon} size={18} className="text-primary" />}{o.label}</span>
            {o.hint && <span className="text-xs leading-relaxed text-muted">{o.hint}</span>}
          </span>
        </label>
      ))}
    </div>
  );
}

export function Checkbox({ label, className, ...p }: ComponentProps<'input'> & { label: ReactNode }) {
  return <label className={cx('flex items-center gap-2 text-sm text-ink', className)}><input type="checkbox" className="size-4 accent-primary" {...p} />{label}</label>;
}

export function Alert({ tone = 'danger', children, title }: { tone?: 'danger' | 'success' | 'info' | 'warning'; children: ReactNode; title?: string }) {
  const t = { danger: 'bg-danger-tint text-accent-text', success: 'bg-success-tint text-success', info: 'bg-tint text-primary', warning: 'bg-warning-tint text-warning' }[tone];
  const icon: IconName = { danger: 'error', success: 'success', info: 'info', warning: 'warning' }[tone] as IconName;
  return (
    <div role={tone === 'danger' ? 'alert' : 'status'} className={cx('flex items-start gap-3 rounded-xs px-4 py-3 text-sm leading-relaxed', t)}>
      <Icon name={icon} size={18} className="mt-0.5" />
      <div>{title && <p className="font-bold">{title}</p>}{children}</div>
    </div>
  );
}

// ---------------------------------------------------------------- Surfaces
/** White card. */
export function Card({ title, label, action, children, className, pad = true }: { title?: ReactNode; label?: string; action?: ReactNode; children: ReactNode; className?: string; pad?: boolean }) {
  return (
    <section className={cx('min-w-0 rounded-xs bg-white', pad && 'p-5 sm:p-6', className)}>
      {(title || action || label) && (
        <div className={cx('mb-5 flex flex-wrap items-center justify-between gap-4', !pad && 'px-5 pt-5 sm:px-6 sm:pt-6')}>
          <div className="flex flex-col gap-2">
            {label && <SectionLabel>{label}</SectionLabel>}
            {title && <h2 className="text-xl text-ink">{title}</h2>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

/** Ciketo frame: blocks grouped inside a 5px white frame. */
export function Frame({ children, cols = 4, className }: { children: ReactNode; cols?: 2 | 3 | 4; className?: string }) {
  const g = { 2: 'sm:grid-cols-2', 3: 'sm:grid-cols-3', 4: 'sm:grid-cols-2 xl:grid-cols-4' }[cols];
  return <div className={cx('grid grid-cols-1 gap-[5px] rounded-xs bg-white p-[5px]', g, className)}>{children}</div>;
}

/** Stat block for a Frame: one purple and at most one orange per row; the rest on page colour. */
export function Stat({ value, label, sub, tone = 'plain', icon, href, compact }: { value: ReactNode; label: string; sub?: string; tone?: 'plain' | 'primary' | 'accent'; icon?: IconName; href?: string; compact?: boolean }) {
  const t = { plain: 'bg-bg text-ink', primary: 'bg-primary text-white', accent: 'bg-accent text-white' }[tone];
  const body = (
    <>
      <div className="flex items-start justify-between gap-3">
        <p className={cx('text-sm', tone === 'plain' ? 'text-body' : 'text-white/85')}>{label}</p>
        {icon && <Icon name={icon} size={22} className={tone === 'plain' ? 'text-primary' : 'text-white'} />}
      </div>
      <p className={cx(compact ? 'mt-3' : 'mt-6', 'text-[40px] leading-none')}>{value}</p>
      {sub && <p className={cx('mt-3 text-xs', tone === 'plain' ? 'text-muted' : 'text-white/80')}>{sub}</p>}
    </>
  );
  const cls = cx('flex flex-col justify-between rounded-xs transition-opacity', compact ? 'min-h-[120px] p-4' : 'min-h-40 p-5', t, href && 'hover:opacity-90');
  return href ? <Link href={href} className={cls}>{body}</Link> : <div className={cls}>{body}</div>;
}

/** Service / feature block: icon square, number, title, text, link. */
export function FeatureBlock({ n, icon, title, text, href, tone = 'plain', cta, compact }: { n?: string; icon: IconName; title: string; text?: string; href: string; tone?: 'plain' | 'primary'; cta?: string; compact?: boolean }) {
  const dark = tone === 'primary';
  return (
    <Link href={href} className={cx('group flex flex-col rounded-xs transition-colors', compact ? 'min-h-[132px] p-4' : 'min-h-44 p-5', dark ? 'bg-primary text-white' : 'bg-bg text-ink hover:bg-tint')}>
      <div className="flex items-start justify-between">
        <span className={cx('flex items-center justify-center rounded-xs', compact ? 'size-9' : 'size-11', dark ? 'bg-accent text-white' : 'bg-primary text-white')}><Icon name={icon} size={20} /></span>
        {n && <span className={cx('text-xs', dark ? 'text-white/70' : 'text-muted')}>{n}</span>}
      </div>
      <p className={cx('mt-auto text-lg', compact ? 'pt-3' : 'pt-6')}>{title}</p>
      {text && <p className={cx('mt-1 text-sm', dark ? 'text-white/80' : 'text-body')}>{text}</p>}
      {cta && <span className={cx('mt-4 inline-flex items-center gap-1.5 text-sm', dark ? 'text-white' : 'text-primary')}>{cta}<Icon name="arrow-up-right" size={14} /></span>}
    </Link>
  );
}

/** Page header: label, title, sub and actions. */
export function PageHead({ label, title, sub, action, back }: { label?: string; title?: string; sub?: ReactNode; action?: ReactNode; back?: { href: string; label: string } }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="flex min-w-0 flex-col gap-3">
        {back && <Link href={back.href} className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-primary"><Icon name="arrow-right" size={16} className="ltr:rotate-180 rtl:rotate-0" />{back.label}</Link>}
        {label && <SectionLabel>{label}</SectionLabel>}
        {title && <h1 className="text-[28px] leading-tight text-ink sm:text-[34px]">{title}</h1>}
        {sub && <div className="max-w-2xl text-[15px] leading-relaxed text-body">{sub}</div>}
      </div>
      {action && <div className="flex flex-wrap items-center gap-2">{action}</div>}
    </div>
  );
}

/** Numbered step marker "01 / 04". */
export function StepNo({ n, of }: { n: number; of: number }) {
  const p = (x: number) => String(x).padStart(2, '0');
  return <span className="text-2xl"><span className="text-accent">{p(n)}</span><span className="text-muted"> / {p(of)}</span></span>;
}

/** Definition list: label above value, in a responsive grid. */
export function InfoGrid({ items, cols = 3 }: { items: { label: string; value: ReactNode }[]; cols?: 2 | 3 | 4 }) {
  const g = { 2: 'sm:grid-cols-2', 3: 'sm:grid-cols-2 lg:grid-cols-3', 4: 'sm:grid-cols-2 lg:grid-cols-4' }[cols];
  return (
    <dl className={cx('grid grid-cols-1 gap-x-6 gap-y-5', g)}>
      {items.map((i) => (
        <div key={i.label} className="flex flex-col gap-1.5 border-b border-line pb-4">
          <dt className="text-xs text-muted">{i.label}</dt>
          <dd className="text-[15px] text-ink">{i.value ?? '—'}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Vertical timeline (status history, shipment events, ticket log). */
export function Timeline({ items }: { items: { title: ReactNode; meta?: ReactNode; note?: ReactNode; current?: boolean; done?: boolean }[] }) {
  return (
    <ol className="flex flex-col">
      {items.map((it, i) => (
        <li key={i} className="relative flex gap-4 pb-6 last:pb-0">
          {i < items.length - 1 && <span className="absolute top-4 bottom-0 w-px bg-line [inset-inline-start:7px]" />}
          <span className={cx('relative z-10 mt-1 size-[15px] shrink-0 rounded-xs border-2', it.current ? 'border-accent bg-accent' : it.done === false ? 'border-line bg-white' : 'border-primary bg-primary')} />
          <div className="flex min-w-0 flex-col gap-1">
            <p className="text-[15px] text-ink">{it.title}</p>
            {it.meta && <p className="text-xs text-muted">{it.meta}</p>}
            {it.note && <p className="text-sm leading-relaxed text-body">{it.note}</p>}
          </div>
        </li>
      ))}
    </ol>
  );
}

// ---------------------------------------------------------------- Tables
export function Table({ head, children, className }: { head: ReactNode[]; children: ReactNode; className?: string }) {
  return (
    <div className={cx('overflow-x-auto', className)}>
      <table className="w-full text-start text-sm">
        <thead>
          <tr className="border-b border-line text-xs text-muted">{head.map((h, i) => <th key={i} className="px-4 py-3 text-start font-normal whitespace-nowrap">{h}</th>)}</tr>
        </thead>
        <tbody className="[&>tr]:border-b [&>tr]:border-line [&>tr:last-child]:border-0 [&_td]:px-4 [&_td]:py-3.5 [&_td]:align-middle [&>tr:hover]:bg-bg/60">{children}</tbody>
      </table>
    </div>
  );
}

/**
 * Tabs as links (type tabs, filters): active is filled orange like the website nav, hover tint.
 * When they don't fit, the row scrolls with the mouse wheel, by dragging, or with the edge arrows (ScrollRow).
 */
export function TabLinks({ tabs }: { tabs: { href: string; label: ReactNode; active?: boolean; count?: number }[] }) {
  return (
    <div className="rounded-xs bg-white p-1.5">
    <nav className="flex flex-wrap gap-1">
      {tabs.map((t) => (
        <Link key={t.href} href={t.href} aria-current={t.active ? 'page' : undefined}
          className={cx('flex items-center gap-2 rounded-xs px-4 py-2 text-sm whitespace-nowrap transition-colors', t.active ? 'bg-accent text-white' : 'text-ink hover:bg-tint hover:text-primary')}>
          {t.label}{t.count !== undefined && <span className={cx('rounded-xs px-1.5 text-xs', t.active ? 'bg-white/20' : 'bg-bg text-muted')}>{t.count}</span>}
        </Link>
      ))}
    </nav>
    </div>
  );
}

export function EmptyState({ title, sub, action, icon = 'package' }: { title: string; sub?: string; action?: ReactNode; icon?: IconName }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-xs bg-bg px-6 py-12 text-center">
      <span className="flex size-12 items-center justify-center rounded-xs bg-white text-primary"><Icon name={icon} size={22} /></span>
      <p className="text-base text-ink">{title}</p>
      {sub && <p className="max-w-sm text-sm leading-relaxed text-body">{sub}</p>}
      {action}
    </div>
  );
}

/** Money with currency, Latin digits. */
export function Money({ amount, currency = 'USD', className }: { amount: number | string; currency?: string; className?: string }) {
  const n = Number(amount);
  return <span className={cx('whitespace-nowrap tabular-nums', className)} dir="ltr">{n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {currency}</span>;
}
