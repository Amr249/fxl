import { notFound } from 'next/navigation';
import { fmtDate } from '@/lib/format';
import { Markdown, inferTextDirection } from '@/modules/assistant/markdown';
import { agentStaff } from '@/modules/agent/staff';
import { agentStaffDict } from '@/modules/agent/staff-i18n';
import { requireStaff } from '@/modules/staff/session';
import { Badge, ButtonLink, Card, PageHead, cx } from '@/ui';

// One conversation of the customer assistant as it happened: what the customer wrote, what the assistant answered and
// which tools it used, and where it led (the request it prepared, the ticket an employee took over).
export default async function AgentChatPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  const me = await requireStaff(locale);
  const t = agentStaffDict(locale);
  const x = /^[0-9a-f-]{36}$/i.test(id) ? await agentStaff.chat(id) : null;
  if (!x) notFound();
  const s = `/${locale}/staff`;
  return (
    <>
      <PageHead title={x.chat.title} back={{ href: `${s}/agent-chats`, label: t.title }}
        sub={<span className="flex flex-wrap items-center gap-2"><Badge tone={x.chat.status === 'human' ? 'warning' : 'primary'}>{t.st[x.chat.status] ?? x.chat.status}</Badge>{x.customer} · <bdi dir="ltr">{x.accountCode}</bdi> · {fmtDate(x.chat.createdAt, locale)}{me.role === 'admin' && <> · {t.cost}: ${x.cost.toFixed(3)}</>}</span>}
        action={<span className="flex flex-wrap gap-2">
          {x.chat.orderId && <ButtonLink href={`${s}/orders/${x.chat.orderId}`} size="sm" variant="outline">{t.order} {x.orderNo}</ButtonLink>}
          {x.chat.ticketId && <ButtonLink href={`${s}/tickets/${x.chat.ticketId}`} size="sm" variant="accent">{t.ticket} {x.ticketNo}</ButtonLink>}
        </span>} />
      <Card className="max-w-4xl">
        <ol className="space-y-4">
          {x.steps.map((m) => (
            <li key={m.id} className={cx('flex flex-col gap-1', (m.role === 'user' || m.role === 'blocked') && 'items-end')}>
              {m.text.trim() && (
                <div className={cx('max-w-[85%] rounded-md px-3 py-2 text-sm', m.role === 'user' ? 'bg-primary text-white' : m.role === 'blocked' ? 'bg-danger text-white' : m.role === 'note' ? 'border border-success/40 bg-success-tint text-ink' : 'bg-bg text-ink')}>
                  <p className={cx('mb-1 text-xs', m.role === 'user' || m.role === 'blocked' ? 'text-white/70' : 'text-muted')}>{m.role === 'user' ? t.you : m.role === 'blocked' ? `${t.you} · ${t.blocked}` : m.role === 'note' ? t.note : t.bot} · {fmtDate(m.at, locale, true)}</p>
                  {m.role === 'user' || m.role === 'blocked' ? <p dir="auto" className="whitespace-pre-wrap">{m.text}</p> : <Markdown content={m.text} dir={inferTextDirection(m.text)} />}
                </div>
              )}
              {!!m.tools.length && (
                <details className="max-w-[85%] text-xs text-muted">
                  <summary className="cursor-pointer">{t.tools} ({m.tools.length})</summary>
                  <ul dir="ltr" className="mt-1 space-y-0.5 break-all font-mono">{m.tools.map((x, i) => <li key={i}>{x}</li>)}</ul>
                </details>
              )}
            </li>
          ))}
        </ol>
      </Card>
    </>
  );
}
