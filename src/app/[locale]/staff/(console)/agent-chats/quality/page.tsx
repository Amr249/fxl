import { notFound } from 'next/navigation';
import { fmtDate } from '@/lib/format';
import { agentQuality } from '@/modules/agent/quality';
import { agentStaffDict } from '@/modules/agent/staff-i18n';
import { requireStaff } from '@/modules/staff/session';
import { Card, PageHead, Stat, Table } from '@/ui';
import Link from '@/ui/link';

const usd = (n: number) => `$${n.toFixed(n < 10 ? 2 : 0)}`;

// Management only: what the customer assistant costs, how it is used, what the safety check stopped, failures, and the
// result of the last automatic test (scripts/agent-evals.mjs).
export default async function AgentQualityPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const me = await requireStaff(locale);
  if (me.role !== 'admin') notFound();
  const t = agentStaffDict(locale);
  const base = `/${locale}/staff/agent-chats`;
  const q = await agentQuality();
  const pct = q.month.budget ? Math.round((q.month.cost / q.month.budget) * 100) : 0;
  const maxDay = Math.max(0.01, ...q.days.map((d) => d.cost));
  const events = (rows: typeof q.blocked) => !rows.length ? <p className="text-sm text-body">{t.noneYet}</p> : (
    <ul className="divide-y divide-line">
      {rows.map((x) => (
        <li key={x.id} className="flex flex-wrap items-start gap-3 py-2.5 text-sm">
          <span dir="auto" className="min-w-0 flex-1 break-words text-ink">{x.note}</span>
          <span className="whitespace-nowrap text-xs text-muted">{fmtDate(x.at, locale, true)}</span>
          {x.chatId && <Link href={`${base}/${x.chatId}`} className="text-primary">{t.openChat}</Link>}
        </li>
      ))}
    </ul>
  );
  return (
    <>
      <PageHead title={t.quality} sub={t.qualitySub} back={{ href: base, label: t.back }} />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={`${t.costUsd} · ${t.month}`} value={usd(q.month.cost)} sub={`${pct}% ${t.budget} (${usd(q.month.budget)})`} tone="primary" icon="cash" />
        <Stat label={`${t.costUsd} · ${t.today}`} value={usd(q.today.cost)} sub={`${q.today.messages} ${t.msgs}`} icon="calculator" />
        <Stat label={`${t.msgs} · ${t.month}`} value={q.month.messages} sub={`${q.month.chats} ${t.chats}`} icon="chat" />
        <Stat label={`${t.sent} · ${t.month}`} value={q.month.sent} sub={`${q.month.handed} ${t.handed}`} icon="package" />
        <Stat label={`${t.blockedN} · ${t.month}`} value={q.month.blocked} icon="lock" tone={q.month.blocked ? 'accent' : 'plain'} />
        <Stat label={`${t.errorsN} · ${t.month}`} value={q.month.errors} icon="warning" tone={q.month.errors ? 'accent' : 'plain'} />
        <Stat label={t.evalLast} value={q.lastEval ? q.lastEval.note.split(' ')[0] : '—'} sub={q.lastEval ? fmtDate(q.lastEval.at, locale, true) : t.evalNone} icon="success" />
        <Stat label={t.helpers} value={usd(q.month.side)} icon="assistant" />
      </div>
      <div className="mb-5 grid gap-5 lg:grid-cols-2">
        <Card title={t.daily}>
          <Table head={[t.day, t.msgs, t.costUsd]}>
            {q.days.map((d) => (
              <tr key={d.day}>
                <td className="whitespace-nowrap text-body" dir="ltr">{d.day}</td>
                <td className="text-body">{d.messages}</td>
                <td><span className="flex items-center gap-2"><span className="h-2 rounded-full bg-primary" style={{ width: `${Math.max(2, (d.cost / maxDay) * 120)}px` }} /><span className="text-body" dir="ltr">{usd(d.cost)}</span></span></td>
              </tr>
            ))}
          </Table>
        </Card>
        <Card title={t.topCustomers}>
          {!q.top.length ? <p className="text-sm text-body">{t.noneYet}</p> : (
            <Table head={[t.customer, t.chats, t.costUsd]}>
              {q.top.map((x) => (
                <tr key={x.code}>
                  <td><span className="block text-ink">{x.name}</span><bdi dir="ltr" className="text-xs text-muted">{x.code}</bdi></td>
                  <td className="text-body">{x.chats}</td>
                  <td className="text-body" dir="ltr">{usd(x.cost)}</td>
                </tr>
              ))}
            </Table>
          )}
        </Card>
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title={t.recentBlocked}>{events(q.blocked)}</Card>
        <Card title={t.recentErrors}>{events(q.errors)}</Card>
      </div>
    </>
  );
}
