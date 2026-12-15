import { notFound } from 'next/navigation';
import { fmtDate } from '@/lib/format';
import { requireCustomer } from '@/modules/auth/session';
import { productBySlug } from '@/modules/store/catalog';
import { Gallery, QuoteForm } from '@/modules/store/portal-components';
import { groupSpecs, storeDict, storeList, storeText } from '@/modules/store/portal-i18n';
import { customerQuoteRequests } from '@/modules/store/requests';
import { Badge, Card, Icon, PageHead, type BadgeTone } from '@/ui';

const TONE: Record<string, BadgeTone> = { new: 'warning', answered: 'success', closed: 'muted' };

export default async function ProductPage({ params }: { params: Promise<{ locale: string; slug: string }> }) {
  const { locale, slug } = await params;
  const c = await requireCustomer(locale);
  const t = storeDict(locale);
  let key = slug;
  try { key = decodeURIComponent(slug); } catch { /* keep it as it came */ }
  const p = await productBySlug(key);
  if (!p) notFound();
  const requests = await customerQuoteRequests(c.id, { productId: p.id });

  const name = storeText(p.name, locale);
  const summary = storeText(p.summary, locale);
  const features = storeList(p.features, locale).filter((x) => typeof x === 'string' && x.trim());
  const specs = groupSpecs(storeList(p.specs, locale).filter((x) => x && x.label && x.value));
  const meta = [p.brand, p.model].filter(Boolean).join(' · ');

  return (
    <>
      <PageHead back={{ href: `/${locale}/products`, label: t.back }} label={storeText(p.category.name, locale)} title={name}
        sub={meta ? <bdi dir="ltr" className="text-accent-text">{meta}</bdi> : undefined} />
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex min-w-0 flex-col gap-4">
          <Card>
            <Gallery images={p.images} alt={name} t={t} />
            {summary && <p className="mt-5 text-[15px] leading-relaxed text-body">{summary}</p>}
          </Card>

          {features.length > 0 && (
            <Card title={t.features}>
              <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {features.map((f, i) => (
                  <li key={i} className="flex items-start gap-2.5 text-[15px] leading-relaxed text-ink">
                    <Icon name="check" size={18} className="mt-1 text-accent" />{f}
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {specs.length > 0 && (
            <Card title={t.specs} pad={false}>
              <div className="overflow-x-auto pb-2">
                <table className="w-full text-start text-sm">
                  {specs.map((g) => (
                    <tbody key={g.group} className="[&>tr]:border-b [&>tr]:border-line [&>tr:last-child]:border-0">
                      {g.group && <tr><th colSpan={2} scope="colgroup" className="bg-bg px-5 py-2.5 text-start text-xs font-normal text-muted sm:px-6">{g.group}</th></tr>}
                      {g.rows.map((s, i) => (
                        <tr key={i}>
                          <th scope="row" className="w-2/5 px-5 py-3 text-start align-top font-normal text-body sm:px-6">{s.label}</th>
                          <td className="px-5 py-3 align-top text-ink sm:px-6"><bdi>{s.value}</bdi></td>
                        </tr>
                      ))}
                    </tbody>
                  ))}
                </table>
              </div>
            </Card>
          )}

          {p.catalogUrl && (
            <Card title={t.catalog}>
              <a href={p.catalogUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 text-[15px] text-primary hover:text-primary-deep">
                <Icon name="document" size={18} />{t.catalogOpen}<Icon name="external-link" size={16} />
              </a>
            </Card>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-[88px]">
          <Card title={t.quoteTitle}>
            <p className="mb-5 text-sm leading-relaxed text-body">{t.quoteSub}</p>
            <QuoteForm t={t} locale={locale} slug={p.slug} hasOpen={requests.some((r) => r.status === 'new')} />
          </Card>

          <Card title={t.productRequests}>
            {requests.length ? (
              <ul className="flex flex-col">
                {requests.map((r) => (
                  <li key={r.id} className="flex flex-col gap-1.5 border-b border-line py-3 first:pt-0 last:border-0 last:pb-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm text-ink">{t.quantity}: <bdi dir="ltr">{r.quantity}</bdi></span>
                      <Badge tone={TONE[r.status] ?? 'muted'}>{t.status[r.status] ?? r.status}</Badge>
                    </div>
                    <span className="text-xs text-muted">{fmtDate(r.createdAt, locale, true)}</span>
                    {r.note && <p className="whitespace-pre-line text-sm leading-relaxed text-body">{r.note}</p>}
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm leading-relaxed text-muted">{t.noRequests}</p>}
          </Card>
        </div>
      </div>
    </>
  );
}
