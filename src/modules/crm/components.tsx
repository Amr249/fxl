'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import { Alert, Badge, Button, EmptyState, Field, Input, Select, Table, Textarea } from '@/ui';
import { SubmitButton, useFormAction } from '@/ui/client';
import { toast } from '@/ui/toast';
import { scoreCustomerAction } from '@/modules/ai-score/actions';
import { aiTone } from '@/modules/ai-score/i18n';
import { bulkAssignAction, crmSaveAction, followUpDoneAction, saveStagesAction, type CrmState } from './actions';
import { SERIOUSNESS, SOURCES, STAGES, type CrmDict, type Stage } from './i18n';

/** `d.stages` carries the names management chose (see crmDictWithStages). `due` shows the one-click "done". */
export function CrmForm({ d, locale, customer, owners, due }: {
  d: CrmDict; locale: string;
  customer: { id: string; stage: string; seriousness: string | null; source: string; followUpAt: string; ownerId: string | null };
  owners?: { id: string; name: string }[];
  due?: 'overdue' | 'today' | null;
}) {
  const router = useRouter();
  const [state, action, pending] = useFormAction<CrmState>(crmSaveAction, null);
  const [closing, startClose] = useTransition();
  const note = useRef<HTMLTextAreaElement>(null);
  const date = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (state?.goto) router.replace(state.goto);
    else if (state?.ok && note.current) note.current.value = '';
  }, [state, router]);
  const done = () => startClose(async () => {
    const fd = new FormData();
    fd.set('locale', locale);
    fd.set('id', customer.id);
    try {
      const r = await followUpDoneAction(fd);
      if (r && r.error) { toast('error', r.error); return; }
    } catch (e) {
      // a redirect (signed out) passes through; anything else is a failure
      if (String((e as { digest?: string })?.digest ?? '').startsWith('NEXT_REDIRECT')) throw e;
      toast('error');
      return;
    }
    toast('success');
    if (date.current) date.current.value = '';
  });
  return (
    <form onSubmit={action} className="grid gap-4 sm:grid-cols-2" noValidate>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="id" value={customer.id} />
      <Field label={d.stage}>
        <Select name="stage" defaultValue={customer.stage}>{STAGES.map((s) => <option key={s} value={s}>{d.stages[s]}</option>)}</Select>
      </Field>
      <Field label={d.seriousness}>
        <Select name="seriousness" defaultValue={customer.seriousness ?? ''}>
          <option value="">{d.notRated}</option>
          {SERIOUSNESS.map((s) => <option key={s} value={s}>{d.serious[s]}</option>)}
        </Select>
      </Field>
      <Field label={due ? `${d.followUp} · ${due === 'overdue' ? d.overdue : d.today}` : d.followUp}>
        <div className="flex gap-2">
          <Input ref={date} name="followUpAt" type="date" defaultValue={customer.followUpAt} className="min-w-0 flex-1" />
          {due && <Button type="button" variant="outline" icon="check" className="shrink-0" disabled={closing || pending} aria-busy={closing} onClick={done}>{d.done}</Button>}
        </div>
      </Field>
      <Field label={d.source}>
        <Select name="source" defaultValue={customer.source}>{SOURCES.map((s) => <option key={s} value={s}>{d.sources[s]}</option>)}</Select>
      </Field>
      {owners && (
        <Field label={d.owner} className="sm:col-span-2">
          <Select name="ownerId" defaultValue={customer.ownerId ?? ''}>
            <option value="">{d.unassigned}</option>
            {owners.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </Select>
        </Field>
      )}
      <Field label={d.note} className="sm:col-span-2"><Textarea ref={note} name="note" placeholder={d.notePh} maxLength={2000} /></Field>
      <div className="flex items-center gap-3 sm:col-span-2">
        <SubmitButton pending={pending} variant="accent" icon="check">{d.save}</SubmitButton>
        {state?.ok && <span className="text-sm text-muted">{state.ok}</span>}
      </div>
      {state?.error && <div className="sm:col-span-2"><Alert>{state.error}</Alert></div>}
    </form>
  );
}

/** The six stages, an Arabic and an English name each, one save. */
export function StagesForm({ d, locale, rows }: { d: CrmDict; locale: string; rows: { key: Stage; ar: string; en: string; builtAr: string; builtEn: string }[] }) {
  const [state, action, pending] = useFormAction<CrmState>(saveStagesAction, null);
  return (
    <form onSubmit={action} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="locale" value={locale} />
      <div className="hidden grid-cols-2 gap-4 text-xs text-muted sm:grid"><span>{d.nameAr}</span><span>{d.nameEn}</span></div>
      {rows.map((r) => (
        <div key={r.key} className="grid gap-2 sm:grid-cols-2 sm:gap-4">
          {/* re-keyed after a save so a cleared box shows the built-in name again */}
          <Input key={`ar${r.ar}`} name={`ar_${r.key}`} defaultValue={r.ar} placeholder={r.builtAr} maxLength={40} dir="rtl" aria-label={`${d.nameAr}: ${r.builtAr}`} />
          <Input key={`en${r.en}`} name={`en_${r.key}`} defaultValue={r.en} placeholder={r.builtEn} maxLength={40} dir="ltr" aria-label={`${d.nameEn}: ${r.builtEn}`} />
        </div>
      ))}
      <div className="flex items-center gap-3">
        <SubmitButton pending={pending} variant="accent" icon="check">{d.save}</SubmitButton>
        {state?.ok && <span className="text-sm text-muted">{state.ok}</span>}
      </div>
      {state?.error && <Alert>{state.error}</Alert>}
    </form>
  );
}

const fillIn = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ''));
const AI_TONE = { success: 'text-success', warning: 'text-warning', accent: 'text-accent-text' };

export type DistRow = { id: string; accountCode: string; name: string; company: string | null; country: string; stage: string; seriousness: string | null; aiScore: number | null; created: string };

/**
 * Distribution list (management): tick customers and hand them to an employee, or move every customer of the source
 * employee. The number of customers is shown and confirmed before anything is saved.
 * `from` is the employee whose customers are listed; null = customers nobody owns. `total` counts all of the source's customers.
 */
export function DistributionTable({ d, locale, rows, total, owners, from, canScore }: {
  d: CrmDict; locale: string; rows: DistRow[]; total: number; owners: { id: string; name: string }[]; from: { id: string; name: string } | null; canScore: boolean;
}) {
  const t = d.dist;
  const router = useRouter();
  const [, onSubmit, pending] = useFormAction<CrmState>(bulkAssignAction, null); // the result is shown as a toast
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [toId, setToId] = useState('');
  const [ask, setAsk] = useState<'picked' | 'all' | null>(null);
  const [scoring, startScore] = useTransition();
  const [scoringId, setScoringId] = useState('');
  const targets = owners.filter((o) => o.id !== from?.id);
  const to = targets.find((o) => o.id === toId);
  // only rows still listed count: after a save the moved customers are gone, so nothing stays ticked
  const chosen = rows.filter((r) => picked.has(r.id)).map((r) => r.id);
  const n = ask === 'all' ? total : chosen.length;
  const toggle = (id: string) => setPicked((s) => { const x = new Set(s); if (x.has(id)) x.delete(id); else x.add(id); return x; });
  const score = (id: string) => startScore(async () => {
    setScoringId(id);
    const fd = new FormData();
    fd.set('locale', locale);
    fd.set('id', id);
    const r = await scoreCustomerAction(null, fd);
    if (r?.error) toast('error', r.error);
    else router.refresh();
  });

  if (!rows.length) return <EmptyState title={t.empty} icon="user" />;
  return (
    <div className="flex flex-col">
      <div className="flex flex-wrap items-end gap-3 px-5 pb-5 sm:px-6">
        <Field label={t.to} className="w-full sm:w-64">
          <Select value={toId} onChange={(e) => { setToId(e.target.value); setAsk(null); }}>
            <option value="">{t.choose}</option>
            {targets.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </Select>
        </Field>
        <Button type="button" icon="check" disabled={!to || !chosen.length || pending} onClick={() => setAsk('picked')}>{fillIn(from ? t.moveSelected : t.assignSelected, { n: chosen.length })}</Button>
        {from && <Button type="button" variant="outline" icon={false} disabled={!to || pending} onClick={() => setAsk('all')}>{fillIn(t.moveAll, { name: from.name, n: total })}</Button>}
      </div>
      {ask && to && n > 0 && (
        <form onSubmit={onSubmit} className="mx-5 mb-5 flex flex-col gap-3 sm:mx-6">
          <input type="hidden" name="locale" value={locale} />
          <input type="hidden" name="toId" value={to.id} />
          <input type="hidden" name="fromId" value={from?.id ?? ''} />
          <input type="hidden" name="all" value={ask === 'all' ? '1' : ''} />
          {ask === 'picked' && chosen.map((id) => <input key={id} type="hidden" name="ids" value={id} />)}
          <Alert tone="info">{from ? fillIn(t.confirmMove, { n, from: from.name, to: to.name }) : fillIn(t.confirmAssign, { n, to: to.name })}</Alert>
          <div className="flex flex-wrap gap-2">
            <SubmitButton pending={pending} variant="accent" icon="check">{t.confirm}</SubmitButton>
            <Button type="button" variant="white" icon={false} disabled={pending} onClick={() => setAsk(null)}>{t.cancel}</Button>
          </div>
        </form>
      )}
      {total > rows.length && <p className="px-5 pb-3 text-xs text-muted sm:px-6">{fillIn(t.first, { n: rows.length, total })}</p>}
      <Table head={[
        <input key="all" type="checkbox" className="size-4 accent-primary" aria-label={t.selectAll} checked={chosen.length === rows.length} onChange={(e) => { setPicked(e.target.checked ? new Set(rows.map((r) => r.id)) : new Set()); setAsk(null); }} />,
        t.customer, t.country, d.stage, d.seriousness, t.ai, t.created,
      ]}>
        {rows.map((r) => (
          <tr key={r.id}>
            <td className="w-10"><input type="checkbox" className="size-4 accent-primary" aria-label={r.name} checked={picked.has(r.id)} onChange={() => { toggle(r.id); setAsk(null); }} /></td>
            <td>
              <a href={`/${locale}/staff/customers/${r.id}`} className="text-ink hover:text-primary">{r.name}</a>
              <span className="block text-xs text-muted"><bdi dir="ltr">{r.accountCode}</bdi>{r.company ? ` · ${r.company}` : ''}</span>
            </td>
            <td className="text-body">{r.country}</td>
            <td className="text-body">{d.stages[r.stage] ?? r.stage}</td>
            <td>{r.seriousness ? <Badge tone={r.seriousness === 'serious' ? 'success' : 'muted'}>{d.serious[r.seriousness] ?? r.seriousness}</Badge> : <span className="text-muted">—</span>}</td>
            <td className="whitespace-nowrap">
              {r.aiScore != null ? <span className={`tabular-nums ${AI_TONE[aiTone(r.aiScore)]}`} dir="ltr">{r.aiScore}</span>
                : canScore ? <button type="button" className="text-sm text-primary hover:text-accent-text disabled:text-muted" disabled={scoring} aria-busy={scoring && scoringId === r.id} onClick={() => score(r.id)}>{scoring && scoringId === r.id ? '…' : t.score}</button>
                : <span className="text-muted">—</span>}
            </td>
            <td className="whitespace-nowrap text-body">{r.created}</td>
          </tr>
        ))}
      </Table>
    </div>
  );
}
