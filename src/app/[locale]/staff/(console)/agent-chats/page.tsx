import { fmtDate } from '@/lib/format';
import { PAGE_SIZE, pageHref, pageNo, pageSlice } from '@/lib/paging';
import { searchQ, searchRows } from '@/lib/search';
import { agentStaff } from '@/modules/agent/staff';
import { gapDoneAction } from '@/modules/agent/staff-actions';
import { agentStaffDict } from '@/modules/agent/staff-i18n';
import { dict as staffDict } from '@/modules/staff/i18n';
import { requireStaff } from '@/modules/staff/session';
import { SettingsTabs } from '@/modules/staff/settings-tabs';
import { Pager } from '@/modules/staff/ui';
import { Badge, Button, ButtonLink, Card, EmptyState, PageHead, SearchBox, Table } from '@/ui';
import Link from '@/ui/link';
import { ActionForm } from '@/ui/toast';

// The customer assistant's conversations (newest first) and, for management, the questions it could not answer.
export default async function AgentChatsPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ q?: string; page?: string }> }) {
  const { locale } = await params;
  const me = await requireStaff(locale);
  const admin = me.role === 'admin';
  const t = agentStaffDict(locale);
  const sd = staffDict(locale);
  const base = `/${locale}/staff/agent-chats`;
  const sp = await searchParams;
  const q = searchQ(sp.q);
  const [all, gaps] = await Promise.all([agentStaff.chats(), admin ? agentStaff.gaps() : Promise.resolve([])]);
  const { rows, total, page } = pageSlice(searchRows(all, q, (x) => [x.customer, x.accountCode, x.title, x.orderNo]), pageNo(sp.page));
  const tone = { ai: 'primary', human: 'warning', closed: 'muted' } as const;
  return (
    <>
      <PageHead title={t.title} action={admin ? <ButtonLink href={`${base}/quality`} size="sm" variant="outline" icon="calculator">{t.quality}</ButtonLink> : undefined} />
      <SettingsTabs locale={locale} admin={admin} active="agent" />
      {admin && (
        <Card title={`${t.gaps} (${gaps.length})`} className="mb-5">
          <p className="mb-3 text-sm text-muted">{t.gapsSub}</p>
          {!gaps.length ? <p className="text-sm text-body">{t.noGaps}</p> : (
            <ul className="divide-y divide-line">
              {gaps.slice(0, 20).map((x) => (
                <li key={x.id} className="flex flex-wrap items-center gap-3 py-2.5">
                  <span dir="auto" className="min-w-0 flex-1 text-sm text-ink">{x.question}</span>
                  <span className="text-xs text-muted">{fmtDate(x.createdAt, locale)}</span>
                  {x.chatId && <Link href={`${base}/${x.chatId}`} className="text-sm text-primary">{t.openChat}</Link>}
                  <ActionForm action={gapDoneAction}>
                    <input type="hidden" name="locale" value={locale} /><input type="hidden" name="id" value={x.id} />
                    <Button type="submit" size="sm" variant="outline" icon="check">{t.done}</Button>
                  </ActionForm>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
      <Card className="min-w-0 !p-0">
        <SearchBox action={base} q={q} placeholder={t.find} clearLabel={sd.search.clear} />
        {total === 0 ? <div className="p-6"><EmptyState title={q ? sd.search.none : t.empty} icon={q ? 'search' : 'chat'} /></div> : (
          <Table head={[t.chat, t.customer, t.status, t.messages, t.result, t.updated]}>
            {rows.map((x) => (
              <tr key={x.id} className="relative cursor-pointer">
                <td className="max-w-80"><Link href={`${base}/${x.id}`} dir="auto" className="block truncate text-[15px] text-ink after:absolute after:inset-0 hover:text-primary">{x.title}</Link></td>
                <td><span className="block text-ink">{x.customer}</span><bdi dir="ltr" className="text-xs text-muted">{x.accountCode}</bdi></td>
                <td><Badge tone={tone[x.status as keyof typeof tone] ?? 'muted'}>{t.st[x.status] ?? x.status}</Badge></td>
                <td className="text-body">{x.messages}</td>
                <td className="whitespace-nowrap text-body">{x.orderNo ? <bdi dir="ltr">{x.orderNo}</bdi> : x.ticketId ? t.ticket : '—'}</td>
                <td className="whitespace-nowrap text-muted">{fmtDate(x.updatedAt, locale)}</td>
              </tr>
            ))}
          </Table>
        )}
        {total > PAGE_SIZE && <Pager d={sd} page={page} total={total} size={PAGE_SIZE} href={pageHref(base, { q })} />}
      </Card>
    </>
  );
}
