import { fill } from '@/lib/i18n';
import { ClaimList } from '@/modules/claims/components';
import { dict } from '@/modules/claims/i18n';
import { claimsRepo } from '@/modules/claims/repo';
import { CLAIM_STATUSES } from '@/modules/claims/schema';
import { requireStaff } from '@/modules/staff/session';
import { Card, EmptyState, Input, PageHead, TabLinks } from '@/ui';

type SP = { q?: string; status?: string };

export default async function StaffClaimsPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<SP> }) {
  const { locale } = await params;
  const sp = await searchParams;
  await requireStaff(locale, ['ops', 'support', 'finance']);
  const t = dict(locale);
  const s = t.staff;
  // '' = open (default), 'all' = everything, or one status
  const status = sp.status === 'all' ? 'all' : (CLAIM_STATUSES as readonly string[]).includes(sp.status ?? '') ? sp.status! : '';
  const q = sp.q?.trim().slice(0, 80) || undefined;
  const [rows, counts] = await Promise.all([
    claimsRepo.staffList({ status: status === 'all' ? undefined : status || 'open', q }),
    claimsRepo.staffCounts(),
  ]);

  const base = `/${locale}/staff/claims`;
  const href = (st: string) => {
    const qs = new URLSearchParams(Object.entries({ q, status: st }).filter(([, x]) => x) as [string, string][]).toString();
    return qs ? `${base}?${qs}` : base;
  };
  const openCount = (counts.submitted ?? 0) + (counts.under_review ?? 0) + (counts.approved ?? 0);
  const allCount = Object.values(counts).reduce((a, n) => a + n, 0);

  return (
    <>
      <PageHead label={s.label} title={s.title} sub={s.sub} />
      <div className="mb-4">
        <TabLinks tabs={[
          { href: href(''), label: s.openStatuses, active: status === '', count: openCount },
          ...CLAIM_STATUSES.map((x) => ({ href: href(x), label: t.status[x], active: status === x, count: counts[x] ?? 0 })),
          { href: href('all'), label: s.allStatuses, active: status === 'all', count: allCount },
        ]} />
      </div>
      <Card>
        <form className="mb-5 grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
          {status && <input type="hidden" name="status" value={status} />}
          <Input name="q" defaultValue={q ?? ''} placeholder={s.search} className="h-10 text-sm" aria-label={s.search} />
          <button className="h-10 rounded-xs bg-primary px-5 text-sm text-white hover:bg-primary-deep">{s.searchBtn}</button>
        </form>
        {rows.length ? <ClaimList rows={rows} t={t} locale={locale} base={base} staff /> : <EmptyState icon="warning" title={s.empty} />}
        <p className="mt-4 text-xs text-muted">{fill(s.count, { n: rows.length })}</p>
      </Card>
    </>
  );
}
