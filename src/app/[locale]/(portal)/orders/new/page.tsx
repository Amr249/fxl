import Link from '@/ui/link';
import { getDict } from '@/lib/i18n';
import { requireCustomer } from '@/modules/auth/session';
import { Icon, PageHead } from '@/ui';

// /orders/new: every service the customer can request, each opening its own form. The assistant and the help
// articles link here when they mean "a new request" without naming the service.
const SERVICES = [
  ['shipping', 'ship'], ['customs', 'customs'], ['purchase', 'card'], ['transport', 'truck'], ['sourcing', 'search'],
  ['inspection', 'inspection'], ['supplier_payment', 'cash'], ['visit', 'calendar'], ['car', 'car'], ['equipment', 'factory'],
] as const;

export default async function NewRequestPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  await requireCustomer(locale);
  const t = getDict(locale);
  const names = t.services as Record<string, readonly string[]>;
  return (
    <>
      <PageHead title={t.nav.newRequest} />
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {SERVICES.map(([key, icon]) => (
          <li key={key}>
            <Link href={`/${locale}/orders/new/${key}`}
              className="flex h-full items-center gap-3 rounded-md border border-line bg-white p-4 transition-colors hover:border-primary">
              <span className="grid size-11 shrink-0 place-items-center rounded-xs bg-bg text-primary"><Icon name={icon} size={22} /></span>
              <span className="min-w-0">
                <span className="block text-base text-ink">{names[key]?.[0]}</span>
                <span className="block text-sm text-body">{names[key]?.[1]}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
