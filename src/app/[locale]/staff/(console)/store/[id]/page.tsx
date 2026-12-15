import { notFound } from 'next/navigation';
import { fmtDate } from '@/lib/format';
import { requireStaff } from '@/modules/staff/session';
import { put, storeAdminDict, storeText } from '@/modules/store/admin-i18n';
import { storeAdminRepo } from '@/modules/store/admin-repo';
import { specsToText } from '@/modules/store/admin-schema';
import { ProductCommands, ProductForm } from '@/modules/store/admin-ui';
import { Badge, Card, PageHead, TextLink } from '@/ui';

export default async function StaffStoreProductPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  await requireStaff(locale, ['admin']);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const t = storeAdminDict(locale);
  const [p, categories, requests] = await Promise.all([storeAdminRepo.product(id), storeAdminRepo.categories(), storeAdminRepo.productRequests(id)]);
  if (!p) notFound();
  return (
    <>
      <PageHead title={storeText(p.name, locale)} back={{ href: `/${locale}/staff/store`, label: t.back }}
        sub={<span className="flex flex-wrap items-center gap-3"><Badge tone={p.hidden ? 'warning' : 'success'}>{p.hidden ? t.hidden : t.visible}</Badge><span className="text-sm text-muted">{t.cols.updated}: {fmtDate(p.updatedAt, locale, true)}</span></span>} />
      <div className="flex max-w-5xl flex-col gap-5">
        <Card title={t.product.editTitle}>
          <ProductForm t={t} locale={locale}
            categories={categories.map((c) => ({ id: c.cat.id, name: storeText(c.cat.name, locale), hidden: c.cat.hidden }))}
            product={{
              id: p.id, categoryId: p.categoryId, slug: p.slug, nameAr: p.name.ar, nameEn: p.name.en ?? '', nameZh: p.name.zh ?? '',
              summaryAr: p.summary?.ar ?? '', summaryEn: p.summary?.en ?? '', brand: p.brand ?? '', model: p.model ?? '',
              featuresAr: (p.features?.ar ?? []).join('\n'), featuresEn: (p.features?.en ?? []).join('\n'),
              specsAr: specsToText(p.specs?.ar), specsEn: specsToText(p.specs?.en),
              catalogUrl: p.catalogUrl ?? '', internalNote: p.internalNote ?? '', sort: p.sort, hidden: p.hidden, images: p.images,
            }} />
        </Card>
        <Card title={t.product.danger}>
          <p className="mb-4 text-sm leading-relaxed text-body">
            {t.product.deleteNote}{requests > 0 && <> {put(t.product.hasRequests, { n: requests })}</>}
          </p>
          <div className="flex flex-wrap items-center gap-4">
            <ProductCommands t={t} locale={locale} id={p.id} hidden={p.hidden} requests={requests} />
            {requests > 0 && <TextLink href={`/${locale}/staff/store/requests`}>{t.quoteRequests}</TextLink>}
          </div>
        </Card>
      </div>
    </>
  );
}
