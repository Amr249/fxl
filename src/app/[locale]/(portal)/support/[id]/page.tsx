import { notFound } from 'next/navigation';
import { ActionForm } from '@/ui/toast';
import { fmtDate } from '@/lib/format';
import { requireCustomer } from '@/modules/auth/session';
import { resolveTicketAction } from '@/modules/support/actions';
import { TicketStatus, TicketThread, categoryLabel } from '@/modules/support/components';
import { ReplyForm } from '@/modules/support/forms';
import { dict } from '@/modules/support/i18n';
import { supportRepo } from '@/modules/support/repo';
import { Alert, Button, Card, InfoGrid, PageHead, TextLink } from '@/ui';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function TicketPage({ params, searchParams }: { params: Promise<{ locale: string; id: string }>; searchParams: Promise<{ sent?: string }> }) {
  const { locale, id } = await params;
  const sp = await searchParams;
  const t = dict(locale);
  const c = await requireCustomer(locale);
  if (!UUID.test(id)) notFound();
  const r = await supportRepo.get(id, c.id);
  if (!r) notFound();
  const messages = await supportRepo.messages(id);
  const tk = r.ticket;
  const canResolve = tk.status === 'open' || tk.status === 'answered';

  return (
    <>
      <PageHead label={tk.ticketNo} title={tk.subject} back={{ href: `/${locale}/support`, label: t.back }} action={<TicketStatus t={t} status={tk.status} />} />
      {sp.sent === '1' && <div className="mb-4"><Alert tone="success">{t.sent}</Alert></div>}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex min-w-0 flex-col gap-4">
          <Card><TicketThread messages={messages} t={t} locale={locale} viewer="customer" /></Card>
          <Card>
            {tk.status === 'closed'
              ? <Alert tone="info">{t.closedHint}</Alert>
              : <ReplyForm key={messages.length} t={t} locale={locale} ticketId={tk.id} hint={tk.status === 'resolved' ? t.reopenHint : undefined} />}
          </Card>
        </div>
        <aside className="flex flex-col gap-4">
          <Card title={t.details}>
            <InfoGrid cols={2} items={[
              { label: t.col.ticket, value: <bdi dir="ltr">{tk.ticketNo}</bdi> },
              { label: t.col.category, value: categoryLabel(t, tk.category) },
              { label: t.created, value: fmtDate(tk.createdAt, locale) },
              { label: t.lastUpdate, value: fmtDate(tk.lastMessageAt, locale, true) },
            ]} />
            {tk.orderId && r.orderNo && (
              <div className="mt-5 flex flex-col gap-2">
                <span className="text-xs text-muted">{t.orderLabel}</span>
                <TextLink href={`/${locale}/orders/${tk.orderId}`}><bdi dir="ltr">{r.orderNo}</bdi></TextLink>
              </div>
            )}
          </Card>
          {canResolve && (
            <Card>
              <p className="mb-4 text-sm leading-relaxed text-body">{t.resolveHint}</p>
              <ActionForm action={resolveTicketAction}>
                <input type="hidden" name="locale" value={locale} />
                <input type="hidden" name="ticketId" value={tk.id} />
                <Button variant="outline" size="sm" icon="check">{t.resolve}</Button>
              </ActionForm>
            </Card>
          )}
        </aside>
      </div>
    </>
  );
}
