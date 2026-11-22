'use client';

import { useState, type FormEvent } from 'react';
import { fill } from '@/lib/i18n';
import { Alert, Button, Field, Icon, Input, cx } from '@/ui';
import type { ToolsDict } from './i18n';
import { AIRLINE_PREFIXES, CHECKS, TRACKERS, cleanNo, type TrackKind } from './track';

/**
 * Same as the website track page: checks the number, opens the independent track-trace site in a new tab
 * (inside the click, so pop-up blockers allow it), then copies the number for pasting there.
 */
export function Tracker({ t }: { t: ToolsDict }) {
  const k = t.track;
  const [kind, setKind] = useState<TrackKind>('air');
  const [value, setValue] = useState('');
  const [msg, setMsg] = useState<{ tone: 'danger' | 'success' | 'warning'; text: string } | null>(null);
  const sea = kind !== 'air';
  const digits = cleanNo(value).replace(/-/g, '');
  const prefix = kind === 'air' && /^\d{3}/.test(digits) ? digits.slice(0, 3) : null;
  const airline = prefix ? AIRLINE_PREFIXES.find((a) => a.prefix === prefix) : null;

  const switchTo = (next: TrackKind) => { setKind(next); setValue(''); setMsg(null); };

  async function submit(e: FormEvent) {
    e.preventDefault();
    const r = CHECKS[kind](cleanNo(value));
    if (!r.ok) { setMsg({ tone: 'danger', text: k[r.msg] }); return; }
    setValue(r.value);
    window.open(TRACKERS[kind], '_blank', 'noopener');
    let copied = false;
    try { await navigator.clipboard.writeText(r.value); copied = true; } catch { /* clipboard blocked */ }
    const n = `⁦${r.value}⁩`; // keep the number left-to-right inside the Arabic sentence
    setMsg({ tone: r.warn ? 'warning' : 'success', text: `${r.warn ? `${k[r.warn]} ` : ''}${fill(copied ? k.copied : k.notCopied, { n })}` });
  }

  const tab = (on: boolean) => cx('flex flex-1 items-start gap-3 rounded-xs border p-4 text-start transition-colors', on ? 'border-primary bg-tint' : 'border-transparent bg-bg hover:bg-tint');
  const label = kind === 'air' ? k.awb : kind === 'container' ? k.container : k.bol;
  const hint = kind === 'air' ? k.awbHint : kind === 'container' ? k.containerHint : k.bolHint;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2 sm:flex-row" role="radiogroup">
        <button type="button" role="radio" aria-checked={!sea} onClick={() => switchTo('air')} className={tab(!sea)}>
          <Icon name="plane" className="mt-0.5 text-primary" />
          <span className="flex flex-col gap-0.5"><span className="text-[15px] text-ink">{k.air}</span><span className="text-xs text-muted">{k.airSub}</span></span>
        </button>
        <button type="button" role="radio" aria-checked={sea} onClick={() => !sea && switchTo('container')} className={tab(sea)}>
          <Icon name="ship" className="mt-0.5 text-primary" />
          <span className="flex flex-col gap-0.5"><span className="text-[15px] text-ink">{k.sea}</span><span className="text-xs text-muted">{k.seaSub}</span></span>
        </button>
      </div>

      {sea && (
        <div className="flex gap-1 self-start rounded-xs bg-bg p-1" role="radiogroup">
          {(['container', 'bol'] as const).map((x) => (
            <button key={x} type="button" role="radio" aria-checked={kind === x} onClick={() => switchTo(x)}
              className={cx('rounded-xs px-4 py-2 text-sm transition-colors', kind === x ? 'bg-primary text-white' : 'text-ink hover:bg-tint')}>
              {x === 'container' ? k.container : k.bol}
            </button>
          ))}
        </div>
      )}

      <form onSubmit={submit} className="flex flex-col gap-3" noValidate>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
          <Field label={label} hint={hint} className="flex-1">
            <Input value={value} onChange={(e) => { setValue(e.target.value); setMsg(null); }} dir="ltr" autoComplete="off" spellCheck={false}
              inputMode={kind === 'air' ? 'numeric' : 'text'} placeholder={kind === 'air' ? '176-12345675' : kind === 'container' ? 'MSCU1234566' : 'MEDU1234567'}
              className="text-start uppercase" aria-invalid={msg?.tone === 'danger'} />
          </Field>
          <Button type="submit" variant="accent" icon="external-link" className="sm:mt-7">{k.submit}</Button>
        </div>
        {kind === 'air' && prefix && (
          <p className="text-xs text-primary">{airline ? fill(k.airline, { name: airline.name }) : <span className="text-muted">{fill(k.airlineUnknown, { p: prefix })}</span>}</p>
        )}
        {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      </form>

      {kind === 'air' && (
        <div className="flex flex-col gap-2">
          <span className="text-xs text-muted">{k.prefixes}</span>
          <ul className="flex flex-wrap gap-1.5">
            {AIRLINE_PREFIXES.map((a) => (
              <li key={a.prefix} className="rounded-xs bg-bg px-2.5 py-1 text-xs text-ink"><bdi dir="ltr" className="text-primary">{a.prefix}</bdi> {a.name}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
