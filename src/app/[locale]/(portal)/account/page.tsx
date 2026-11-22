import { cityName, fmtDate } from '@/lib/format';
import { getDict } from '@/lib/i18n';
import { authRepo } from '@/modules/auth/repo';
import { currentSessionHash, requireCustomer } from '@/modules/auth/session';
import { addressCommandAction, revokeSessionAction, signOutOthersAction } from '@/modules/customers/actions';
import { AddressForm, ContactChannel, NotifyForm, ProfileForm } from '@/modules/customers/components';
import { deviceLabel, isPhone } from '@/modules/customers/device';
import { dict } from '@/modules/customers/i18n';
import { addressesRepo } from '@/modules/customers/repo';
import { ordersRepo } from '@/modules/orders/repo';
import { Alert, Badge, Button, Card, EmptyState, FormSection, Icon, PageHead } from '@/ui';

export default async function AccountPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ address?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  const t = getDict(locale);
  const d = dict(locale);
  const c = await requireCustomer(locale);
  const [list, { cities }, sessions, mine] = await Promise.all([addressesRepo.list(c.id), ordersRepo.refData(), authRepo.activeSessions(c.id), currentSessionHash()]);
  const a = d.account;
  const countries = t.countries as Record<string, string>;
  const others = sessions.filter((s) => s.tokenHash !== mine);
  const hidden = (fields: Record<string, string>) => Object.entries({ locale, ...fields }).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />);

  return (
    <>
      <PageHead label={a.label} title={a.title} sub={a.sub} />
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-5 lg:col-span-2">
          <Card label={a.profile} title={a.profileSub}><ProfileForm t={t} locale={locale} c={c} /></Card>

          <Card label={a.notify} title={a.notifySub}><NotifyForm t={t} d={d} locale={locale} c={c} /></Card>

          <Card label={a.addresses} title={a.addressesSub}>
            {sp.address === 'in-use' && <div className="mb-5"><Alert tone="warning">{a.inUse}</Alert></div>}
            {list.length ? (
              <ul className="mb-8 grid gap-2 md:grid-cols-2">
                {list.map((x) => (
                  <li key={x.id} className="flex flex-col gap-3 rounded-xs bg-bg p-4 text-sm">
                    <div className="flex items-start justify-between gap-3">
                      <p className="flex items-center gap-2 text-[15px] text-ink"><Icon name="location" size={18} className="text-primary" />{x.label || x.recipientName}</p>
                      {x.isDefault && <Badge tone="deep">{t.account.default}</Badge>}
                    </div>
                    <p className="leading-relaxed text-body">
                      {x.recipientName} · <bdi dir="ltr">{x.phone}</bdi><br />
                      {countries[x.country] ?? x.country} · {cityName({ nameAr: x.cityAr, nameEn: x.cityEn }, locale)}
                      {x.district ? ` · ${x.district}` : ''}{x.street ? ` · ${x.street}` : ''}{x.buildingNo ? ` ${x.buildingNo}` : ''}{x.postalCode ? ` · ${x.postalCode}` : ''}
                      {x.shortAddress && <> · <bdi dir="ltr">{x.shortAddress}</bdi></>}
                      {x.addressText && <><br />{x.addressText}</>}
                    </p>
                    <div className="mt-auto flex flex-wrap gap-2 border-t border-line pt-3">
                      {!x.isDefault && (
                        <form action={addressCommandAction}>{hidden({ id: x.id, cmd: 'default' })}
                          <button className="inline-flex h-9 items-center gap-1.5 rounded-xs bg-white px-3 text-xs text-primary hover:bg-tint"><Icon name="check" size={14} />{a.setDefault}</button>
                        </form>
                      )}
                      <form action={addressCommandAction}>{hidden({ id: x.id, cmd: 'delete' })}
                        <button className="inline-flex h-9 items-center gap-1.5 rounded-xs bg-white px-3 text-xs text-accent-text hover:bg-danger-tint"><Icon name="close" size={14} />{a.remove}</button>
                      </form>
                    </div>
                  </li>
                ))}
              </ul>
            ) : <div className="mb-8"><EmptyState title={t.account.noAddresses} icon="location" /></div>}
            <FormSection title={a.addNew}><AddressForm t={t} locale={locale} cities={cities} /></FormSection>
          </Card>
        </div>

        <div className="flex min-w-0 flex-col gap-5">
          <section className="rounded-xs bg-primary p-5 text-white sm:p-6">
            <p className="flex items-center gap-2 text-xs uppercase tracking-wide"><span className="size-2 bg-accent" />{a.code}</p>
            <p className="mt-5 text-[34px] leading-none"><bdi dir="ltr">{c.accountCode}</bdi></p>
            <p className="mt-4 text-sm leading-relaxed text-white/80">{a.codeHint}</p>
            <div className="mt-5 grid grid-cols-2 gap-[5px] text-sm">
              <div className="rounded-xs bg-white/10 p-3"><p className="text-xs text-white/70">{a.country}</p><p>{countries[c.country] ?? c.country}</p></div>
              <div className="rounded-xs bg-white/10 p-3"><p className="text-xs text-white/70">{a.since}</p><p>{fmtDate(c.createdAt, locale)}</p></div>
            </div>
          </section>

          <Card label={a.contacts} title={a.contactsSub}>
            <div className="flex flex-col gap-5">
              <ContactChannel t={t} d={d} locale={locale} field="phone" value={c.phone} verified={!!c.phoneVerifiedAt} />
              <ContactChannel t={t} d={d} locale={locale} field="email" value={c.email} verified={!!c.emailVerifiedAt} />
            </div>
          </Card>

          <Card label={a.sessions} title={a.sessionsSub}>
            <ul className="flex flex-col">
              {sessions.map((s) => {
                const me = s.tokenHash === mine;
                return (
                  <li key={s.id} className="flex items-start gap-3 border-b border-line py-3 first:pt-0 last:border-0">
                    <span className="grid size-10 shrink-0 place-items-center rounded-xs bg-bg text-primary"><Icon name={isPhone(s.userAgent) ? 'phone' : 'globe'} size={18} /></span>
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-2 text-sm text-ink">{deviceLabel(s.userAgent) ?? a.unknownDevice}{me && <Badge tone="primary">{a.thisDevice}</Badge>}</p>
                      <p className="mt-1 text-xs text-muted">{a.lastSeen}: {fmtDate(s.lastSeenAt, locale, true)}{s.ip && <> · <bdi dir="ltr">{s.ip}</bdi></>}</p>
                    </div>
                    {!me && (
                      <form action={revokeSessionAction}>{hidden({ id: s.id })}
                        <button aria-label={a.signOut} title={a.signOut} className="grid size-9 place-items-center rounded-xs text-body hover:bg-danger-tint hover:text-accent-text"><Icon name="close" size={16} /></button>
                      </form>
                    )}
                  </li>
                );
              })}
            </ul>
            <div className="mt-5">
              {others.length ? (
                <form action={signOutOthersAction}>{hidden({})}
                  <Button variant="danger" size="sm" icon="lock" full>{a.signOutOthers}</Button>
                </form>
              ) : <p className="text-sm text-muted">{a.noOthers}</p>}
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
