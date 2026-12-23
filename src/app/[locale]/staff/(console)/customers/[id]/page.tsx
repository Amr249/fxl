import { countryName } from '@/lib/world';
import { ActionForm } from '@/ui/toast';
import Link from '@/ui/link';
import { notFound, redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { cityName, fmtDate } from '@/lib/format';
import { getDict } from '@/lib/i18n';
import { searchQ } from '@/lib/search';
import { aiConfigured } from '@/modules/ai-score/client/openrouter';
import { AiScoreCard } from '@/modules/ai-score/components';
import { aiScoreDict } from '@/modules/ai-score/i18n';
import { canAssign, canOpenCustomer } from '@/modules/crm/access';
import { CustomerEditor } from '@/modules/leads/components';
import { CrmForm } from '@/modules/crm/components';
import { dueState, ksaDay } from '@/modules/crm/dates';
import { crmRepo } from '@/modules/crm/repo';
import { crmDictWithStages } from '@/modules/crm/stages';
import { customerStatusAction } from '@/modules/customers/actions';
import { dict } from '@/modules/customers/i18n';
import { customersAdminRepo } from '@/modules/customers/repo';
import { quoteState } from '@/modules/quotes/service';
import { stageLabels } from '@/modules/shipments/statuses';
import { dict as staffDict } from '@/modules/staff/i18n';
import { entryDict } from '@/modules/staff-entry/i18n';
import { canSee, requireStaff } from '@/modules/staff/session';
import { Pager } from '@/modules/staff/ui';
import { leadsDict } from '@/modules/leads/i18n';
import { canCreateTask } from '@/modules/tasks/access';
import { tasksDict, taskTitle } from '@/modules/tasks/i18n';
import { tasksRepo } from '@/modules/tasks/repo';
import { TaskDue } from '@/modules/tasks/ui';
import { opsDict } from '@/modules/warehouse/ops-i18n';
import { Alert, Badge, Button, ButtonLink, Card, EmptyState, Icon, InfoGrid, Money, PageHead, SearchBox, StatusBadge, TabLinks, Table, TextLink, type IconName } from '@/ui';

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

const TABS = ['file', 'orders', 'quotes', 'shipments', 'invoices', 'tickets', 'addresses'] as const;
const SIZE = 20;

export default async function StaffCustomerPage({ params, searchParams }: { params: Promise<{ locale: string; id: string }>; searchParams: Promise<{ tab?: string; q?: string; page?: string }> }) {
  const { locale, id } = await params;
  const sp = await searchParams;
  const tab = (TABS as readonly string[]).includes(sp.tab ?? '') ? (sp.tab as (typeof TABS)[number]) : 'file';
  const me = await requireStaff(locale, ['support', 'ops', 'finance']);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const page = Math.min(100_000, Math.max(1, Number.parseInt(sp.page ?? '1', 10) || 1));
  // the customer, the row count behind every tab, and one page (20 rows) of the open tab only
  // ?q= searches the open tab's whole list (a tab link starts again without it)
  const find = tab === 'file' ? undefined : searchQ(sp.q);
  const r = await customersAdminRepo.file(id, tab, page, SIZE, find);
  if (!r) notFound();
  // sales staff open only their own customers; the sales manager also the ones nobody owns
  if (!canOpenCustomer(me, r.customer.ownerId)) notFound();
  const { id: customerId, fullName, companyName, country, phone, email } = r.customer;
  const profile = { id:customerId, fullName, companyName, country, phone, email };
  const editor = <CustomerEditor key={JSON.stringify(profile)} profile={profile} d={leadsDict(locale)} locale={locale} />;
  if (me.role === 'ops' || me.role === 'finance') {
    return <Card title={r.customer.fullName} label={r.customer.accountCode}>
      <bdi dir="ltr">{r.customer.phone}</bdi>
      <div>{editor}</div>
    </Card>;
  }
  const [cd, notes, owners, tasks] = await Promise.all([
    crmDictWithStages(locale),
    tab === 'file' ? crmRepo.notes(id) : [],
    canAssign(me) && tab === 'file' ? crmRepo.owners() : undefined,
    tab === 'file' ? tasksRepo.forCustomer(id) : [],
  ]);
  const { quotes, shipments, counts } = r;
  const td = tasksDict(locale);
  const canTask = canCreateTask(me);
  const seeShipments = canSee(me.role, 'shipments');
  const stages = await stageLabels(locale);
  const t = getDict(locale);
  const d = dict(locale).staff;
  const sd = staffDict(locale);
  const { customer: c } = r;
  const base = `/${locale}/staff`;
  const countries = t.countries as Record<string, string>;
  const os = t.orders.status as Record<string, string>;
  const types = t.orders.tabs as Record<string, string>;
  const canBlock = true;
  // a deployed site with no model key hides the button; development shows it (and the error) so the card can be checked
  const canScore = aiConfigured() || process.env.NODE_ENV !== 'production';
  const here = `${base}/customers/${c.id}`;
  const total = r.found;
  const pageHref = (p: number) => `${here}?tab=${tab}${find ? `&q=${encodeURIComponent(find)}` : ''}${p > 1 ? `&page=${p}` : ''}`;
  // the search box of the open tab, shown once the tab has rows; `head` = the card has a title row above it
  const search = (head?: boolean) => tab !== 'file' && (counts[tab] > 0 || find) && (
    <SearchBox action={here} q={find} placeholder={d.find[tab]} clearLabel={sd.search.clear} keep={{ tab }} className={head ? 'border-b border-line px-5 pb-5 sm:px-6' : undefined} />
  );
  const none = (empty: string) => (find ? sd.search.none : empty);
  // a page past the end (the list shrank, or a typed number) goes to the last page
  if (tab !== 'file' && total > 0 && page > Math.ceil(total / SIZE)) redirect(pageHref(Math.ceil(total / SIZE)));
  const pager = total > 0 && <Pager d={sd} page={page} total={total} size={SIZE} href={pageHref} />;
  const blocked = c.status === 'blocked';
  const verified = (on: Date | null) => <Badge tone={on ? 'success' : 'warning'}>{on ? t.account.verified : t.account.notVerified}</Badge>;

  return (
    <>
      <PageHead
        back={{ href: `${base}/customers`, label: d.back }}
        label={c.accountCode}
        title={c.fullName}
        sub={c.companyName ?? undefined}
        action={<>
          {canSee(me.role, 'warehouse') && <ButtonLink href={`${base}/warehouse/statement/${c.id}`} variant="outline" icon="warehouse">{opsDict(locale).statementShort}</ButtonLink>}
          <ButtonLink href={`${base}/orders/new?customer=${c.id}`} variant="primary" icon="plus">{leadsDict(locale).newOrder}</ButtonLink>
          <ButtonLink href={`${base}/store/requests/new?customer=${c.id}`} variant="outline" icon="quote">{entryDict(locale).newRequest}</ButtonLink>
          {canBlock && (
          <ActionForm action={customerStatusAction}>
            <input type="hidden" name="locale" value={locale} />
            <input type="hidden" name="id" value={c.id} />
            <input type="hidden" name="status" value={blocked ? 'active' : 'blocked'} />
            {blocked
              ? <Button variant="primary" icon="check">{d.unblock}</Button>
              : <Button variant="danger" icon="lock" title={d.blockHint}>{d.block}</Button>}
          </ActionForm>
          )}
        </>}
      />
      {blocked && <div className="mb-5"><Alert tone="warning">{d.blockedNote} {d.blockHint}</Alert></div>}

      <div className="mb-5">
        <TabLinks tabs={[
          { href: here, label: cd.file, active: tab === 'file' },
          { href: `${here}?tab=orders`, label: d.orders, active: tab === 'orders', count: counts.orders },
          { href: `${here}?tab=quotes`, label: cd.quotes, active: tab === 'quotes', count: counts.quotes },
          { href: `${here}?tab=shipments`, label: cd.shipments, active: tab === 'shipments', count: counts.shipments },
          { href: `${here}?tab=invoices`, label: d.invoices, active: tab === 'invoices', count: counts.invoices },
          { href: `${here}?tab=tickets`, label: d.tickets, active: tab === 'tickets', count: counts.tickets },
          { href: `${here}?tab=addresses`, label: d.addresses, active: tab === 'addresses', count: counts.addresses },
        ]} />
      </div>

      {tab === 'file' && (
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-5 lg:col-span-2">
          <Card>
            <CrmForm d={cd} locale={locale} owners={owners} due={dueState(c.followUpAt)}
              customer={{ id: c.id, stage: c.stage, seriousness: c.seriousness, source: c.source, followUpAt: c.followUpAt ? ksaDay(c.followUpAt) : '', ownerId: c.ownerId }} />
          </Card>
          <Card label={cd.notes}>
            {notes.length ? (
              <ul className="flex flex-col">
                {notes.map((n) => (
                  <li key={n.id} className="border-b border-line py-3 first:pt-0 last:border-0 last:pb-0">
                    <p className="whitespace-pre-wrap text-[15px] leading-relaxed text-ink">{n.body}</p>
                    <p className="mt-1 text-xs text-muted">{n.staff ?? '—'} · {fmtDate(n.createdAt, locale, true)}</p>
                  </li>
                ))}
              </ul>
            ) : <EmptyState title={cd.noNotes} icon="chat" />}
          </Card>
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          {(canScore || c.aiScore != null) && (
            <AiScoreCard d={aiScoreDict(locale)} locale={locale} customerId={c.id} canScore={canScore}
              score={c.aiScore != null && c.aiScoredAt ? { value: c.aiScore, reasons: c.aiReasons ?? [], nextStep: c.aiNextStep, scoredAt: fmtDate(c.aiScoredAt, locale, true) } : null} />
          )}
          {(canTask || tasks.length > 0) && (
          <Card label={td.open} action={canTask && <TextLink href={`${base}/tasks/new?customer=${c.id}`}>{td.newTask}</TextLink>}>
            {tasks.length ? (
              <ul className="flex flex-col">
                {tasks.map((k) => (
                  <li key={k.id} className="flex flex-col gap-1 border-b border-line py-3 first:pt-0 last:border-0 last:pb-0">
                    <span className="text-[15px] text-ink">{taskTitle(td, k)}</span>
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">{k.assignee} · <TaskDue d={td} locale={locale} task={k} /></span>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-muted">{td.empty}</p>}
          </Card>
          )}
          <Card label={d.channels}>
            <ul className="flex flex-col gap-4">
              {([['chat', c.phone, c.phoneVerifiedAt, t.auth.mobile], ['mail', c.email, c.emailVerifiedAt, t.auth.emailAddr]] as const).map(([icon, v, on, label]) => (
                <li key={label} className="flex items-start gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xs bg-primary text-white"><Icon name={icon} size={18} /></span>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-muted">{label}</p>
                    <p className="truncate text-[15px] text-ink"><bdi dir="ltr">{v ?? '—'}</bdi></p>
                  </div>
                  {v && verified(on)}
                </li>
              ))}
            </ul>
          </Card>
          <Card label={d.profile}>
            <InfoGrid cols={2} items={[
              { label: dict(locale).account.code, value: <bdi dir="ltr" className="text-accent-text">{c.accountCode}</bdi> },
              { label: d.company, value: c.companyName ?? '—' },
              { label: t.auth.country, value: countries[c.country] ?? countryName(c.country, locale) },
              { label: d.preferred, value: c.otpChannel === 'email' ? t.auth.email : t.auth.whatsapp },
              { label: d.joined, value: fmtDate(c.createdAt, locale) },
            ]} />
            {editor}
          </Card>
        </div>
      </div>
      )}
      {tab === 'orders' && (
          <Card label={d.orders} title={`${counts.orders}`} pad={false}>
            {search(true)}
            <div className="p-5 sm:p-6">
            <Rows icon="package" empty={none(d.noOrders)} items={r.orders.map((o) => ({
              key: o.id, href: `${base}/orders/${o.id}`,
              title: <bdi dir="ltr">{o.orderNo}</bdi>,
              meta: `${types[o.type] ?? o.type} · ${fmtDate(o.submittedAt ?? o.createdAt, locale)}${o.byStaff ? ` · ${entryDict(locale).sourceStaff}` : ''}`,
              side: <StatusBadge status={o.status} label={os[o.status] ?? o.status} />,
            }))} />
            </div>
            {pager}
          </Card>
      )}
      {tab === 'quotes' && (
          <Card pad={false}>
            {search()}
            {quotes.length ? (
              <Table head={[cd.col.order, cd.col.version, cd.col.total, cd.col.validUntil, cd.col.status]}>
                {quotes.map((q) => {
                  const state = quoteState(q); // a sent quote past its date counts as expired
                  // a discounted quote waiting for management, or refused by it, never reached the customer
                  const held = q.approval === 'pending' || q.approval === 'rejected';
                  return (
                    <tr key={q.id}>
                      <td><Link className="text-primary hover:text-accent-text" href={`${base}/orders/${q.orderId}`}><bdi dir="ltr">{q.orderNo}</bdi></Link></td>
                      <td className="tabular-nums">{q.version}</td>
                      <td><Money amount={q.total} currency={q.currency} /></td>
                      <td className="whitespace-nowrap">{fmtDate(q.validUntil, locale)}</td>
                      <td>
                        <span className="flex flex-wrap gap-1.5">
                          {held
                            ? <Badge tone={q.approval === 'pending' ? 'warning' : 'accent'}>{cd.approval[q.approval]}</Badge>
                            : <StatusBadge status={state} label={cd.quoteStatus[state] ?? state} />}
                          {q.approval === 'approved' && <Badge tone="success">{cd.approval.approved}</Badge>}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </Table>
            ) : <div className="p-5 sm:p-6"><EmptyState title={none(cd.noQuotes)} icon="calculator" /></div>}
            {pager}
          </Card>
      )}
      {tab === 'shipments' && (
          <Card pad={false}>
            {search()}
            {shipments.length ? (
              <Table head={[cd.col.tracking, cd.col.container, cd.col.status, cd.col.order]}>
                {shipments.map((x) => (
                  <tr key={x.id}>
                    <td>{seeShipments
                      ? <Link className="text-primary hover:text-accent-text" href={`${base}/shipments/${x.id}`}><bdi dir="ltr">{x.trackingNo}</bdi></Link>
                      : <bdi dir="ltr" className="text-ink">{x.trackingNo}</bdi>}</td>
                    <td>{x.containerNo ? <bdi dir="ltr">{x.containerNo}</bdi> : '—'}</td>
                    <td><StatusBadge status={x.stage} label={stages[x.stage] ?? x.stage} /></td>
                    <td><Link className="text-primary hover:text-accent-text" href={`${base}/orders/${x.orderId}`}><bdi dir="ltr">{x.orderNo}</bdi></Link></td>
                  </tr>
                ))}
              </Table>
            ) : <div className="p-5 sm:p-6"><EmptyState title={none(cd.noShipments)} icon="ship" /></div>}
            {pager}
          </Card>
      )}
      {tab === 'invoices' && (
          <Card label={d.invoices} title={`${counts.invoices}`} pad={false}>
            {search(true)}
            <div className="p-5 sm:p-6">
            <Rows icon="invoice" empty={none(d.noInvoices)} items={r.invoices.map((i) => ({
              key: i.id, href: `${base}/invoices/${i.id}`,
              title: <bdi dir="ltr">{i.invoiceNo}</bdi>,
              meta: <>{d.total}: <Money amount={i.total} currency={i.currency} /> · {d.paid}: <Money amount={i.amountPaid} currency={i.currency} /> · {d.due}: {fmtDate(i.dueDate, locale)}</>,
              side: <StatusBadge status={i.status} label={sd.invoiceStatus[i.status] ?? i.status} />,
            }))} />
            </div>
            {pager}
          </Card>
      )}
      {tab === 'tickets' && (
          <Card label={d.tickets} title={`${counts.tickets}`} pad={false} action={<TextLink href={`${base}/tickets/new?customer=${c.id}`}>{entryDict(locale).newTicket}</TextLink>}>
            {search(true)}
            <div className="p-5 sm:p-6">
            <Rows icon="chat" empty={none(d.noTickets)} items={r.tickets.map((k) => ({
              key: k.id, href: `${base}/tickets/${k.id}`,
              title: <><bdi dir="ltr">{k.ticketNo}</bdi> · {k.subject}</>,
              meta: fmtDate(k.lastMessageAt, locale, true),
              side: <StatusBadge status={k.status} label={sd.ticketStatus[k.status] ?? k.status} />,
            }))} />
            </div>
            {pager}
          </Card>
      )}
      {tab === 'addresses' && (
          <Card label={d.addresses} pad={false}>
            {search(true)}
            <div className="p-5 sm:p-6">
            {r.addresses.length ? (
              <ul className="flex flex-col gap-2">
                {r.addresses.map((x) => (
                  <li key={x.id} className="flex flex-col gap-1.5 rounded-xs bg-bg p-4 text-sm">
                    <p className="flex items-center justify-between gap-2 text-ink">{x.label || x.recipientName}{x.isDefault && <Badge tone="deep">{t.account.default}</Badge>}</p>
                    <p className="leading-relaxed text-body">
                      {x.recipientName} · <bdi dir="ltr">{x.phone}</bdi><br />
                      {countries[x.country] ?? countryName(x.country, locale)} · {cityName({ nameAr: x.cityAr, nameEn: x.cityEn }, locale)}
                      {x.district ? ` · ${x.district}` : ''}{x.street ? ` · ${x.street}` : ''}{x.buildingNo ? ` ${x.buildingNo}` : ''}{x.postalCode ? ` · ${x.postalCode}` : ''}
                      {x.shortAddress && <> · <bdi dir="ltr">{x.shortAddress}</bdi></>}
                      {x.addressText && <><br />{x.addressText}</>}
                    </p>
                  </li>
                ))}
              </ul>
            ) : <EmptyState title={none(d.noAddresses)} icon="location" />}
            </div>
            {pager}
          </Card>
      )}
    </>
  );
}
