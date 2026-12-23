'use client';

import { FileUpload } from '@/ui/upload';
import { Group } from './form-bits';
import { dict } from './i18n';
import { DOC_FIELD, SHIPMENT_DOCS, shippingCertificate } from './required-docs';

export function PackingTemplate({ locale, customerId, error }: { locale: string; customerId?: string; error?: string }) {
  const m = dict(locale);
  return (
    <div className="flex flex-col gap-3 rounded-xs bg-bg p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-body">{m.shipping.templateHint}</p>
        <a href="/templates/fxl-packing-list-v2.xlsx" download="FXL-packing-list.xlsx" className="border-b border-primary pb-0.5 text-sm text-primary hover:text-accent-text">{m.docs.packingTemplate}</a>
      </div>
      <Group label={m.customs.docPacking + ' (Excel) *'} error={error}>
        <FileUpload name="docPacking" kind="packing" locale={locale} customerId={customerId} multiple={false} accept=".xlsx,.xls" compact />
      </Group>
    </div>
  );
}

/** Shipping requests use one optional certificate keyed by destination. Customs and direct shipment entry keep their own requirements. */
export function OrderDocs({ locale, country, customerId, required, shipping, only, skipPacking, errors }: {
  locale: string; country?: string; customerId?: string; required?: boolean; shipping?: boolean; only?: boolean; skipPacking?: boolean; errors?: Record<string, string>;
}) {
  const { customs:c, common } = dict(locale);
  const cert = shippingCertificate(country);
  const optional = (label:string) => shipping ? label + ' (' + common.optional + ')' : label;
  const up = { locale, customerId, compact: true };
  return (
    <div className="grid gap-5 md:grid-cols-2">
      {SHIPMENT_DOCS.filter((k) => (!skipPacking || k !== 'packing') && (!shipping || k !== 'origin')).map((k) => {
        const f = DOC_FIELD[k];
        return <Group key={k} label={required ? `${c[f]} *` : c[f]} error={errors?.[f]}><FileUpload name={f} kind={k} {...up} /></Group>;
      })}
      {!only && <Group label={optional(c.docBl)}><FileUpload name="docBl" kind="bl" {...up} /></Group>}
      {shipping && <Group key={country} label={optional(c[cert.label])} hint={cert.kind === 'acd' ? c.docAcdHint : undefined}>
        <FileUpload name={cert.field} kind={cert.kind} {...up} />
      </Group>}
      {!shipping && !only && (country === 'SD'
        ? <Group label={c.docAcd} hint={c.docAcdHint}><FileUpload key="acd" name="docAcd" kind="acd" {...up} /></Group>
        : <Group label={country === 'SA' ? c.docSaber : c.docCert}><FileUpload key={country === 'SA' ? 'saber' : 'cert'} name="docCert" kind="certificate" {...up} /></Group>)}
    </div>
  );
}
