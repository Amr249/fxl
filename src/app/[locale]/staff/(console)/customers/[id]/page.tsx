import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { cityName, fmtDate } from '@/lib/format';
import { getDict } from '@/lib/i18n';
import { customerStatusAction } from '@/modules/customers/actions';
import { dict } from '@/modules/customers/i18n';
import { customersAdminRepo } from '@/modules/customers/repo';
import { dict as staffDict } from '@/modules/staff/i18n';
import { requireStaff } from '@/modules/staff/session';
import { Alert, Badge, Button, Card, EmptyState, Icon, InfoGrid, Money, PageHead, StatusBadge, type IconName } from '@/ui';

function Rows({ items, empty, icon }: { items: { key: string; href: string; title: ReactNode; meta?: ReactNode; side?: ReactNode }[]; empty: string; icon: IconName }) {
  if (!items.length) return <EmptyState title={empty} icon={icon} />;
  return (
    <ul className="flex flex-col">
      {items.map((i) => (
        <li key={i.key} className="border-b border-line last:border-0">
          <Link href={i.href} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-1 py-3 hover:bg-bg">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] text-ink">{i.title}</span>
              {i.meta && <span className="block truncate text-xs text-muted">{i.meta}</span>}
            </span>
            {i.side}
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default async function StaffCustomerPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  const me = await requireStaff(locale);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const r = await customersAdminRepo.detail(id);
  if (!r) notFound();
  const t = getDict(locale);
  const d = dict(locale).staff;
  const sd = staffDict(locale);
  const { customer: c } = r;
  const base = `/${locale}/staff`;
  const countries = t.countries as Record<string, string>;
  const os = t.orders.status as Record<string, string>;
  const types = t.orders.tabs as Record<string, string>;
  const canBlock = me.role === 'admin' || me.role === 'ops';
  const blocked = c.status === 'blocked';
  const verified = (on: Date | null) => <Badge tone={on ? 'success' : 'warning'}>{on ? t.account.verified : t.account.notVerified}</Badge>;

  return (
    <>
      <PageHead
        back={{ href: `${base}/customers`, label: d.back }}
        label={c.accountCode}
        title={c.fullName}
        sub={c.companyName ?? undefined}
        action={canBlock && (
          <form action={customerStatusAction}>
            <input type="hidden" name="locale" value={locale} />
            <input type="hidden" name="id" value={c.id} />
            <input type="hidden" name="status" value={blocked ? 'active' : 'blocked'} />
            {blocked
              ? <Button variant="primary" icon="check">{d.unblock}</Button>
              : <Button variant="danger" icon="lock" title={d.blockHint}>{d.block}</Button>}
          </form>
        )}
      />
      {blocked && <div className="mb-5"><Alert tone="warning">{d.blockedNote} {d.blockHint}</Alert></div>}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-5 lg:col-span-2">
          <Card label={d.profile} title={c.fullName}>
            <InfoGrid cols={3} items={[
              { label: dict(locale).account.code, value: <bdi dir="ltr" className="text-accent-text">{c.accountCode}</bdi> },
              { label: d.company, value: c.companyName ?? '—' },
              { label: t.auth.country, value: countries[c.country] ?? c.country },
              { label: d.preferred, value: c.otpChannel === 'email' ? t.auth.email : t.auth.whatsapp },
              { label: d.notify, value: [c.notifyWhatsapp && t.auth.whatsapp, c.notifyEmail && t.auth.email].filter(Boolean).join(' · ') || d.none },
              { label: d.joined, value: fmtDate(c.createdAt, locale) },
            ]} />
          </Card>

          <Card label={d.orders} title={`${r.orders.length}`}>
            <Rows icon="package" empty={d.noOrders} items={r.orders.map((o) => ({
              key: o.id, href: `${base}/orders/${o.id}`,
              title: <bdi dir="ltr">{o.orderNo}</bdi>,
              meta: `${types[o.type] ?? o.type} · ${fmtDate(o.submittedAt ?? o.createdAt, locale)}`,
              side: <StatusBadge status={o.status} label={os[o.status] ?? o.status} />,
            }))} />
          </Card>

          <Card label={d.invoices} title={`${r.invoices.length}`}>
            <Rows icon="invoice" empty={d.noInvoices} items={r.invoices.map((i) => ({
              key: i.id, href: `${base}/invoices/${i.id}`,
              title: <bdi dir="ltr">{i.invoiceNo}</bdi>,
              meta: <>{d.total}: <Money amount={i.total} currency={i.currency} /> · {d.paid}: <Money amount={i.amountPaid} currency={i.currency} /> · {d.due}: {fmtDate(i.dueDate, locale)}</>,
              side: <StatusBadge status={i.status} label={sd.invoiceStatus[i.status] ?? i.status} />,
            }))} />
          </Card>

          <Card label={d.tickets} title={`${r.tickets.length}`}>
            <Rows icon="chat" empty={d.noTickets} items={r.tickets.map((k) => ({
              key: k.id, href: `${base}/tickets/${k.id}`,
              title: <><bdi dir="ltr">{k.ticketNo}</bdi> · {k.subject}</>,
              meta: fmtDate(k.lastMessageAt, locale, true),
              side: <StatusBadge status={k.status} label={sd.ticketStatus[k.status] ?? k.status} />,
            }))} />
          </Card>
        </div>

        <div className="flex min-w-0 flex-col gap-5">
          <Card label={d.channels}>
            <ul className="flex flex-col gap-4">
              {([['chat', c.phone, c.phoneVerifiedAt, t.auth.mobile], ['mail', c.email, c.emailVerifiedAt, t.auth.emailAddr]] as const).map(([icon, v, on, label]) => (
                <li key={label} className="flex items-start gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xs bg-primary text-white"><Icon name={icon} size={18} /></span>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-muted">{label}</p>
                    <p className="truncate text-[15px] text-ink"><bdi dir="ltr">{v}</bdi></p>
                  </div>
                  {verified(on)}
                </li>
              ))}
            </ul>
          </Card>

          <Card label={d.addresses}>
            {r.addresses.length ? (
              <ul className="flex flex-col gap-2">
                {r.addresses.map((x) => (
                  <li key={x.id} className="flex flex-col gap-1.5 rounded-xs bg-bg p-4 text-sm">
                    <p className="flex items-center justify-between gap-2 text-ink">{x.label || x.recipientName}{x.isDefault && <Badge tone="deep">{t.account.default}</Badge>}</p>
                    <p className="leading-relaxed text-body">
                      {x.recipientName} · <bdi dir="ltr">{x.phone}</bdi><br />
                      {countries[x.country] ?? x.country} · {cityName({ nameAr: x.cityAr, nameEn: x.cityEn }, locale)}
                      {x.district ? ` · ${x.district}` : ''}{x.street ? ` · ${x.street}` : ''}{x.buildingNo ? ` ${x.buildingNo}` : ''}{x.postalCode ? ` · ${x.postalCode}` : ''}
                      {x.shortAddress && <> · <bdi dir="ltr">{x.shortAddress}</bdi></>}
                      {x.addressText && <><br />{x.addressText}</>}
                    </p>
                  </li>
                ))}
              </ul>
            ) : <EmptyState title={d.noAddresses} icon="location" />}
          </Card>
        </div>
      </div>
    </>
  );
}
