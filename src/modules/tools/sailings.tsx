'use client';

import { useRef, useState } from 'react';
import { fill } from '@/lib/i18n';
import { ButtonLink, Choice, Field, FormSection, Icon, Input, Select } from '@/ui';
import type { ToolsDict } from './i18n';
import { fmtAmount, fmtRange, quote, toNumber, type PriceFeed, type Quote } from './sailing-calc';

const MODES = ['20', '40', 'lcl', 'air'] as const;
type Mode = (typeof MODES)[number];
const ICON = { '20': 'container', '40': 'container', lcl: 'ship', air: 'plane' } as const;
const NONE: Quote = { options: [], lines: [], total: [], days: null };

/**
 * The portal price calculator: container prices straight from the price board's available sailings. A route or a shipping
 * method without a published price never shows a number, only the way to ask for a quote.
 */
export function SailingCalculator({ t, locale, feed, quoteHref }: { t: ToolsDict; locale: string; feed: PriceFeed; quoteHref: string }) {
  const c = t.calc.live;
  const en = locale !== 'ar';
  const form = useRef<HTMLFormElement>(null);
  const [v, setV] = useState({ mode: '20' as Mode, dest: (feed.sailings.find((s) => s.p20) ?? feed.sailings[0])?.dest ?? feed.dests[0] ?? '', load: '', n: 1 });
  const name = (code: string) => feed.ports[code]?.[en ? 'en' : 'ar'] ?? code;
  const day = (d: string | null) => (d ? new Intl.DateTimeFormat(en ? 'en-GB' : 'ar-u-nu-latn', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`)) : '—');

  const { mode, dest, load } = v;
  const fcl = mode === '20' || mode === '40';
  const r = fcl ? quote(feed.sailings, { size: mode, dest, load, n: v.n }) : NONE;
  const priced = r.total.length > 0;
  const recalc = () => {
    if (!form.current) return;
    const fd = new FormData(form.current);
    const s = (k: string) => String(fd.get(k) ?? '');
    setV({ mode: MODES.find((m) => m === s('mode')) ?? '20', dest: s('dest'), load: s('load'), n: toNumber(s('containers')) });
  };
  const first = r.options[0]?.sailing;

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
      <div className="flex min-w-0 flex-col gap-5">
        <form ref={form} onChange={recalc} onInput={recalc} onSubmit={(e) => e.preventDefault()} className="flex min-w-0 flex-col gap-8 rounded-xs bg-white p-5 sm:p-8" noValidate>
          <FormSection title={`01 · ${c.modeLabel}`}>
            <Choice name="mode" cols={4} defaultValue="20" options={MODES.map((m) => ({ value: m, label: c.modes[m][0], hint: c.modes[m][1], icon: ICON[m] }))} />
          </FormSection>
          <FormSection title={`02 · ${t.calc.secRoute}`}>
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
              <Field label={c.dest}>
                <Select name="dest" value={dest} onChange={() => undefined}>{feed.dests.map((d) => <option key={d} value={d}>{name(d)}</option>)}</Select>
              </Field>
              <Field label={c.load}>
                <Select name="load" value={load} onChange={() => undefined}>
                  <option value="">{c.anyLoad}</option>
                  {feed.loads.map((d) => <option key={d} value={d}>{name(d)}</option>)}
                </Select>
              </Field>
              <div hidden={!fcl}><Field label={c.containers}><Input name="containers" type="number" min={1} defaultValue="1" /></Field></div>
            </div>
          </FormSection>
        </form>

        {priced && <section className="flex min-w-0 flex-col gap-4 rounded-xs bg-white p-5 sm:p-6">
          <h2 className="text-xl text-ink">{c.sailings} ({r.options.length})</h2>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-sm">
                <thead><tr className="text-start text-xs text-muted">{[c.load, c.carrier, c.depart, c.arrive, c.transit, c.price].map((h) => <th key={h} className="border-b border-line py-2 pe-3 text-start font-normal">{h}</th>)}</tr></thead>
                <tbody>
                  {r.options.map(({ sailing: s, freight }, i) => (
                    <tr key={i} className="border-b border-line last:border-0">
                      <td className="py-3 pe-3 text-ink">{name(s.load)}</td>
                      <td className="py-3 pe-3 text-body">{s.carrier}</td>
                      <td className="py-3 pe-3 text-body">{day(s.departOn)}</td>
                      <td className="py-3 pe-3 text-body">{day(s.arriveOn)}</td>
                      <td className="py-3 pe-3 text-body">{s.days != null ? fill(c.days, { n: s.days }) : '—'}</td>
                      <td className="py-3 text-ink"><bdi dir="ltr">{fmtAmount(freight.amount)}</bdi> <span className="text-xs text-muted">{freight.cur}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
        </section>}
      </div>

      <aside className="flex flex-col gap-4 lg:sticky lg:top-4 lg:self-start" aria-live="polite">
        <section className="flex flex-col gap-5 rounded-xs bg-primary p-5 text-white sm:p-6">
          <div className="flex flex-col gap-2">
            {priced && <p className="text-sm text-white/80">{c.total}</p>}
            {priced ? r.total.map((m, i) => (
              <p key={m.cur} className={i ? 'text-lg text-white/90' : 'text-[34px] leading-tight'}>{i ? '+ ' : ''}<bdi dir="ltr">{fmtRange(m.range)}</bdi> <span className={i ? 'text-sm text-white/70' : 'text-base text-white/80'}>{m.cur}</span></p>
            )) : <><p className="text-[28px] leading-tight">{c.noPrice}</p><p className="text-sm leading-relaxed text-white/80">{c.noPriceSub}</p></>}
            <p className="text-xs text-white/70">{load ? name(load) : c.anyLoad} {en ? '→' : '←'} {name(dest)} · {fcl ? `${Math.max(1, Math.round(v.n) || 1)} × ` : ''}{c.modes[mode][1]}</p>
          </div>
          {priced && <dl className="grid grid-cols-2 gap-[5px]">
            <div className="flex flex-col gap-1 rounded-xs bg-white/10 p-3"><dt className="text-xs text-white/70">{c.transit}</dt><dd className="text-[15px]">{r.days ? fill(c.days, { n: r.days[0] === r.days[1] ? r.days[0] : `${r.days[0]}–${r.days[1]}` }) : '—'}</dd></div>
            <div className="flex flex-col gap-1 rounded-xs bg-white/10 p-3"><dt className="text-xs text-white/70">{c.next}</dt><dd className="text-[15px]">{first ? `${day(first.departOn)} · ${first.carrier}` : '—'}</dd></div>
          </dl>}
          <ButtonLink href={quoteHref} variant="accent" icon="arrow-up-right" full>{t.calc.requestQuote}</ButtonLink>
        </section>

        {priced && <section className="flex flex-col gap-4 rounded-xs bg-white p-5 sm:p-6">
          <h2 className="text-xl text-ink">{t.calc.breakdown}</h2>
          <ul className="flex flex-col">
            {r.lines.map((l) => (
              <li key={`${l.key}${l.cur}`} className="flex items-center justify-between gap-4 border-b border-line py-3 text-sm last:border-0">
                <span className="text-body">{c.lines[l.key]}</span>
                <span className="text-end text-ink"><bdi dir="ltr">{fmtRange(l.range)}</bdi> <span className="text-xs text-muted">{l.cur}</span></span>
              </li>
            ))}
          </ul>
          <p className="flex items-start gap-2 text-xs leading-relaxed text-muted"><Icon name="info" size={16} className="mt-0.5 shrink-0" />{c.note}</p>
        </section>}
      </aside>
    </div>
  );
}
