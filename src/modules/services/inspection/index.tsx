// Inspection: request type `inspection` (form + answers) and inspection reports for inspection / purchase / equipment orders.
import type { ReactNode } from 'react';
import { riyadhDateIn } from '@/modules/shipments/stages';
import { fmtDate } from '@/lib/format';
import type { Dict } from '@/lib/i18n';
import { Badge, Card, InfoGrid, type BadgeTone } from '@/ui';
import { FileList } from '@/ui/upload';
import type { AddressRow, RefCity, RefPort } from '../types';
import { InspectionRequestForm } from './form';
import { dict } from './i18n';
import { inspectionRepo } from './repo';
import { REPORT_ORDER_TYPES, type InspectionDetailsData } from './schema';
import { reportAllowed } from './service';
import { InspectionReportForm } from './staff-form';

const RESULT_TONE: Record<string, BadgeTone> = { pass: 'success', fail: 'accent', partial: 'warning' };
const Ltr = ({ children }: { children: ReactNode }) => <bdi dir="ltr">{children}</bdi>;
const num = (n: number) => n.toLocaleString('en-US');
const isReportType = (type: string) => (REPORT_ORDER_TYPES as readonly string[]).includes(type);

export function InspectionForm({ locale, cities }: { t: Dict; locale: string; cities: RefCity[]; ports: RefPort[]; addresses: AddressRow[] }) {
  return <InspectionRequestForm locale={locale} cities={cities.filter((c) => c.country === 'CN')} />;
}

/** Request answers (type inspection) and the reports list (inspection / purchase / equipment). The caller checked access. */
export async function InspectionDetails({ orderId, type, locale, staff }: { orderId: string; type: string; locale: string; staff: boolean }) {
  if (!isReportType(type)) return null;
  const t = dict(locale);
  const [order, reports] = await Promise.all([inspectionRepo.order(orderId), inspectionRepo.reports(orderId)]);
  if (!order) return null;
  const photos = await inspectionRepo.photos(reports.map((r) => r.id), !staff);

  let request: ReactNode = null;
  if (type === 'inspection') {
    const d = (order.details ?? {}) as Partial<InspectionDetailsData>;
    const [city, files] = await Promise.all([d.supplierCityId ? inspectionRepo.city(d.supplierCityId) : null, inspectionRepo.requestFiles(orderId, !staff)]);
    request = (
      <Card title={t.requestTitle}>
        <InfoGrid cols={2} items={[
          { label: t.products, value: d.products ? <span className="whitespace-pre-line">{d.products}</span> : '—' },
          { label: t.quantity, value: d.quantity ? <Ltr>{num(d.quantity)}</Ltr> : '—' },
          { label: t.supplierName, value: d.supplierName ? <bdi>{d.supplierName}</bdi> : '—' },
          { label: t.supplierContact, value: d.supplierContact ? <Ltr>{d.supplierContact}</Ltr> : '—' },
          { label: t.supplierCity, value: city ? (locale === 'en' ? city.nameEn : city.nameAr) : '—' },
          { label: t.poRef, value: d.poRef ? <Ltr>{d.poRef}</Ltr> : '—' },
          { label: t.type, value: d.inspectionType ? t.types[d.inspectionType] : '—' },
          { label: t.readyDate, value: fmtDate(d.readyDate ? `${d.readyDate}T12:00:00Z` : null, locale) },
          { label: t.checks, value: d.checks?.length ? d.checks.map((c) => t.checkLabels[c] ?? c).join(locale === 'en' ? ', ' : '، ') : '—' },
        ]} />
        {!!files.length && (
          <div className="mt-6 flex flex-col gap-3">
            <p className="text-sm text-ink">{t.attachments}</p>
            <FileList files={files} locale={locale} />
          </div>
        )}
      </Card>
    );
  }

  // Purchase / equipment orders without any report: nothing to show (their own details card covers the request).
  if (type !== 'inspection' && !reports.length) return null;

  return (
    <>
      {request}
      <Card label={t.reportsLabel} title={t.reportsTitle}>
        {!reports.length ? <p className="text-sm text-muted">{t.noReports}</p> : (
          <ul className="flex flex-col gap-4">
            {reports.map((r) => {
              const mine = photos.filter((f) => f.refId === String(r.id));
              const images = mine.filter((f) => f.mime.startsWith('image/'));
              const docs = mine.filter((f) => !f.mime.startsWith('image/'));
              return (
                <li key={r.id} className="flex flex-col gap-4 rounded-xs bg-bg p-4 sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <Badge tone={RESULT_TONE[r.result] ?? 'muted'}>{t.results[r.result] ?? r.result}</Badge>
                    <span className="text-sm text-muted">{t.inspectedAt}: {fmtDate(r.inspectedAt, locale)}</span>
                  </div>
                  <p className="whitespace-pre-line text-[15px] leading-relaxed text-body">{r.summary}</p>
                  {(r.checkedQty != null || r.defectQty != null) && (
                    <dl className="flex flex-wrap gap-x-8 gap-y-2 text-sm">
                      {r.checkedQty != null && <div className="flex gap-2"><dt className="text-muted">{t.checkedQty}:</dt><dd className="text-ink"><Ltr>{num(r.checkedQty)}</Ltr></dd></div>}
                      {r.defectQty != null && <div className="flex gap-2"><dt className="text-muted">{t.defectQty}:</dt><dd className={r.defectQty > 0 ? 'text-accent-text' : 'text-ink'}><Ltr>{num(r.defectQty)}</Ltr></dd></div>}
                    </dl>
                  )}
                  {!!images.length && (
                    <div className="flex flex-col gap-2">
                      <p className="text-xs text-muted">{t.photos}</p>
                      <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                        {images.map((f) => (
                          <a key={f.id} href={`/api/files/${f.id}`} target="_blank" rel="noopener" className="block aspect-square overflow-hidden rounded-xs bg-white hover:opacity-90">
                            <img src={`/api/files/${f.id}`} alt={f.name} loading="lazy" className="size-full object-cover" />
                          </a>
                        ))}
                      </div>
                    </div>
                  )}
                  {!!docs.length && <div className="[&_li]:bg-white"><FileList files={docs} locale={locale} /></div>}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </>
  );
}

/** Staff console: add a report (only on inspection / purchase / equipment orders that were sent). */
export async function InspectionStaffPanel({ orderId, type, locale }: { orderId: string; type: string; locale: string }) {
  if (!isReportType(type)) return null;
  const order = await inspectionRepo.order(orderId);
  if (!order || !reportAllowed(order.type, order.status)) return null;
  const t = dict(locale);
  const today = riyadhDateIn(0);
  return (
    <Card label={t.reportsLabel} title={t.staffTitle}>
      <p className="mb-5 text-sm text-body">{t.staffSub}</p>
      <InspectionReportForm locale={locale} orderId={orderId} today={today} />
    </Card>
  );
}
