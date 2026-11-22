'use client';

import { useRef, useState } from 'react';
import { fill } from '@/lib/i18n';
import { ButtonLink, Checkbox, Choice, Field, FormSection, Icon, Input, Select } from '@/ui';
import { CALC_MODES, estimate, fmtRange, toNumber, type CalcInput, type CalcMode } from './calc';
import type { ToolsDict } from './i18n';
import { RATES, type DestinationKey, type OriginKey } from './rates';

const DEFAULTS: CalcInput = {
  mode: 'fcl20', origin: 'guangzhou', dest: 'jeddah', containers: 1, weightKg: 500, cbm: 3, goodsUsd: 10000,
  clearance: true, delivery: false, duties: true,
};
const MODE_ICON = { fcl20: 'container', fcl40: 'container', lcl: 'ship', air: 'plane' } as const;

function read(form: HTMLFormElement): CalcInput {
  const fd = new FormData(form);
  const s = (k: string) => (typeof fd.get(k) === 'string' ? (fd.get(k) as string) : '');
  const mode = (CALC_MODES as readonly string[]).includes(s('mode')) ? (s('mode') as CalcMode) : DEFAULTS.mode;
  const origin = (s('origin') in RATES.origins ? s('origin') : DEFAULTS.origin) as OriginKey;
  const dest = (s('dest') in RATES.destinations ? s('dest') : DEFAULTS.dest) as DestinationKey;
  return {
    mode, origin, dest,
    containers: toNumber(s('containers')), weightKg: toNumber(s('weight')), cbm: toNumber(s('volume')), goodsUsd: toNumber(s('goods')),
    clearance: fd.get('clearance') === 'on', delivery: fd.get('delivery') === 'on', duties: fd.get('duties') === 'on',
  };
}

/** The website price calculator inside the portal. Rates are placeholders (modules/tools/rates.ts). */
export function PriceCalculator({ t, locale, quoteHref }: { t: ToolsDict; locale: string; quoteHref: string }) {
  const c = t.calc;
  const en = locale === 'en';
  const form = useRef<HTMLFormElement>(null);
  const [v, setV] = useState<CalcInput>(DEFAULTS);
  const r = estimate(v);
  const recalc = () => { if (form.current) setV(read(form.current)); };
  const fcl = v.mode === 'fcl20' || v.mode === 'fcl40';
  const dest = RATES.destinations[v.dest];
  const origin = RATES.origins[v.origin];
  const num = (n: number, digits = 0) => new Intl.NumberFormat('en-US', { maximumFractionDigits: digits, minimumFractionDigits: digits }).format(n);
  const chargeable = r.chargeable.kind === 'containers' ? fill(c.containersOf, { n: r.chargeable.n, size: r.chargeable.size })
    : r.chargeable.kind === 'cbm' ? fill(c.cbm, { n: num(r.chargeable.value, 1) }) : fill(c.kg, { n: num(Math.round(r.chargeable.value)) });
  const taxNote = r.tax === 'tariff' ? c.tariffNote : r.tax ? (en ? r.tax.labelEn : r.tax.labelAr) : null;

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
      <form ref={form} onChange={recalc} onInput={recalc} onSubmit={(e) => e.preventDefault()} className="flex min-w-0 flex-col gap-8 rounded-xs bg-white p-5 sm:p-8" noValidate>
        <FormSection title={`01 · ${c.secMode}`}>
          <Choice name="mode" cols={4} defaultValue={DEFAULTS.mode}
            options={CALC_MODES.map((m) => ({ value: m, label: c.modes[m][0], hint: c.modes[m][1], icon: MODE_ICON[m] }))} />
        </FormSection>

        <FormSection title={`02 · ${c.secRoute}`}>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <Field label={c.origin}>
              <Select name="origin" defaultValue={DEFAULTS.origin}>
                {Object.entries(RATES.origins).map(([k, o]) => <option key={k} value={k}>{en ? o.nameEn : o.nameAr}</option>)}
              </Select>
            </Field>
            <Field label={c.dest}>
              <Select name="dest" defaultValue={DEFAULTS.dest}>
                {Object.entries(RATES.destinations).map(([k, d]) => <option key={k} value={k}>{en ? d.nameEn : d.nameAr}</option>)}
              </Select>
            </Field>
          </div>
        </FormSection>

        <FormSection title={`03 · ${c.secCargo}`}>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div hidden={!fcl}>
              <Field label={c.containers}><Input name="containers" type="number" defaultValue={String(DEFAULTS.containers)} /></Field>
            </div>
            <div hidden={fcl}>
              <Field label={c.weight}><Input name="weight" type="number" step="0.01" defaultValue={String(DEFAULTS.weightKg)} /></Field>
            </div>
            <div hidden={fcl}>
              <Field label={c.volume}><Input name="volume" type="number" step="0.01" defaultValue={String(DEFAULTS.cbm)} /></Field>
            </div>
            <Field label={c.goods} hint={c.goodsHint}><Input name="goods" type="number" step="0.01" defaultValue={String(DEFAULTS.goodsUsd)} /></Field>
          </div>
        </FormSection>

        <FormSection title={`04 · ${c.secExtras}`}>
          <div className="flex flex-col gap-3">
            {([['clearance', c.clearance, c.clearanceHint], ['delivery', c.delivery, c.deliveryHint], ['duties', c.duties, c.dutiesHint]] as const).map(([name, label, hint]) => (
              <div key={name} className="flex flex-col gap-1 rounded-xs bg-bg p-4">
                <Checkbox name={name} defaultChecked={DEFAULTS[name]} label={<span className="text-[15px]">{label}</span>} />
                <span className="ps-6 text-xs text-muted">{hint}</span>
              </div>
            ))}
          </div>
        </FormSection>
      </form>

      <aside className="flex flex-col gap-4 lg:sticky lg:top-4 lg:self-start" aria-live="polite">
        <section className="flex flex-col gap-5 rounded-xs bg-primary p-5 text-white sm:p-6">
          <div className="flex flex-col gap-2">
            <p className="text-sm text-white/80">{c.result}</p>
            <p className="text-[34px] leading-tight"><bdi dir="ltr">{fmtRange(r.total, 'USD')}</bdi> <span className="text-base text-white/80">{c.usd}</span></p>
            <p className="text-lg text-white/90"><bdi dir="ltr">{fmtRange(r.total, 'SAR')}</bdi> <span className="text-sm text-white/70">{c.sar}</span></p>
            <p className="text-xs text-white/70">{en ? origin.nameEn : origin.nameAr} {en ? '→' : '←'} {en ? dest.nameEn : dest.nameAr}{taxNote ? ` · ${taxNote}` : ''}</p>
          </div>
          <dl className="grid grid-cols-2 gap-[5px]">
            <div className="flex flex-col gap-1 rounded-xs bg-white/10 p-3"><dt className="text-xs text-white/70">{c.transit}</dt><dd className="text-[15px]">{en ? r.transit.en : r.transit.ar}</dd></div>
            <div className="flex flex-col gap-1 rounded-xs bg-white/10 p-3"><dt className="text-xs text-white/70">{c.chargeable}</dt><dd className="text-[15px]">{chargeable}</dd></div>
          </dl>
          <ButtonLink href={quoteHref} variant="accent" icon="arrow-up-right" full>{c.requestQuote}</ButtonLink>
        </section>

        <section className="flex flex-col gap-4 rounded-xs bg-white p-5 sm:p-6">
          <h2 className="text-xl text-ink">{c.breakdown}</h2>
          <ul className="flex flex-col">
            {r.lines.map((l) => (
              <li key={l.key} className="flex items-center justify-between gap-4 border-b border-line py-3 text-sm last:border-0">
                <span className="text-body">{c.lines[l.key]}</span>
                <span className="text-end text-ink">{l.range ? <><bdi dir="ltr">{fmtRange(l.range, 'USD')}</bdi> <span className="text-xs text-muted">{c.usd}</span></> : <span className="text-muted">{c.byTariff}</span>}</span>
              </li>
            ))}
          </ul>
          <p className="flex items-start gap-2 text-xs leading-relaxed text-muted"><Icon name="info" size={16} className="mt-0.5 shrink-0" />{c.disclaimer}</p>
          <p className="text-xs leading-relaxed text-accent-text">{c.placeholder}</p>
        </section>
      </aside>
    </div>
  );
}
