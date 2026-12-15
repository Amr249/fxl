'use client';

import { useState } from 'react';
import { Group, PickChoice } from '@/modules/orders/form-bits';
import { Field, Input, Select } from '@/ui';
import { FileUpload } from '@/ui/upload';
import { dict } from './i18n';
import { isWallet, PAY_CURRENCIES, PAY_METHODS } from './payee';

type P = { locale: string; prefix?: string; err: (field: string) => string | undefined };

export function BeneficiaryField({ locale, prefix = '', err }: P) {
  const t = dict(locale), n = `${prefix}beneficiary`;
  return (
    <Field label={t.beneficiary} hint={t.beneficiaryHint} error={err(n)} className="md:max-w-xl">
      <Input name={n} maxLength={200} aria-invalid={!!err(n)} />
    </Field>
  );
}

/** How FXL pays the supplier: bank details, or the Alipay / WeChat payment code or account. `customerId`: staff filling the form. */
export function PayMethodFields({ locale, prefix = '', err, customerId }: P & { customerId?: string }) {
  const t = dict(locale);
  const [method, setMethod] = useState<string>();
  const n = (f: string) => `${prefix}${f}`;
  return (
    <>
      <Group label={t.method} error={err(n('method'))}>
        <PickChoice name={n('method')} value={method} onPick={setMethod} cols={3} options={PAY_METHODS.map((m) => ({ value: m, label: t.methods[m], hint: t.methodHints[m], icon: m === 'bank' ? 'card' : 'phone' }))} />
      </Group>
      {method === 'bank' && (
        <div className="grid gap-5 md:grid-cols-2">
          <Field label={t.bankName} error={err(n('bankName'))}>
            <Input name={n('bankName')} maxLength={200} aria-invalid={!!err(n('bankName'))} />
          </Field>
          <Field label={t.accountNo} error={err(n('accountNo'))}>
            <Input name={n('accountNo')} dir="ltr" className="text-start" maxLength={60} autoComplete="off" aria-invalid={!!err(n('accountNo'))} />
          </Field>
          <Field label={t.swift} hint={t.swiftHint} error={err(n('swift'))}>
            <Input name={n('swift')} dir="ltr" className="text-start uppercase" maxLength={11} autoComplete="off" aria-invalid={!!err(n('swift'))} />
          </Field>
          <Field label={t.bankAddress} optional={t.optional}>
            <Input name={n('bankAddress')} maxLength={500} />
          </Field>
        </div>
      )}
      {isWallet(method) && (
        <div key={method} className="grid gap-5 md:grid-cols-2">
          <Group label={t.qr[method as 'alipay' | 'wechat']} hint={t.qrHint}>
            <FileUpload name={n('qr')} kind="supplier_qr" locale={locale} customerId={customerId} multiple={false} accept=".jpg,.jpeg,.png,.webp" />
          </Group>
          <Field label={t.walletId} hint={t.walletHint} error={err(n('walletId'))}>
            <Input name={n('walletId')} dir="ltr" className="text-start" maxLength={120} autoComplete="off" aria-invalid={!!err(n('walletId'))} />
          </Field>
        </div>
      )}
    </>
  );
}

export function PayAmountFields({ locale, prefix = '', err }: P) {
  const t = dict(locale), a = `${prefix}amount`;
  return (
    <div className="grid grid-cols-[1fr_8rem] gap-3 md:max-w-md">
      <Field label={t.amount} error={err(a)}>
        <Input name={a} type="number" min={0} step="0.01" aria-invalid={!!err(a)} />
      </Field>
      <Field label={t.currency}>
        <Select name={`${prefix}currency`} defaultValue="USD" dir="ltr">{PAY_CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}</Select>
      </Field>
    </div>
  );
}
