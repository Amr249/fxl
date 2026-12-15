import Link from '@/ui/link';
import { fmtDate } from '@/lib/format';
import { fill } from '@/lib/i18n';
import { PAGE_SIZE, pageNo, pageSlice } from '@/lib/paging';
import { searchQ } from '@/lib/search';
import { requireCustomer } from '@/modules/auth/session';
import { DocumentUploadForm } from '@/modules/documents/forms';
import { dict } from '@/modules/documents/i18n';
import { DOC_GROUP_KEYS, documentsRepo, groupOf, UPLOAD_KINDS, type DocGroup } from '@/modules/documents/repo';
import { dict as staffDict } from '@/modules/staff/i18n';
import { Pager } from '@/modules/staff/ui';
import { ButtonLink, Card, EmptyState, Icon, PageHead, SearchInput, Select, Tag, TabLinks } from '@/ui';

type Item = { key: string; group: DocGroup; name: string; href: string; download?: string; date: Date; orderId: string | null; orderNo: string | null; size?: number; image?: boolean; fxl: boolean };

export default async function DocumentsPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ kind?: string; order?: string; q?: string; upload?: string; page?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  const t = dict(locale);
  const c = await requireCustomer(locale);
  const group = DOC_GROUP_KEYS.includes(sp.kind as DocGroup) ? (sp.kind as DocGroup) : undefined;
  const orders = await documentsRepo.orders(c.id);
  const orderId = orders.some((o) => o.id === sp.order) ? sp.order : undefined;
  const q = searchQ(sp.q);
  const sd = staffDict(locale);

  const [files, invoices] = await Promise.all([documentsRepo.files(c.id, { orderId, q }), documentsRepo.invoices(c.id, { orderId, q })]);
  const all: Item[] = [
    ...files.map((f) => ({
      key: f.id, group: groupOf(f.kind), name: f.name, href: `/api/files/${f.id}`, download: `/api/files/${f.id}?download=1`, date: f.createdAt,
      orderId: f.orderId, orderNo: f.orderNo, size: f.size, image: f.mime.startsWith('image/'), fxl: f.uploadedBy === 'staff',
    })),
    ...invoices.map((i) => ({ key: i.id, group: 'invoice' as const, name: i.invoiceNo, href: `/${locale}/invoices/${i.id}/print`, date: i.issuedAt, orderId: i.orderId, orderNo: i.orderNo, fxl: true })),
  ].sort((a, b) => b.date.getTime() - a.date.getTime());
  const counts = Object.fromEntries(DOC_GROUP_KEYS.map((g) => [g, all.filter((x) => x.group === g).length])) as Record<DocGroup, number>;
  // The list is files and invoices merged and grouped by kind, so it is paged after the merge: 20 documents a page,
  // in the order they are shown (kind by kind, newest first inside a kind). The counts are of the whole list.
  const shown = (group ? all.filter((x) => x.group === group) : all).slice().sort((a, b) => DOC_GROUP_KEYS.indexOf(a.group) - DOC_GROUP_KEYS.indexOf(b.group));
  const pg = pageSlice(shown, pageNo(sp.page));
  const groups = (group ? [group] : DOC_GROUP_KEYS).filter((g) => pg.rows.some((x) => x.group === g));

  const qs = (p: Record<string, string | undefined>) => {
    const u = new URLSearchParams(Object.entries({ kind: group, order: orderId, q, ...p }).filter(([, v]) => v) as [string, string][]).toString();
    return `/${locale}/documents${u ? `?${u}` : ''}`;
  };
  const filtered = !!(orderId || q || group);
  const up = sp.upload === '1' ? '1' : undefined;

  return (
    <>
      <PageHead title={t.title}
        action={sp.upload === '1' ? undefined : <ButtonLink href={qs({ upload: '1' })} variant="accent" icon="upload">{t.upload}</ButtonLink>} />

      {sp.upload === '1' && (
        <Card label={t.label} title={t.uploadTitle} className="mb-6" action={<Link href={qs({ upload: undefined })} className="text-sm text-muted hover:text-primary">{t.close}</Link>}>
          <p className="mb-5 text-sm leading-relaxed text-body">{t.uploadSub}</p>
          <DocumentUploadForm locale={locale} kinds={UPLOAD_KINDS} orders={orders} defaultOrderId={orderId} />
        </Card>
      )}

      <div className="mb-4">
        <TabLinks tabs={[
          { href: qs({ kind: undefined }), label: t.kinds.all, active: !group, count: all.length },
          ...DOC_GROUP_KEYS.map((g) => ({ href: qs({ kind: g }), label: t.kinds[g], active: group === g, count: counts[g] })),
        ]} />
      </div>

      <Card>
        <form className="mb-6 flex flex-wrap items-center gap-2">
          {group && <input type="hidden" name="kind" value={group} />}
          <SearchInput q={q} placeholder={t.search} clearLabel={sd.search.clear} className="w-full sm:w-72" />
          <Select name="order" defaultValue={orderId ?? ''} className="w-full text-sm sm:w-56">
            <option value="">{t.allOrders}</option>
            {orders.map((o) => <option key={o.id} value={o.id}>{o.orderNo}</option>)}
          </Select>
          <button className="h-12 rounded-xs bg-bg px-4 text-sm text-primary hover:bg-tint">{t.filter}</button>
          {filtered && <Link href={`/${locale}/documents`} className="px-2 text-sm text-muted hover:text-primary">{t.clear}</Link>}
          <span className="ms-auto text-xs text-muted">{fill(t.shown, { n: shown.length })}</span>
        </form>

        {!shown.length ? (
          <EmptyState icon="document" title={filtered ? t.emptyFilter : t.empty} sub={filtered ? undefined : t.emptySub} />
        ) : (
          <div className="flex flex-col gap-8">
            {groups.map((g) => (
              <section key={g} className="flex flex-col gap-3">
                <h2 className="flex items-center gap-3 text-base text-ink">{t.kinds[g]}<span className="text-xs text-muted">{counts[g]}</span><span className="h-px flex-1 bg-line" /></h2>
                <ul className="flex flex-col gap-1.5">
                  {pg.rows.filter((x) => x.group === g).map((x) => (
                    <li key={x.key} className="flex flex-wrap items-center gap-3 rounded-xs bg-bg px-3 py-2.5 sm:flex-nowrap">
                      <Icon name={g === 'invoice' ? 'invoice' : x.image ? 'eye' : 'document'} size={18} className="shrink-0 text-primary" />
                      <a href={x.href} target="_blank" rel="noopener" className="min-w-0 flex-1 truncate text-sm text-ink hover:text-primary"><bdi>{x.name}</bdi></a>
                      {x.fxl && <Tag className="bg-white">{t.byFxl}</Tag>}
                      {x.orderNo && x.orderId && (
                        <Link href={qs({ order: x.orderId })} className="text-xs text-body hover:text-primary"><bdi dir="ltr">{x.orderNo}</bdi></Link>
                      )}
                      <span className="text-xs whitespace-nowrap text-muted">{fmtDate(x.date, locale)}</span>
                      {x.size !== undefined && <span className="hidden text-xs text-muted sm:inline" dir="ltr">{(x.size / 1024 / 1024).toFixed(1)} MB</span>}
                      <a href={x.download ?? x.href} target={x.download ? undefined : '_blank'} rel="noopener" aria-label={t.download} title={t.download}
                        className="grid size-8 shrink-0 place-items-center rounded-xs text-primary hover:bg-white"><Icon name="download" size={16} /></a>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
        <div className="-mx-5 mt-5 -mb-5 sm:-mx-6 sm:-mb-6"><Pager d={sd} page={pg.page} total={pg.total} size={PAGE_SIZE} href={(p) => qs({ upload: up, page: p > 1 ? String(p) : undefined })} /></div>
      </Card>
    </>
  );
}
