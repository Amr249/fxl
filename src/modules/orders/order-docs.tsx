'use client';

import { FileUpload } from '@/ui/upload';
import { Group } from './form-bits';
import { dict } from './i18n';
import { DOC_FIELD, SHIPMENT_DOCS } from './required-docs';

/**
 * Document uploads of the request forms: the four documents of every shipment (`required` marks them; the schema refuses a
 * shipping request without them), then the bill of lading and the certificate that follows the destination: SABER for Saudi
 * Arabia, ACD for Sudan (its own field: it goes to the order's ACD section), other certificates elsewhere. Changing the country
 * empties that box, so a file is never sent as the wrong certificate. `only` = the four alone;
 * `skipPacking` = the form asks for the packing list itself, by its method. Read on the server by docs.ts.
 */
export function OrderDocs({ locale, country, customerId, required, only, skipPacking, errors }: {
  locale: string; country?: string; customerId?: string; required?: boolean; only?: boolean; skipPacking?: boolean; errors?: Record<string, string>;
}) {
  const c = dict(locale).customs;
  const up = { locale, customerId, compact: true };
  return (
    <div className="grid gap-5 md:grid-cols-2">
      {SHIPMENT_DOCS.filter((k) => !skipPacking || k !== 'packing').map((k) => {
        const f = DOC_FIELD[k];
        return <Group key={k} label={required ? `${c[f]} *` : c[f]} error={errors?.[f]}><FileUpload name={f} kind={k} {...up} /></Group>;
      })}
      {!only && <Group label={c.docBl}><FileUpload name="docBl" kind="bl" {...up} /></Group>}
      {!only && (country === 'SD'
        ? <Group label={c.docAcd} hint={c.docAcdHint}><FileUpload key="acd" name="docAcd" kind="acd" {...up} /></Group>
        : <Group label={country === 'SA' ? c.docSaber : c.docCert}><FileUpload key={country === 'SA' ? 'saber' : 'cert'} name="docCert" kind="certificate" {...up} /></Group>)}
    </div>
  );
}
