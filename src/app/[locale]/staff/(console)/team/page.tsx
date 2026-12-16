import Link from '@/ui/link';
import { redirect } from 'next/navigation';
import { fmtDate } from '@/lib/format';
import { matches, searchQ } from '@/lib/search';
import { perfDict } from '@/modules/performance/i18n';
import { dict } from '@/modules/staff/i18n';
import { staffRepo } from '@/modules/staff/repo';
import { requireStaff } from '@/modules/staff/session';
import { Pager } from '@/modules/staff/ui';
import { Badge, ButtonLink, Card, EmptyState, PageHead, SearchBox, Table } from '@/ui';
import { Bulk, InlineSelect, RowActions, RowCheck, SelectAll } from '@/ui/table-kit';
import { staffBulkAction } from '@/modules/staff/bulk-actions';
import { bulkText } from '@/modules/staff/bulk-i18n';

const SIZE = 20;

export default async function StaffTeamPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ q?: string; page?: string }> }) {
  const { locale } = await params;
  const me = await requireStaff(locale, ['admin']);
  const d = dict(locale);
  const t = perfDict(locale).staff;
  const base = `/${locale}/staff/team`;
  const sp = await searchParams;
  const page = Math.max(1, Math.trunc(Number(sp.page)) || 1);
  const q = searchQ(sp.q);
  // the role is stored as a key: the words are also compared with the role names of both languages
  const roles = q ? [...new Set([d, dict(locale !== 'ar' ? 'ar' : 'en')].flatMap((x) => Object.entries(x.roles).filter(([, label]) => matches(q, label)).map(([k]) => k)))] : [];
  const [{ rows, total }, seen] = await Promise.all([staffRepo.listPage(page, SIZE, q, roles), staffRepo.lastSeen()]);
  const href = (p: number) => { const u = new URLSearchParams(); if (q) u.set('q', q); if (p > 1) u.set('page', String(p)); const x = u.toString(); return x ? `${base}?${x}` : base; };
  // a page past the end (the list shrank, or a typed number) goes to the last page
  if (!rows.length && total > 0 && page > 1) redirect(href(Math.ceil(total / SIZE)));
  const b = bulkText(locale);
  const statusOptions = [{ value: 'active', label: d.team.active }, { value: 'disabled', label: d.team.disabled }];

  return (
    <>
      <PageHead title={d.team.title} action={<ButtonLink href={`${base}/new`} variant="accent" size="sm" icon="plus">{d.team.add}</ButtonLink>} />
      <Card className="min-w-0 !p-0">
        <SearchBox action={base} q={q} placeholder={d.team.find} clearLabel={d.search.clear} />
        {rows.length === 0 ? <div className="p-6"><EmptyState title={q ? d.search.none : d.team.empty} icon={q ? 'search' : 'user'} /></div> : (
          <Bulk ids={rows.filter((u) => u.id !== me.id).map((u) => u.id)} locale={locale} actions={[
            { key: 'enable', label: b.enable, icon: 'check', action: staffBulkAction, extra: { status: 'active' } },
            { key: 'disable', label: b.disable, icon: 'close', action: staffBulkAction, extra: { status: 'disabled' }, danger: true },
            { key: 'role', label: b.role, action: staffBulkAction, field: { name: 'role', placeholder: b.pickRole, options: Object.entries(d.roles).map(([value, label]) => ({ value, label })) } },
          ]}>
          <Table head={[<SelectAll key="all" />, d.team.employee, d.team.username, d.team.role, d.team.status, d.team.lastSeen, '']}>
            {rows.map((u) => {
              const last = seen.get(u.id);
              return (
                <tr key={u.id} className="relative cursor-pointer">
                  {/* you cannot disable yourself or change your own role */}
                  <td className="relative z-10 w-10">{u.id !== me.id && <RowCheck id={u.id} label={u.name} />}</td>
                  <td>
                    <Link href={`${base}/${u.id}`} className="flex min-w-48 items-center gap-3 text-ink hover:text-primary after:absolute after:inset-0">
                      <span className="grid size-9 shrink-0 place-items-center rounded-xs bg-primary text-xs text-white">{u.name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('')}</span>
                      <span className="flex flex-wrap items-center gap-2">
                        {u.name}
                        {u.id === me.id && <Badge tone="deep">{d.team.you}</Badge>}
                        {u.role === 'support' && u.teamLead && <Badge tone="success">{t.teamLead}</Badge>}
                      </span>
                    </Link>
                  </td>
                  <td className="whitespace-nowrap text-body"><bdi dir="ltr">{u.username ?? '—'}</bdi></td>
                  <td className="whitespace-nowrap text-body">{d.roles[u.role] ?? u.role}</td>
                  <td className="relative z-10">
                    {u.id === me.id
                      ? <Badge tone="primary">{d.team.active}</Badge>
                      : <InlineSelect action={staffBulkAction} id={u.id} name="status" value={u.status === 'active' ? 'active' : 'disabled'} locale={locale} label={d.team.status}
                          options={statusOptions} tones={{ active: 'good', disabled: 'warn' }} />}
                  </td>
                  <td className="whitespace-nowrap text-muted">{last ? fmtDate(last, locale, true) : d.team.never}</td>
                  <td className="relative z-10 w-16"><RowActions locale={locale} edit={`${base}/${u.id}`} /></td>
                </tr>
              );
            })}
          </Table>
          </Bulk>
        )}
        {total > SIZE && <Pager d={d} page={page} total={total} size={SIZE} href={href} />}
      </Card>
    </>
  );
}
