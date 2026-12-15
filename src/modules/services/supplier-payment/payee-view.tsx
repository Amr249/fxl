import type { ReactNode } from 'react';
import { InfoGrid, Money } from '@/ui';
import { dict } from './i18n';
import { isWallet, type SupplierPay } from './payee';

const Ltr = ({ children }: { children: ReactNode }) => <bdi dir="ltr">{children}</bdi>;

/** The supplier's payment details on an order, with the payment code as a picture. `money` = may see the amount. */
export function PayeeView({ d, locale, money, more = [] }: { d: Partial<SupplierPay>; locale: string; money: boolean; more?: { label: string; value: ReactNode }[] }) {
  const t = dict(locale);
  const wallet = isWallet(d.method);
  return (
    <div className="flex flex-col gap-6">
      <InfoGrid cols={2} items={[
        { label: t.beneficiary, value: d.beneficiary ? <bdi>{d.beneficiary}</bdi> : '—' },
        { label: t.method, value: d.method ? t.methods[d.method] : '—' },
        ...(d.method === 'bank' ? [
          { label: t.bankName, value: d.bankName ? <bdi>{d.bankName}</bdi> : '—' },
          { label: t.accountNo, value: d.accountNo ? <Ltr>{d.accountNo}</Ltr> : '—' },
          { label: t.swift, value: d.swift ? <Ltr>{d.swift}</Ltr> : '—' },
          ...(d.bankAddress ? [{ label: t.bankAddress, value: <bdi>{d.bankAddress}</bdi> }] : []),
        ] : []),
        ...(wallet && (d.walletId || !d.qrFileId) ? [{ label: t.walletId, value: d.walletId ? <Ltr>{d.walletId}</Ltr> : '—' }] : []),
        ...(money ? [{ label: t.amount, value: d.amount ? <Money amount={d.amount} currency={d.currency ?? 'USD'} /> : '—' }] : []),
        ...more,
      ]} />
      {wallet && d.qrFileId && (
        <a href={`/api/files/${d.qrFileId}`} target="_blank" rel="noopener" className="flex w-fit flex-col gap-2">
          <span className="text-xs text-muted">{t.qr[d.method as 'alipay' | 'wechat']}</span>
          {/* eslint-disable-next-line @next/next/no-img-element -- private file behind the session-checked files route */}
          <img src={`/api/files/${d.qrFileId}`} alt={t.qr[d.method as 'alipay' | 'wechat']} className="max-h-72 max-w-56 rounded-xs border border-line bg-white object-contain" />
        </a>
      )}
    </div>
  );
}
