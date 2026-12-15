import Link from '@/ui/link';
import { redirect } from 'next/navigation';
import { fmtDate } from '@/lib/format';
import { searchQ } from '@/lib/search';
import { lastPage, PAGE_SIZE, pageHref, pageNo } from '@/lib/paging';
import { dict as staffDict } from '@/modules/staff/i18n';
import { entryDict } from '@/modules/staff-entry/i18n';
import { requireStaff } from '@/modules/staff/session';
import { Pager } from '@/modules/staff/ui';
import { put, storeAdminDict, storeText } from '@/modules/store/admin-i18n';
import { storeAdminRepo } from '@/modules/store/admin-repo';
import { REQUEST_STATUSES, type RequestStatus } from '@/modules/store/admin-schema';
import { RequestForm, Thumb } from '@/modules/store/admin-ui';
import { Badge, type BadgeTone, ButtonLink, Card, EmptyState, PageHead, SearchBox, TabLinks } from '@/ui';

const TONE: Record<string, BadgeTone> = { new: 'accent', answered: 'deep', closed: 'muted' };

export default async function StaffStoreRequestsPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ q?: string; status?: string; page?: string }> }) {
  const { locale } = await params;
  await requireStaff(locale, ['admin']);
  const t = storeAdminDict(locale);
  const r = t.requests;
  const sp = await searchParams;
  const wanted = sp.status;
  const status = (REQUEST_STATUSES as readonly string[]).includes(wanted ?? '') ? (wanted as RequestStatus) : undefined;
  const page = pageNo(sp.page);
  const find = searchQ(sp.q);
  const sd = staffDict(locale);
  const [{ rows, total: found }, counts] = await Promise.all([storeAdminRepo.requests({ q: find, status, page, size: PAGE_SIZE }), storeAdminRepo.requestCounts()]);
  const base = `/${locale}/staff/store/requests`;
  const href = pageHref(base, { status, q: find });
  // a page past the end (the list shrank, or a typed number) goes to the last page
  if (!rows.length && found > 0 && page > 1) redirect(href(lastPage(found)));
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  return (
    <>
      <PageHead title={r.title} sub={r.sub} back={{ href: `/${locale}/staff/store`, label: t.back }} action={<ButtonLink href={`${base}/new`} variant="accent" icon="plus">{entryDict(locale).newRequest}</ButtonLink>} />
      <div className="flex flex-col gap-5">
        <TabLinks tabs={[
          { href: base, label: r.all, active: !status, count: total },
          ...REQUEST_STATUSES.map((s) => ({ href: `${base}?status=${s}`, label: r.status[s], active: status === s, count: counts[s] ?? 0 })),
        ]} />
        {(total > 0 || find) && <Card pad={false}><SearchBox action={base} q={find} placeholder={t.find.requests} clearLabel={sd.search.clear} keep={{ status }} className="p-4" /></Card>}
        {rows.length === 0 ? <Card><EmptyState title={find ? sd.search.none : r.empty} sub={find ? undefined : r.emptySub} icon={find ? 'search' : 'quote'} /></Card> : rows.map(({ request: q, product, customer, handledByName }) => (
          <Card key={`${q.id}-${q.status}-${q.handledAt?.toISOString() ?? ''}`}>
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <Link href={`/${locale}/staff/store/${product.id}`} className="flex min-w-0 items-center gap-3 text-ink hover:text-primary">
                  <Thumb src={product.images[0]} label={t.noImage} />
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <span>{storeText(product.name, locale)}</span>
                    <span className="text-xs text-muted" dir="ltr">{[product.brand, product.model].filter(Boolean).join(' · ')}</span>
                  </span>
                </Link>
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-sm text-muted">{fmtDate(q.createdAt, locale, true)}</span>
                  <Badge tone={TONE[q.status] ?? 'muted'}>{r.status[q.status] ?? q.status}</Badge>
                </div>
              </div>
              <div className="grid gap-4 rounded-xs bg-bg p-4 text-sm sm:grid-cols-[1fr_8rem_2fr]">
                <div className="flex min-w-0 flex-col gap-1">
                  <Link href={`/${locale}/staff/customers/${customer.id}`} className="text-primary underline hover:text-accent-text">{customer.fullName}</Link>
                  {customer.companyName && <span className="text-body">{customer.companyName}</span>}
                  <span className="text-body" dir="ltr">{customer.phone}</span>
                  <span className="text-xs text-muted" dir="ltr">{customer.accountCode}</span>
                </div>
                <div className="flex flex-col gap-1">
                  <span className="text-xs text-muted">{r.quantity}</span>
                  <span className="text-ink" dir="ltr">{q.quantity}</span>
                </div>
                <div className="flex min-w-0 flex-col gap-1">
                  <span className="text-xs text-muted">{r.customerNote}</span>
                  <p className="whitespace-pre-wrap break-words leading-relaxed text-ink">{q.note || <span className="text-muted">{r.noNote}</span>}</p>
                </div>
              </div>
              <RequestForm t={t} locale={locale} request={{ id: q.id, status: q.status, staffNote: q.staffNote ?? '' }} />
              {q.handledAt && <p className="text-xs text-muted">{put(r.handled, { name: handledByName ?? '—', date: fmtDate(q.handledAt, locale, true) })}</p>}
            </div>
          </Card>
        ))}
        {found > PAGE_SIZE && <div className="rounded-xs bg-white [&>nav]:border-t-0"><Pager d={sd} page={page} total={found} size={PAGE_SIZE} href={href} /></div>}
      </div>
    </>
  );
}
