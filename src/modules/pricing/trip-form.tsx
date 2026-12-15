'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition, type FormEvent, type ReactNode } from 'react';
import { fill } from '@/lib/i18n';
import { CURRENCIES } from '@/modules/orders/schema';
import { Alert, Button, cx, Field, Icon, Input, Money, Select, StepNo, Textarea, type IconName } from '@/ui';
import { SubmitButton, useFormAction } from '@/ui/client';
import { toast } from '@/ui/toast';
import { tripCommandAction, tripSaveAction, type PricingState } from './actions';
import { fmtDay, pricingDict } from './i18n';
import { MONEY_FIELDS, transitDays, tripFromForm, type MoneyField, type Problem, type TripInput } from './parse';
import { portLabel, type PriceLang } from './ports';

type Values = Record<keyof TripInput, string>;
export type TripLists = { dests: string[]; loads: string[]; carriers: string[] }; // stored values
const OTHER = '__other';
const ICONS: IconName[] = ['route', 'calendar', 'container', 'invoice', 'check'];
const PRICES: MoneyField[] = ['price20', 'price40'];
const FEES: MoneyField[] = ['acdFee', 'truckingFee', 'portFee'];
/** The problems that keep the form on each step. */
const STEP_PROBLEMS: Problem[][] = [['dest', 'load', 'carrier'], ['depart', 'arrive', 'arriveBefore'], ['price', ...PRICES], FEES, []];
const curOf = (f: MoneyField) => MONEY_FIELDS.find(([k]) => k === f)![1];

const toValues = (v: TripInput): Values => Object.fromEntries(Object.entries(v).map(([k, x]) => [k, x == null ? '' : MONEY_FIELDS.some(([f]) => f === k) ? String(Number(x)) : x])) as Values;

/**
 * Add or edit one trip in five short steps: route, dates, container prices, fees, review. Each step is checked before the
 * next one opens; when editing, every step is open from the start and the trip can be saved from any of them.
 */
export function TripForm({ lang, locale, base, id, trip, lists, today }: { lang: PriceLang; locale: string; base: string; id?: string; trip: TripInput; lists: TripLists; today: string }) {
  const t = pricingDict(lang);
  const w = t.wizard;
  const router = useRouter();
  const last = STEP_PROBLEMS.length - 1;
  const [v, setV] = useState<Values>(() => toValues(trip));
  const [other, setOther] = useState({ destPort: false, loadPort: false });
  const [step, setStep] = useState(0);
  const [reached, setReached] = useState(id ? last : 0);
  const [tried, setTried] = useState(false);
  const [state, onSubmit, pending] = useFormAction<PricingState>(tripSaveAction, null);
  useEffect(() => { if (state?.ok) router.push(base); }, [state, router, base]);

  const set = (k: keyof TripInput) => (x: string) => setV((o) => ({ ...o, [k]: x }));
  const fd = new FormData();
  for (const [k, x] of Object.entries(v)) fd.set(k, x);
  const { trip: parsed, problems } = tripFromForm(fd);
  const stepOf = (p: Problem) => STEP_PROBLEMS.findIndex((l) => l.includes(p));
  const bad = (...ps: Problem[]) => { const p = tried ? ps.find((x) => problems.includes(x)) : undefined; return p ? (p === 'depart' ? w.needDepart : t.problems[p]) : undefined; };
  const go = (n: number) => { setTried(false); setStep(n); setReached((r) => Math.max(r, n)); };
  const firstBad = (upTo: number) => { const s = problems.map(stepOf).filter((n) => n <= upTo); return s.length ? Math.min(...s) : -1; };
  const submit = (e: FormEvent<HTMLFormElement>) => {
    const save = step === last || (e.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'save';
    const stop = firstBad(save ? last : step);
    if (stop >= 0) { e.preventDefault(); setStep(stop); setTried(true); return; }
    if (save) { onSubmit(e); return; }
    e.preventDefault();
    go(step + 1);
  };

  const money = (f: MoneyField, label: string, hint?: string) => {
    const c = curOf(f);
    const error = bad(f, ...(f === 'price20' ? ['price' as const] : []));
    return (
      <Field key={f} label={label} hint={hint} error={error} optional={w.optional}>
        <span dir="ltr" className="flex gap-2">
          <Input type="number" step="0.01" value={v[f]} onChange={(e) => set(f)(e.target.value)} aria-label={label} aria-invalid={error ? true : undefined} placeholder="0" className="min-w-0 flex-1" />
          <Select value={v[c]} onChange={(e) => set(c)(e.target.value)} aria-label={`${label}: ${t.currency}`} className="w-28 shrink-0">{CURRENCIES.map((x) => <option key={x} value={x}>{x}</option>)}</Select>
        </span>
      </Field>
    );
  };
  const port = (k: 'destPort' | 'loadPort', label: string, list: string[], problem: Problem) => {
    const known = list.includes(v[k]);
    const typing = other[k] || (!!v[k] && !known);
    return (
      <Field label={label} error={bad(problem)}>
        <Select value={typing ? OTHER : v[k]} aria-invalid={bad(problem) ? true : undefined}
          onChange={(e) => { const o = e.target.value === OTHER; setOther((x) => ({ ...x, [k]: o })); set(k)(o ? '' : e.target.value); }}>
          <option value="" disabled>{w.choose}</option>
          {list.map((p) => <option key={p} value={p}>{portLabel(p, lang)}</option>)}
          <option value={OTHER}>{w.otherPort}</option>
        </Select>
        {typing && <Input value={v[k]} onChange={(e) => set(k)(e.target.value)} maxLength={80} placeholder={w.portName} aria-label={w.portName} autoFocus={other[k]} />}
      </Field>
    );
  };
  const days = transitDays(v.departOn, v.arriveOn || null);
  const amount = (f: MoneyField) => (parsed[f] == null ? <span className="text-muted">—</span> : <Money amount={parsed[f]!} currency={parsed[curOf(f)]} />);
  const review: { step: number; rows: [string, ReactNode][] }[] = [
    { step: 0, rows: [[t.cols.load, portLabel(parsed.loadPort, lang)], [t.cols.dest, portLabel(parsed.destPort, lang)], [t.cols.carrier, <bdi key="c" dir="ltr">{parsed.carrier || '—'}</bdi>]] },
    { step: 1, rows: [[t.cols.depart, fmtDay(parsed.departOn, lang)], [t.cols.arrive, fmtDay(parsed.arriveOn, lang)], [t.cols.transit, days == null ? '—' : fill(t.days, { n: days })]] },
    { step: 2, rows: [[t.cols.p20, amount('price20')], [t.cols.p40, amount('price40')]] },
    { step: 3, rows: [[t.cols.acd, amount('acdFee')], [t.cols.trucking, amount('truckingFee')], [t.cols.portFee, amount('portFee')]] },
  ];

  return (
    <form onSubmit={submit} noValidate className="flex max-w-4xl flex-col rounded-xs bg-white">
      <input type="hidden" name="locale" value={locale} /><input type="hidden" name="lang" value={lang} />
      {id && <input type="hidden" name="id" value={id} />}
      {Object.entries(v).map(([k, x]) => <input key={k} type="hidden" name={k} value={x} />)}

      <ol className="grid grid-cols-5 gap-[5px] border-b border-line p-3 sm:p-4">
        {w.steps.map(([title], i) => (
          <li key={title} className="min-w-0">
            <button type="button" disabled={i > reached || i === step} aria-current={i === step ? 'step' : undefined} aria-label={title}
              onClick={() => { const s = i > step ? firstBad(i - 1) : -1; if (s >= 0) { setStep(s); setTried(true); } else go(i); }}
              className={cx('flex h-12 w-full items-center justify-center gap-2 rounded-xs px-2 text-sm transition-colors', i === step ? 'bg-primary text-white' : i <= reached ? 'bg-tint text-primary hover:bg-primary hover:text-white' : 'bg-bg text-muted')}>
              <Icon name={i < step && i !== last ? 'check' : ICONS[i]} size={18} className="shrink-0" /><span className="hidden truncate sm:inline">{title}</span>
            </button>
          </li>
        ))}
      </ol>

      <div className="flex min-h-[300px] flex-col gap-6 p-5 sm:p-8">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div className="flex flex-col gap-1.5">
            <h2 className="text-2xl text-ink">{w.steps[step][0]}</h2>
            {w.steps[step][1] && <p className="text-sm text-body">{w.steps[step][1]}</p>}
          </div>
          <span dir="ltr"><StepNo n={step + 1} of={last + 1} /></span>
        </div>

        {step === 0 && (
          <div className="grid gap-5 sm:grid-cols-2">
            {port('loadPort', t.cols.load, lists.loads, 'load')}
            {port('destPort', t.cols.dest, lists.dests, 'dest')}
            <Field label={t.cols.carrier} error={bad('carrier')}>
              <Input value={v.carrier} onChange={(e) => set('carrier')(e.target.value.toUpperCase())} list="pt-carriers" maxLength={60} dir="ltr" placeholder="PIL, CMA, MSC" autoComplete="off" aria-invalid={bad('carrier') ? true : undefined} />
            </Field>
            <datalist id="pt-carriers">{lists.carriers.map((x) => <option key={x} value={x} />)}</datalist>
          </div>
        )}
        {step === 1 && (
          <>
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label={t.cols.depart} error={bad('depart')}><Input type="date" value={v.departOn} onChange={(e) => set('departOn')(e.target.value)} aria-invalid={bad('depart') ? true : undefined} /></Field>
              <Field label={t.cols.arrive} optional={w.optional} error={bad('arrive', 'arriveBefore')}><Input type="date" value={v.arriveOn} min={v.departOn || undefined} onChange={(e) => set('arriveOn')(e.target.value)} aria-invalid={bad('arrive', 'arriveBefore') ? true : undefined} /></Field>
            </div>
            {days != null && days >= 0 && <p className="text-sm text-body">{t.cols.transit}: <span className="text-ink">{fill(t.days, { n: days })}</span></p>}
            {v.departOn && v.departOn < today && <Alert tone="warning">{w.past}</Alert>}
          </>
        )}
        {step === 2 && <div className="grid gap-5 sm:grid-cols-2">{money('price20', t.cols.p20)}{money('price40', t.cols.p40)}</div>}
        {step === 3 && <div className="grid gap-5 sm:grid-cols-2">{money('acdFee', t.cols.acd, w.perShipment)}{money('truckingFee', t.cols.trucking, w.perContainer)}{money('portFee', t.cols.portFee, w.perContainer)}</div>}
        {step === last && (
          <>
            <div className="grid gap-[5px] sm:grid-cols-2">
              {review.map((b) => (
                <section key={b.step} className="flex flex-col gap-3 rounded-xs bg-bg p-4">
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="text-base text-ink">{w.steps[b.step][0]}</h3>
                    <button type="button" onClick={() => go(b.step)} className="text-sm text-primary hover:text-accent-text">{t.edit}</button>
                  </div>
                  <dl className="flex flex-col gap-2 text-sm">
                    {b.rows.map(([label, value]) => <div key={label} className="flex items-baseline justify-between gap-3"><dt className="text-muted">{label}</dt><dd className="text-end text-ink">{value}</dd></div>)}
                  </dl>
                </section>
              ))}
            </div>
            <Field label={t.cols.note} hint={w.noteHint} optional={w.optional}><Textarea value={v.note} onChange={(e) => set('note')(e.target.value)} maxLength={500} className="min-h-20" /></Field>
            {v.departOn < today && <Alert tone="warning">{w.past}</Alert>}
          </>
        )}
        {state?.error && <Alert>{state.error}</Alert>}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line p-5 sm:px-8">
        {step > 0 ? <Button type="button" variant="white" onClick={() => go(step - 1)}>{w.back}</Button> : <span />}
        <div className="flex flex-wrap gap-2">
          {id && step < last && <SubmitButton pending={pending} variant="white" value="save" icon="check">{t.save}</SubmitButton>}
          {step < last ? <Button type="submit">{w.next}</Button> : <SubmitButton pending={pending} variant="accent" value="save" icon="check">{id ? t.save : w.publish}</SubmitButton>}
        </div>
      </div>
    </form>
  );
}

/** Hide / show and delete, on the trip's own page. */
export function TripCommands({ lang, locale, base, id, hidden }: { lang: PriceLang; locale: string; base: string; id: string; hidden: boolean }) {
  const t = pricingDict(lang);
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = (cmd: 'hide' | 'show' | 'delete') => {
    if (cmd === 'delete' && !window.confirm(t.confirmDelete)) return;
    start(async () => {
      const fd = new FormData();
      fd.set('locale', locale); fd.set('lang', lang); fd.set('id', id); fd.set('cmd', cmd);
      const r = await tripCommandAction(fd) as { ok?: string; error?: string } | null;
      if (r?.error) { toast('error', r.error); return; }
      toast('success', r?.ok);
      if (cmd === 'delete') router.push(base); else router.refresh();
    });
  };
  return (
    <div className="mt-4 flex flex-wrap gap-2">
      <Button type="button" variant="white" size="sm" disabled={pending} onClick={() => run(hidden ? 'show' : 'hide')}>{hidden ? t.show : t.hide}</Button>
      <Button type="button" variant="white" size="sm" disabled={pending} onClick={() => run('delete')} className="text-accent-text">{t.delete}</Button>
    </div>
  );
}
