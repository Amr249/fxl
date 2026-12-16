'use client';

// Table tools shared by every list in the staff system:
// - <Bulk> + <SelectAll> + <RowCheck>: tick rows (or all rows of the page) and run one action on all of them.
// - <RowActions>: icon quick actions at the end of a row (view, edit, delete).
// - <InlineSelect>: change a row's status (visibility, stage…) from the list, without opening the record.
// Actions are server actions that take FormData (`ids` repeated, `locale`, plus their own fields) and return ActionResult.
import Link from '@/ui/link';
import { useRouter } from 'next/navigation';
import { createContext, useContext, useEffect, useMemo, useState, useTransition, type ReactNode } from 'react';
import { cx } from '@/ui';
import { Icon, type IconName } from '@/ui/icons';
import { toast, type ActionResult } from '@/ui/toast';

type Act = (fd: FormData) => Promise<ActionResult>;
const TXT = {
  ar: { selected: 'محدد: {n}', clear: 'إلغاء التحديد', all: 'تحديد كل الصفوف', row: 'تحديد الصف', apply: 'تطبيق', view: 'مشاهدة', edit: 'تعديل', del: 'حذف', sure: 'متأكد؟ لا يمكن التراجع.' },
  en: { selected: '{n} selected', clear: 'Clear selection', all: 'Select all rows', row: 'Select row', apply: 'Apply', view: 'View', edit: 'Edit', del: 'Delete', sure: 'Are you sure? This cannot be undone.' },
};
const txt = (locale: string) => (locale === 'ar' ? TXT.ar : TXT.en);

async function run(action: Act, fd: FormData) {
  try {
    const r = await action(fd);
    if (r && r.error) { toast('error', r.error); return false; }
    toast('success', (r && r.ok) || undefined);
    return true;
  } catch (e) {
    if (String((e as { digest?: string })?.digest ?? '').startsWith('NEXT_REDIRECT')) throw e;
    toast('error');
    return false;
  }
}

// ---------------------------------------------------------------- selection and bulk actions

export type BulkAction = {
  key: string;
  label: string;
  icon?: IconName;
  action: Act;
  /** asked before running (deletes) */
  confirm?: string;
  danger?: boolean;
  /** an action that needs a value (new stage, owner…): a select is shown next to its button */
  field?: { name: string; placeholder: string; options: { value: string; label: string }[] };
  /** extra fields sent with the action, e.g. { cmd: 'hide' } */
  extra?: Record<string, string>;
};

type Sel = { ids: string[]; sel: Set<string>; toggle: (id: string) => void; setAll: (on: boolean) => void; t: (typeof TXT)['ar'] };
const Ctx = createContext<Sel | null>(null);

/** Wraps a <Table>: keeps which rows are ticked and shows the bulk bar above it when any are. */
export function Bulk({ ids, locale, actions, children }: { ids: string[]; locale: string; actions: BulkAction[]; children: ReactNode }) {
  const [sel, setSel] = useState<Set<string>>(new Set());
  const t = txt(locale);
  const live = useMemo(() => new Set([...sel].filter((id) => ids.includes(id))), [sel, ids]); // rows that left the page drop out
  const ctx: Sel = {
    ids, sel: live, t,
    toggle: (id) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; }),
    setAll: (on) => setSel(on ? new Set(ids) : new Set()),
  };
  return (
    <Ctx.Provider value={ctx}>
      {live.size > 0 && <BulkBar locale={locale} actions={actions} sel={live} clear={() => setSel(new Set())} />}
      {children}
    </Ctx.Provider>
  );
}

function BulkBar({ locale, actions, sel, clear }: { locale: string; actions: BulkAction[]; sel: Set<string>; clear: () => void }) {
  const t = txt(locale);
  const router = useRouter();
  const [pending, start] = useTransition();
  const [values, setValues] = useState<Record<string, string>>({});
  const go = (a: BulkAction) => {
    if (a.field && !values[a.key]) return;
    if (a.confirm && !window.confirm(a.confirm)) return;
    const fd = new FormData();
    fd.set('locale', locale);
    for (const id of sel) fd.append('ids', id);
    for (const [k, v] of Object.entries(a.extra ?? {})) fd.set(k, v);
    if (a.field) fd.set(a.field.name, values[a.key]);
    start(async () => { if (await run(a.action, fd)) { clear(); router.refresh(); } });
  };
  return (
    <div role="toolbar" aria-label={t.selected.replace('{n}', String(sel.size))}
      className="sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b border-line bg-tint px-4 py-2.5 text-sm">
      <span className="text-primary">{t.selected.replace('{n}', String(sel.size))}</span>
      <button type="button" onClick={clear} className="text-xs text-muted underline underline-offset-4 hover:text-primary">{t.clear}</button>
      <span className="ms-auto flex flex-wrap items-center gap-2">
        {actions.map((a) => (
          <span key={a.key} className="flex items-center gap-1">
            {a.field && (
              <select aria-label={a.field.placeholder} value={values[a.key] ?? ''} onChange={(e) => setValues((v) => ({ ...v, [a.key]: e.target.value }))}
                className="h-8 rounded-xs border border-line bg-white px-2 text-xs text-ink">
                <option value="">{a.field.placeholder}</option>
                {a.field.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            )}
            <button type="button" disabled={pending || (!!a.field && !values[a.key])} onClick={() => go(a)}
              className={cx('flex h-8 items-center gap-1.5 rounded-xs border px-3 text-xs transition-colors disabled:opacity-50',
                a.danger ? 'border-accent/40 bg-white text-accent-text hover:bg-accent hover:text-white' : 'border-line bg-white text-ink hover:border-primary hover:text-primary')}>
              {a.icon && <Icon name={a.icon} size={14} />}{a.field ? `${a.label}` : a.label}
            </button>
          </span>
        ))}
      </span>
    </div>
  );
}

const box = 'size-4 cursor-pointer accent-[var(--color-primary)] align-middle';

/** Header checkbox: ticks every row of this page. Put it as the first `head` cell. */
export function SelectAll() {
  const c = useContext(Ctx);
  if (!c) return null;
  const all = c.ids.length > 0 && c.ids.every((id) => c.sel.has(id));
  const some = !all && c.sel.size > 0;
  return <input type="checkbox" className={box} aria-label={c.t.all} checked={all} ref={(el) => { if (el) el.indeterminate = some; }} onChange={(e) => c.setAll(e.target.checked)} />;
}

/** Row checkbox: the first cell of a row (render it inside <td className="w-10">). */
export function RowCheck({ id, label }: { id: string; label?: string }) {
  const c = useContext(Ctx);
  if (!c) return null;
  return <input type="checkbox" className={box} aria-label={label ? `${c.t.row}: ${label}` : c.t.row} checked={c.sel.has(id)} onChange={() => c.toggle(id)} />;
}

// ---------------------------------------------------------------- icon quick actions

const iconBtn = 'grid size-8 place-items-center rounded-xs text-muted transition-colors hover:bg-tint hover:text-primary';

/** View / edit / delete as icons, the last cell of a row. Delete asks first. */
export function RowActions({ locale, view, edit, del }: {
  locale: string; view?: string; edit?: string;
  del?: { action: Act; id: string; confirm?: string; extra?: Record<string, string> };
}) {
  const t = txt(locale);
  const router = useRouter();
  const [pending, start] = useTransition();
  const remove = () => {
    if (!del || !window.confirm(del.confirm ?? t.sure)) return;
    const fd = new FormData();
    fd.set('locale', locale);
    fd.set('id', del.id);
    fd.append('ids', del.id);
    for (const [k, v] of Object.entries(del.extra ?? {})) fd.set(k, v);
    start(async () => { if (await run(del.action, fd)) router.refresh(); });
  };
  return (
    <span className="flex items-center justify-end gap-0.5">
      {view && <Link href={view} className={iconBtn} title={t.view} aria-label={t.view}><Icon name="eye" size={17} /></Link>}
      {edit && <Link href={edit} className={iconBtn} title={t.edit} aria-label={t.edit}><Icon name="edit" size={17} /></Link>}
      {del && (
        <button type="button" onClick={remove} disabled={pending} title={t.del} aria-label={t.del}
          className={cx(iconBtn, 'hover:bg-accent/10 hover:text-accent-text disabled:opacity-50')}><Icon name="trash" size={17} /></button>
      )}
    </span>
  );
}

// ---------------------------------------------------------------- status from the list

/** A compact select that saves as soon as it changes (visibility, stage…). */
export function InlineSelect({ action, id, name, value, options, locale, label, extra, tones }: {
  action: Act; id: string; name: string; value: string; options: { value: string; label: string }[]; locale: string; label: string;
  /** colour per value (a plain object: this is rendered from server pages, so no functions) */
  extra?: Record<string, string>; tones?: Record<string, 'good' | 'warn' | 'plain'>;
}) {
  const router = useRouter();
  const [cur, setCur] = useState(value);
  useEffect(() => setCur(value), [value]); // a bulk action or another tab changed it: show the saved value
  const [pending, start] = useTransition();
  const change = (v: string) => {
    const before = cur;
    setCur(v);
    const fd = new FormData();
    fd.set('locale', locale);
    fd.set('id', id);
    fd.append('ids', id);
    fd.set(name, v);
    for (const [k, x] of Object.entries(extra ?? {})) fd.set(k, x);
    start(async () => { if (await run(action, fd)) router.refresh(); else setCur(before); });
  };
  const k = tones?.[cur] ?? 'plain';
  return (
    <select aria-label={label} value={cur} disabled={pending} onChange={(e) => change(e.target.value)}
      className={cx('h-8 max-w-44 cursor-pointer rounded-xs border px-2 text-xs transition-colors disabled:opacity-60',
        k === 'good' ? 'border-transparent bg-[#E7F6EC] text-[#17663A]' : k === 'warn' ? 'border-transparent bg-[#FFF3E0] text-[#8A4B00]' : 'border-transparent bg-tint text-primary')}>
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}
