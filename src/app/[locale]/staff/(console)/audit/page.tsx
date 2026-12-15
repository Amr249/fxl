import { redirect } from 'next/navigation';
import { lastPage, PAGE_SIZE as SIZE, pageHref, pageNo } from '@/lib/paging';
import { searchQ } from '@/lib/search';
import { actionsLike, activity, periodStart } from '@/modules/activity/describe';
import { activityDict, isSection, SECTIONS, type Section } from '@/modules/activity/texts';
import { dict } from '@/modules/staff/i18n';
import { staffRepo } from '@/modules/staff/repo';
import { requireStaff } from '@/modules/staff/session';
import { SettingsTabs } from '@/modules/staff/settings-tabs';
import { Pager } from '@/modules/staff/ui';
import { Badge, Card, EmptyState, Icon, PageHead, SearchBox, Select, Table } from '@/ui';
import Link from '@/ui/link';

type Params = { q?: string; section?: string; actor?: string; period?: string; page?: string };

/** The activity log: who did what and when, one plain sentence per row (modules/activity). */
export default async function StaffActivityPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Params> }) {
  const { locale } = await params;
  const sp = await searchParams;
  await requireStaff(locale, ['admin']);
  const d = dict(locale);
  const a = activityDict(locale);
  const page = pageNo(sp.page);
  const q = searchQ(sp.q);
  const staff = await staffRepo.list();
  const section = isSection(sp.section) ? sp.section : undefined;
  const actor = sp.actor === 'system' || sp.actor === 'customer' || staff.some((u) => u.id === sp.actor) ? sp.actor : undefined;
  const period = sp.period && a.periods[sp.period] ? sp.period : undefined;
  const { rows, total } = await staffRepo.audit({ q, actions: actionsLike(q), entities: section && SECTIONS[section].of, actor, from: period ? periodStart(period) : undefined, page, size: SIZE });
  const base = `/${locale}/staff/audit`;
  const href = pageHref(base, { q, section, actor, period });
  // a page past the end (a typed number) goes to the last page
  if (!rows.length && total > 0 && page > 1) redirect(href(lastPage(total)));
  const items = await activity(rows, locale);
  const filtered = q || section || actor || period;

  return (
    <>
      <PageHead title={d.nav.settings} />
      <SettingsTabs locale={locale} admin active="audit" />

      <Card pad={false}>
        <SearchBox action={base} q={q} placeholder={a.find} clearLabel={d.search.clear}>
          <span className="sm:w-44"><Select name="actor" aria-label={a.who} defaultValue={actor ?? ''}>
            <option value="">{a.allPeople}</option>
            {staff.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            <option value="customer">{a.customers}</option>
            <option value="system">{a.system}</option>
          </Select></span>
          <span className="sm:w-44"><Select name="section" aria-label={a.section} defaultValue={section ?? ''}>
            <option value="">{a.allSections}</option>
            {(Object.keys(SECTIONS) as Section[]).map((k) => <option key={k} value={k}>{locale === 'en' ? SECTIONS[k].en : SECTIONS[k].ar}</option>)}
          </Select></span>
          <span className="sm:w-36"><Select name="period" aria-label={a.period} defaultValue={period ?? ''}>
            {['', 'today', 'week', 'month'].map((k) => <option key={k} value={k}>{a.periods[k]}</option>)}
          </Select></span>
        </SearchBox>
        {items.length ? (
          <>
            {/* on a phone the name and the time sit with the sentence, so nothing scrolls sideways */}
            <div className="max-sm:[&_table]:min-w-0 max-sm:[&_thead]:hidden">
            <Table head={[a.who, a.what, a.when]}>
              {items.map((r) => (
                <tr key={r.id} className={r.href ? 'relative cursor-pointer' : undefined}>
                  <td className="text-ink max-sm:hidden">
                    <span className="flex min-w-28 flex-wrap items-center gap-2">{r.who}{r.tag && <Badge tone="deep">{r.tag}</Badge>}</span>
                  </td>
                  <td className="w-full">
                    <div className="flex items-start sm:min-w-64 gap-3">
                      <span title={r.section} className="grid size-9 shrink-0 place-items-center rounded-xs bg-tint text-primary"><Icon name={r.icon} size={18} /></span>
                      <div className="min-w-0 flex-1 self-center">
                        <span className="block text-xs text-muted sm:hidden">{r.who} · {r.when}</span>
                        {r.href ? <Link href={r.href} className="text-ink hover:text-primary after:absolute after:inset-0">{r.text}</Link> : <span className="text-ink">{r.text}</span>}
                        {r.details.length > 0 && (
                          <details className="relative z-10 mt-1">
                            <summary className="w-fit cursor-pointer text-xs text-primary hover:text-accent-text">{a.details}</summary>
                            <dl className="mt-2 grid cursor-auto gap-2 rounded-xs bg-bg p-3 text-sm">
                              {r.details.map((x, i) => (
                                <div key={i} className="flex flex-wrap gap-x-2">
                                  <dt className="text-muted">{x.label}:</dt>
                                  <dd className="min-w-0 break-words text-ink">
                                    {x.before !== undefined && <><bdi className="text-muted line-through">{x.before}</bdi> <Icon name="arrow-left" size={14} className="inline align-middle text-muted ltr:rotate-180" /> </>}
                                    <bdi>{x.after}</bdi>
                                  </dd>
                                </div>
                              ))}
                            </dl>
                          </details>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="whitespace-nowrap text-muted max-sm:hidden">{r.when}</td>
                </tr>
              ))}
            </Table>
            </div>
            <Pager d={d} page={page} total={total} size={SIZE} href={href} />
          </>
        ) : <div className="p-5 sm:p-6"><EmptyState title={filtered ? d.search.none : a.empty} icon={filtered ? 'search' : 'document'} /></div>}
      </Card>
    </>
  );
}
