'use client';

import { useRouter } from 'next/navigation';
import { Alert } from '@/ui';
import { FileUpload } from '@/ui/upload';
import { Group } from './form-bits';
import { dict } from './i18n';
import { DOC_FIELD, type RequiredDoc } from './required-docs';

/** Upload boxes for the documents an order still lacks. Each file is saved on the order as soon as it is chosen; its box then goes away. */
export function MissingDocs({ locale, orderId, missing, note }: { locale: string; orderId: string; missing: RequiredDoc[]; note?: string }) {
  const m = dict(locale);
  const router = useRouter();
  if (!missing.length) return null;
  return (
    <div className="flex flex-col gap-4">
      <Alert tone="warning">{note ?? m.docs.missing}</Alert>
      <div className="grid gap-5 md:grid-cols-2">
        {missing.map((k) => (
          <Group key={k} label={`${m.customs[DOC_FIELD[k]]} *`}>
            <FileUpload name={`missing_${k}`} kind={k} orderId={orderId} locale={locale} compact onChange={(f) => { if (f.length) router.refresh(); }} />
          </Group>
        ))}
      </div>
    </div>
  );
}
