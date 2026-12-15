import Link from '@/ui/link';
import { countryName } from '@/lib/world';
import { ActionForm } from '@/ui/toast';
import { cityName, fmtDate } from '@/lib/format';
import { getDict } from '@/lib/i18n';
import { authRepo } from '@/modules/auth/repo';
import { currentSessionHash, requireCustomer } from '@/modules/auth/session';
import { addressCommandAction, revokeSessionAction, signOutOthersAction } from '@/modules/customers/actions';
import { AddressForm, ContactChannel, ProfileForm } from '@/modules/customers/components';
import { deviceLabel, isPhone } from '@/modules/customers/device';
import { dict } from '@/modules/customers/i18n';
import { addressesRepo } from '@/modules/customers/repo';
import { ordersRepo } from '@/modules/orders/repo';
import { Alert, Badge, Button, Card, EmptyState, Icon, PageHead, TabLinks } from '@/ui';

export default async function AccountPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ address?: string; tab?: string }> }) {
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

  const TABS = ['profile', 'contacts', 'addresses', 'sessions'] as const;
  const tab = TABS.find((x) => x === sp.tab) ?? (sp.address ? 'addresses' : 'profile');
  const tabLabel = { profile: a.profile, contacts: a.contacts, addresses: a.addresses, sessions: a.sessions };

  return (
    <>
      <PageHead title={a.title} />
      <div className="mb-5">
        <TabLinks tabs={TABS.map((x) => ({ href: `/${locale}/account${x === 'profile' ? '' : `?tab=${x}`}`, label: tabLabel[x], active: x === tab,
          count: x === 'addresses' ? list.length : x === 'sessions' ? sessions.length : undefined }))} />
      </div>

      {tab === 'profile' && (
        <div className="grid gap-5 lg:grid-cols-3">
          <Card title={a.profile} className="lg:col-span-2"><ProfileForm t={t} locale={locale} c={c} /></Card>
          <section className="rounded-xs bg-primary p-5 text-white sm:p-6">
            <p className="flex items-center gap-2 text-xs uppercase tracking-wide"><span className="size-2 bg-accent" />{a.code}</p>
            <p className="mt-5 text-[34px] leading-none"><bdi dir="ltr">{c.accountCode}</bdi></p>
            <p className="mt-4 text-sm leading-relaxed text-white/80">{a.codeHint}</p>
            <div className="mt-5 grid grid-cols-2 gap-[5px] text-sm">
              <div className="rounded-xs bg-white/10 p-3"><p className="text-xs text-white/70">{a.country}</p><p>{countries[c.country] ?? countryName(c.country, locale)}</p></div>
              <div className="rounded-xs bg-white/10 p-3"><p className="text-xs text-white/70">{a.since}</p><p>{fmtDate(c.createdAt, locale)}</p></div>
            </div>
          </section>
        </div>
      )}

      {tab === 'contacts' && (
        <div className="max-w-2xl">
          <Card title={a.contacts}>
            <div className="flex flex-col gap-5">
              <ContactChannel t={t} d={d} locale={locale} field="phone" value={c.phone} verified={!!c.phoneVerifiedAt} />
              <ContactChannel t={t} d={d} locale={locale} field="email" value={c.email ?? ''} verified={!!c.emailVerifiedAt} />
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5 text-sm">
                <span className="text-ink">{t.auth.password}</span>
                <Link className="text-primary underline-offset-4 hover:underline" href={`/${locale}/forgot-password?identifier=${encodeURIComponent(c.email ?? c.phone)}`}>{t.auth.forgotTitle}</Link>
              </div>
            </div>
          </Card>
        </div>
      )}

      {tab === 'addresses' && (
        <div className="flex flex-col gap-5">
          <Card title={a.addresses}>
            {sp.address === 'in-use' && <div className="mb-5"><Alert tone="warning">{a.inUse}</Alert></div>}
            {list.length ? (
              <ul className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
                {list.map((x) => (
                  <li key={x.id} className="flex flex-col gap-3 rounded-xs bg-bg p-4 text-sm">
                    <div className="flex items-start justify-between gap-3">
                      <p className="flex items-center gap-2 text-[15px] text-ink"><Icon name="location" size={18} className="text-primary" />{x.label || x.recipientName}</p>
                      {x.isDefault && <Badge tone="deep">{t.account.default}</Badge>}
                    </div>
                    <p className="leading-relaxed text-body">
                      {x.recipientName} · <bdi dir="ltr">{x.phone}</bdi><br />
                      {countries[x.country] ?? countryName(x.country, locale)} · {cityName({ nameAr: x.cityAr, nameEn: x.cityEn }, locale)}
                      {x.district ? ` · ${x.district}` : ''}{x.street ? ` · ${x.street}` : ''}{x.buildingNo ? ` ${x.buildingNo}` : ''}{x.postalCode ? ` · ${x.postalCode}` : ''}
                      {x.shortAddress && <> · <bdi dir="ltr">{x.shortAddress}</bdi></>}
                      {x.addressText && <><br />{x.addressText}</>}
                    </p>
                    <div className="mt-auto flex flex-wrap gap-2 border-t border-line pt-3">
                      {!x.isDefault && (
                        <ActionForm action={addressCommandAction}>{hidden({ id: x.id, cmd: 'default' })}
                          <button className="inline-flex h-9 items-center gap-1.5 rounded-xs bg-white px-3 text-xs text-primary hover:bg-tint"><Icon name="check" size={14} />{a.setDefault}</button>
                        </ActionForm>
                      )}
                      <ActionForm action={addressCommandAction}>{hidden({ id: x.id, cmd: 'delete' })}
                        <button className="inline-flex h-9 items-center gap-1.5 rounded-xs bg-white px-3 text-xs text-accent-text hover:bg-danger-tint"><Icon name="close" size={14} />{a.remove}</button>
                      </ActionForm>
                    </div>
                  </li>
                ))}
              </ul>
            ) : <EmptyState title={t.account.noAddresses} icon="location" />}
          </Card>
          <details open={!list.length} className="group rounded-xs bg-white p-5 sm:p-6">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-[17px] text-ink [&::-webkit-details-marker]:hidden">
              <span className="flex items-center gap-2"><Icon name="plus" size={18} className="text-primary" />{a.addNew}</span>
              <Icon name="chevron-down" size={18} className="text-muted transition-transform group-open:rotate-180" />
            </summary>
            <div className="mt-5"><AddressForm t={t} locale={locale} cities={cities} /></div>
          </details>
        </div>
      )}

      {tab === 'sessions' && (
        <Card title={a.sessions} className="max-w-2xl">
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
                      <ActionForm action={revokeSessionAction}>{hidden({ id: s.id })}
                        <button aria-label={a.signOut} title={a.signOut} className="grid size-9 place-items-center rounded-xs text-body hover:bg-danger-tint hover:text-accent-text"><Icon name="close" size={16} /></button>
                      </ActionForm>
                    )}
                  </li>
                );
              })}
            </ul>
            <div className="mt-5">
              {others.length ? (
                <ActionForm action={signOutOthersAction}>{hidden({})}
                  <Button variant="danger" size="sm" icon="lock" full>{a.signOutOthers}</Button>
                </ActionForm>
              ) : <p className="text-sm text-muted">{a.noOthers}</p>}
            </div>
        </Card>
      )}
    </>
  );
}
