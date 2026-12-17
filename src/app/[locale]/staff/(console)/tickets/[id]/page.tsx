import { notFound } from 'next/navigation';
import { ActionForm } from '@/ui/toast';
import { fmtDate } from '@/lib/format';
import { fill } from '@/lib/i18n';
import { requireStaff } from '@/modules/staff/session';
import { TicketStatus, TicketThread, categoryLabel, waitedFor } from '@/modules/support/components';
import { StaffReplyForm } from '@/modules/support/forms';
import { dict } from '@/modules/support/i18n';
import { supportRepo, ticketOwnerScope } from '@/modules/support/repo';
import { TICKET_STATUSES } from '@/modules/support/schema';
import { staffAssignAction, staffSetAssigneeAction, staffStatusAction } from '@/modules/support/staff-actions';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { getDb, schema as dbs } from '@/db';
import { Button, Card, InfoGrid, PageHead, Select, TextLink } from '@/ui';
import { agentStaff } from '@/modules/agent/staff';
import { StaffChat, type ChatItem } from '@/modules/support/staff-chat';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function StaffTicketPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  const st = await requireStaff(locale, ['support', 'ops']);
  const t = dict(locale);
  const s = t.staff;
  if (!UUID.test(id)) notFound();
  const r = await supportRepo.staffDetail(id, ticketOwnerScope(st)); // sales staff: only tickets of their own customers
  if (!r) notFound();
  const messages = await supportRepo.messages(id);
  const tk = r.ticket;
  const mine = tk.assignedTo === st.id;
  // management can hand the ticket to anyone who answers customers (not the accountant)
  const team = st.role === 'admin' ? await (await getDb()).select({ id: dbs.staffUsers.id, name: dbs.staffUsers.name }).from(dbs.staffUsers)
    .where(and(eq(dbs.staffUsers.status, 'active'), inArray(dbs.staffUsers.role, ['admin', 'ops', 'support']))).orderBy(asc(dbs.staffUsers.name)) : [];
  // a ticket the customer assistant handed over: the employee sees the whole conversation as a plain chat
  const [link] = await (await getDb()).select({ id: dbs.agentChats.id }).from(dbs.agentChats).where(eq(dbs.agentChats.ticketId, tk.id)).limit(1);
  const ai = link ? await agentStaff.chat(link.id) : null;
  const chatItems: ChatItem[] | null = ai ? [
    ...ai.steps.filter((m) => m.text.trim() && ['user', 'assistant', 'blocked', 'guard'].includes(m.role))
      .map((m) => ({ id: `a${m.id}`, who: (m.role === 'user' || m.role === 'blocked' ? 'customer' : 'ai') as ChatItem['who'], text: m.text, at: new Date(m.at).toISOString() })),
    ...messages.map((m, i): ChatItem => ({
      id: `t${m.id}`, who: i === 0 ? 'note' : m.author === 'staff' ? 'staff' : 'customer', name: m.author === 'staff' && m.authorId !== st.id ? m.staffName : null,
      text: m.body ?? '', at: new Date(m.createdAt).toISOString(), files: m.file?.id ? [{ id: m.file.id, name: m.file.name }] : [],
    })),
  ].sort((a, b) => a.at.localeCompare(b.at)) : null;
  const hidden = <><input type="hidden" name="locale" value={locale} /><input type="hidden" name="ticketId" value={tk.id} /></>;

  return (
    <>
      <PageHead label={tk.ticketNo} title={tk.subject} back={{ href: `/${locale}/staff/tickets`, label: t.back }}
        sub={tk.status === 'open' ? <span className="text-accent-text">{fill(s.waitingFor, { t: waitedFor(t, tk.lastMessageAt) })}</span> : undefined}
        action={<TicketStatus t={t} status={tk.status} />} />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-4">
          {chatItems ? (
            <StaffChat items={chatItems} ticketId={tk.id} customerId={r.customer.id} locale={locale} customerName={r.customer.fullName} closed={tk.status === 'closed'} />
          ) : (<>
          <Card><TicketThread messages={messages} t={t} locale={locale} viewer="staff" customerName={r.customer.fullName} /></Card>
          <Card>
            <StaffReplyForm key={messages.length} t={t} locale={locale} ticketId={tk.id} customerId={r.customer.id} />
          </Card>
          </>)}
        </div>
        <aside className="flex flex-col gap-4">
          <Card title={s.customer} action={<TextLink href={`/${locale}/staff/customers/${r.customer.id}`}>{s.openCustomer}</TextLink>}>
            <InfoGrid cols={2} items={[
              { label: s.customer, value: r.customer.fullName },
              { label: s.account, value: <bdi dir="ltr">{r.customer.accountCode}</bdi> },
              { label: s.phone, value: <a href={`tel:${r.customer.phone}`} className="hover:text-primary"><bdi dir="ltr">{r.customer.phone}</bdi></a> },
              { label: s.email, value: <a href={`mailto:${r.customer.email}`} className="break-all hover:text-primary"><bdi dir="ltr">{r.customer.email}</bdi></a> },
            ]} />
          </Card>
          <Card title={t.details}>
            <InfoGrid cols={2} items={[
              { label: t.col.category, value: categoryLabel(t, tk.category) },
              { label: t.created, value: fmtDate(tk.createdAt, locale, true) },
              { label: t.orderLabel, value: tk.orderId && r.orderNo ? <TextLink href={`/${locale}/staff/orders/${tk.orderId}`}><bdi dir="ltr">{r.orderNo}</bdi></TextLink> : '—' },
              { label: s.assigned, value: mine ? <span className="text-primary">{s.assignedToYou}</span> : (r.assigneeName ?? s.nobody) },
            ]} />
            <div className="mt-5 flex flex-col gap-4">
              {!mine && (
                <ActionForm action={staffAssignAction}>{hidden}<Button variant="primary" size="sm" icon="user">{s.assignMe}</Button></ActionForm>
              )}
              {st.role === 'admin' && (
                <ActionForm key={tk.assignedTo ?? "none"} action={staffSetAssigneeAction} className="flex flex-col gap-2">
                  {hidden}
                  <span className="text-sm text-ink">{s.changeAssignee}</span>
                  <div className="flex gap-2">
                    <Select name="assignee" defaultValue={tk.assignedTo ?? ''} className="h-10 flex-1 text-sm" aria-label={s.changeAssignee}>
                      <option value="">{s.nobody}</option>
                      {team.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                    </Select>
                    <Button variant="outline" size="sm" icon="check">{s.apply}</Button>
                  </div>
                </ActionForm>
              )}
              <ActionForm action={staffStatusAction} className="flex flex-col gap-2">
                {hidden}
                <span className="text-sm text-ink">{s.setStatus}</span>
                <div className="flex gap-2">
                  <Select name="status" defaultValue={tk.status} className="h-10 flex-1 text-sm" aria-label={s.setStatus}>
                    {TICKET_STATUSES.map((x) => <option key={x} value={x}>{t.status[x]}</option>)}
                  </Select>
                  <Button variant="outline" size="sm" icon="check">{s.apply}</Button>
                </div>
              </ActionForm>
            </div>
          </Card>
        </aside>
      </div>
    </>
  );
}
