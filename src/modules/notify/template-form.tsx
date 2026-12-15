'use client';

import { useState } from 'react';
import { Field, Input, Textarea } from '@/ui';
import { SubmitButton, useFormAction } from '@/ui/client';
import type { TemplatesDict } from './admin-i18n';
import { BODY_MAX, TITLE_MAX, defaultTemplate, renderEvent, sampleVars, unknownPlaceholders } from './custom';
import { saveTemplateAction, type TemplateState } from './template-actions';

type Text = { title: string; body: string };
const LANGS = ['ar', 'en'] as const;
const norm = (v: string) => v.replace(/\s+/g, ' ').trim();

/**
 * Editor of one customer notification: title and text per language, the placeholders it may use, and a live preview
 * with sample values (the same functions the server uses, so the preview is what the customer will read).
 */
export function TemplateForm({ t, locale, event, vars, current }: { t: TemplatesDict; locale: string; event: string; vars: string[]; current: { ar: Text; en: Text } }) {
  const [, onSubmit, pending] = useFormAction<TemplateState>(saveTemplateAction, null);
  const [v, setV] = useState(current);
  const set = (l: 'ar' | 'en', k: keyof Text, val: string) => setV((x) => ({ ...x, [l]: { ...x[l], [k]: val } }));
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-6" noValidate>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="event" value={event} />
      <div className="flex flex-col gap-2">
        <span className="text-xs text-muted">{t.vars}</span>
        {vars.length ? (
          <ul className="flex flex-wrap gap-2">
            {vars.map((k) => <li key={k} className="inline-flex items-center gap-2 rounded-xs bg-bg px-2.5 py-1.5 text-xs text-body"><bdi dir="ltr" className="text-primary">{`{${k}}`}</bdi>{t.varNames[k] ?? k}</li>)}
          </ul>
        ) : <span className="text-sm text-body">{t.noVars}</span>}
        <span className="text-xs text-muted">{t.varsHint} {t.emptyHint}</span>
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        {LANGS.map((l) => {
          const def = defaultTemplate(event, l);
          const title = norm(v[l].title);
          const body = norm(v[l].body);
          const bad = [...unknownPlaceholders(title, vars), ...unknownPlaceholders(body, vars)];
          // same rule as the save: a box left empty or equal to the original keeps the original wording
          const shown = renderEvent(event, sampleVars(event, l), l, { title: title === def.title ? '' : title, body: body === def.body ? '' : body });
          const dir = l === 'en' ? 'ltr' : 'rtl';
          return (
            <div key={l} className="flex flex-col gap-3">
              <span className="text-sm text-ink">{l === 'en' ? t.english : t.arabic}</span>
              <Field label={t.fTitle}><Input name={`title_${l}`} value={v[l].title} onChange={(e) => set(l, 'title', e.target.value)} placeholder={def.title} maxLength={TITLE_MAX} dir={dir} /></Field>
              <Field label={t.fBody} error={bad.length ? t.errUnknown.replace('{list}', bad.join(' ')) : undefined}>
                <Textarea name={`body_${l}`} value={v[l].body} onChange={(e) => set(l, 'body', e.target.value)} placeholder={def.body} maxLength={BODY_MAX} dir={dir} className="min-h-32" />
              </Field>
              <div className="flex flex-col gap-1.5 rounded-xs bg-bg p-4" dir={dir}>
                <span className="text-xs text-muted" dir="auto">{t.preview}</span>
                <span className="text-[15px] text-ink">{shown.title}</span>
                <span className="text-sm leading-relaxed text-body">
                  {shown.parts.map((x, i) => (typeof x === 'string' ? <span key={i}>{x}</span> : <bdi key={i} dir="ltr" className="text-ink">{x.c}</bdi>))}
                </span>
              </div>
            </div>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton pending={pending} variant="accent" icon="check">{t.save}</SubmitButton>
        <SubmitButton pending={pending} variant="outline" icon={false} name="intent" value="reset">{t.reset}</SubmitButton>
      </div>
    </form>
  );
}
