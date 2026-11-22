import Link from 'next/link';
import { fill } from '@/lib/i18n';
import { dict as quotesDict } from '@/modules/quotes/i18n';
import { ShipmentList } from '@/modules/shipments/components';
import { dict } from '@/modules/shipments/i18n';
import { shipmentsRepo } from '@/modules/shipments/repo';
import { SHIPMENT_STAGES } from '@/modules/shipments/stages';
import { requireStaff } from '@/modules/staff/session';
import { Card, Icon, Input, PageHead, TabLinks } from '@/ui';

const PER_PAGE = 25;

export default async function StaffShipmentsPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ stage?: string; q?: string; page?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  await requireStaff(locale);
  const t = dict(locale);
  const pg = quotesDict(locale).staff;
  const stage = (SHIPMENT_STAGES as readonly string[]).includes(sp.stage ?? '') ? sp.stage : undefined;
  const q = sp.q?.trim().slice(0, 80) || undefined;
  const page = Math.max(1, Math.min(10_000, Number.parseInt(sp.page ?? '1', 10) || 1));
  const [{ rows, total }, counts] = await Promise.all([shipmentsRepo.staffList({ stage, q, page, perPage: PER_PAGE }), shipmentsRepo.stageCounts()]);
  const pages = Math.max(1, Math.ceil(total / PER_PAGE));
  const base = `/${locale}/staff/shipments`;
  const href = (p: Record<string, string | number | undefined>) =>
    `${base}?${new URLSearchParams(Object.entries({ stage, q, ...p }).filter(([k, v]) => v !== undefined && v !== '' && !(k === 'page' && String(v) === '1')).map(([k, v]) => [k, String(v)])).toString()}`;
  const n = (k?: string) => counts.filter((c) => !k || c.stage === k).reduce((a, c) => a + c.n, 0);

  return (
    <>
      <PageHead title={t.staff.title} sub={t.staff.sub} />
      <div className="flex flex-col gap-5">
        <TabLinks tabs={[
          { href: href({ stage: undefined, page: undefined }), label: t.staff.all, active: !stage, count: n() },
          ...SHIPMENT_STAGES.map((k) => ({ href: href({ stage: k, page: undefined }), label: t.stages[k], active: stage === k, count: n(k) })),
        ]} />
        <Card>
          <form className="mb-5 flex flex-col gap-2 sm:flex-row" action={base}>
            {stage && <input type="hidden" name="stage" value={stage} />}
            <Input name="q" defaultValue={q} placeholder={t.staff.search} aria-label={t.staff.search} className="h-10 text-sm sm:flex-1" />
            <button className="inline-flex h-10 items-center justify-center gap-2 rounded-xs bg-primary px-5 text-sm text-white hover:bg-primary-deep"><Icon name="search" size={16} />{t.staff.filter}</button>
          </form>
          <ShipmentList rows={rows} locale={locale} base={base} staff />
          {pages > 1 && (
            <nav className="mt-5 flex items-center justify-between gap-3 text-sm">
              {page > 1 ? <Link href={href({ page: page - 1 })} className="rounded-xs bg-bg px-4 py-2 text-primary hover:bg-tint">{pg.prev}</Link> : <span />}
              <span className="text-muted">{fill(pg.page, { p: page, n: pages })}</span>
              {page < pages ? <Link href={href({ page: page + 1 })} className="rounded-xs bg-bg px-4 py-2 text-primary hover:bg-tint">{pg.next}</Link> : <span />}
            </nav>
          )}
        </Card>
      </div>
    </>
  );
}
