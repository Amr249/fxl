import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { containersDict } from '@/modules/containers/i18n';
import { containerFacts } from '@/modules/containers/data-file';
import { containersRepo } from '@/modules/containers/repo';
import { LoadingList } from '@/modules/containers/ui';
import { PrintNow } from '@/modules/labels/components';
import { requireStaff } from '@/modules/staff/session';

// Printable data file of a container (A4): its details, the room left and the loading list. Staff only: operations, management and the accountant. No money.
export const metadata: Metadata = { title: 'Container data file' };

export default async function ContainerPrintPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  await requireStaff(locale, ['ops', 'finance']);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const c = await containersRepo.get(id);
  if (!c) notFound();
  const d = containersDict(locale);
  const rows = await containersRepo.linked(id);
  const facts = await containerFacts(c, rows, locale);

  return (
    <div className="min-h-dvh bg-bg py-8 print:bg-white print:py-0">
      <style>{'@page { size: A4; margin: 12mm; } @media print { html, body { background: #fff !important; } }'}</style>
      <div className="mx-auto mb-4 flex w-full max-w-[190mm] justify-end px-4 print:hidden"><PrintNow label={d.print} /></div>
      <main className="mx-auto flex w-full max-w-[190mm] flex-col gap-6 bg-white p-6 text-black print:max-w-none print:p-0">
        <header className="flex items-start justify-between gap-4 border-b-2 border-black pb-4">
          <div className="flex flex-col gap-1">
            <span className="text-sm">{d.dataFile}</span>
            <bdi dir="ltr" className="text-3xl font-bold leading-none">{c.number}</bdi>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element -- a plain image prints reliably */}
          <img src="/brand/fxl-logo-primary.svg" alt="FXL" className="h-10 w-auto" />
        </header>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-4 print:grid-cols-4">
          {facts.filter(([, v]) => v).map(([k, v]) => (
            <div key={k} className="flex flex-col"><dt className="text-xs">{k}</dt><dd className="font-bold"><bdi>{v}</bdi></dd></div>
          ))}
        </dl>
        {c.note && <p className="whitespace-pre-wrap text-sm">{d.note}: {c.note}</p>}
        <h2 className="text-base font-bold">{d.loadingList}</h2>
        <LoadingList d={d} locale={locale} rows={rows} type={c.type} plain />
      </main>
    </div>
  );
}
