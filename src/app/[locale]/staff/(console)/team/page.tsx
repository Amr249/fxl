import { fmtDate } from '@/lib/format';
import { AddStaffForm, StaffRowActions } from '@/modules/staff/components';
import { dict } from '@/modules/staff/i18n';
import { staffRepo } from '@/modules/staff/repo';
import { requireStaff } from '@/modules/staff/session';
import { Badge, Card, PageHead, Tag } from '@/ui';

export default async function StaffTeamPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const me = await requireStaff(locale, ['admin']);
  const d = dict(locale);
  const [list, seen] = await Promise.all([staffRepo.list(), staffRepo.lastSeen()]);

  return (
    <>
      <PageHead label={d.team.label} title={d.team.title} sub={d.team.sub} />
      <div className="grid gap-5 xl:grid-cols-3">
        <Card label={d.team.members} title={`${list.length}`} className="min-w-0 xl:col-span-2">
          <ul className="flex flex-col">
            {list.map((u) => {
              const self = u.id === me.id;
              const last = seen.get(u.id);
              return (
                <li key={u.id} className="flex flex-col gap-3 border-b border-line py-4 first:pt-0 last:border-0 last:pb-0 lg:flex-row lg:items-center lg:justify-between">
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="grid size-10 shrink-0 place-items-center rounded-xs bg-primary text-sm text-white">{u.name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('')}</span>
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2 text-[15px] text-ink">
                        {u.name}
                        <Tag>{d.roles[u.role] ?? u.role}</Tag>
                        <Badge tone={u.status === 'active' ? 'primary' : 'accent'}>{u.status === 'active' ? d.team.active : d.team.disabled}</Badge>
                        {self && <Badge tone="deep">{d.team.you}</Badge>}
                      </p>
                      <p className="mt-1 truncate text-xs text-muted">
                        <bdi dir="ltr">{u.email}</bdi>{u.phone && <> · <bdi dir="ltr">{u.phone}</bdi></>}
                      </p>
                      <p className="mt-0.5 text-xs text-muted">{d.team.lastSeen}: {last ? fmtDate(last, locale, true) : d.team.never}</p>
                    </div>
                  </div>
                  {!self && <StaffRowActions d={d} locale={locale} id={u.id} role={u.role} status={u.status} />}
                </li>
              );
            })}
          </ul>
        </Card>
        <Card label={d.team.label} title={d.team.add} className="min-w-0">
          <AddStaffForm d={d} locale={locale} />
        </Card>
      </div>
    </>
  );
}
