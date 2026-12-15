import { notFound } from 'next/navigation';
import { fmtDate } from '@/lib/format';
import { perfDict } from '@/modules/performance/i18n';
import { StaffDetailsForm, StaffPasswordForm, StaffRowActions, StaffSalesForm } from '@/modules/staff/components';
import { dict } from '@/modules/staff/i18n';
import { staffRepo } from '@/modules/staff/repo';
import { requireStaff } from '@/modules/staff/session';
import { Badge, Card, PageHead, Tag } from '@/ui';

export default async function StaffTeamMemberPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  const me = await requireStaff(locale, ['admin']);
  const d = dict(locale);
  const t = perfDict(locale).staff;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [u, seen] = await Promise.all([staffRepo.byId(id), staffRepo.lastSeen()]);
  if (!u) notFound();
  const self = u.id === me.id;
  const last = seen.get(u.id);

  return (
    <>
      <PageHead
        title={u.name}
        back={{ href: `/${locale}/staff/team`, label: d.team.title }}
        sub={
          <span className="flex flex-wrap items-center gap-2">
            <Tag>{d.roles[u.role] ?? u.role}</Tag>
            <Badge tone={u.status === 'active' ? 'primary' : 'accent'}>{u.status === 'active' ? d.team.active : d.team.disabled}</Badge>
            {self && <Badge tone="deep">{d.team.you}</Badge>}
            <span className="text-sm text-muted">{d.team.lastSeen}: {last ? fmtDate(last, locale, true) : d.team.never}</span>
          </span>
        }
      />
      <div className="grid gap-5 xl:grid-cols-3">
        <Card title={d.team.details} className="min-w-0 xl:col-span-2">
          <StaffDetailsForm key={`${u.name}-${u.email}-${u.phone}-${u.username}`} d={d} locale={locale} user={{ id: u.id, name: u.name, email: u.email, phone: u.phone, username: u.username }} />
        </Card>
        <div className="flex min-w-0 flex-col gap-5">
          <Card title={d.team.access}>
            {self ? <p className="text-sm text-muted">{d.team.selfNote}</p> : <StaffRowActions key={`${u.role}-${u.status}`} d={d} locale={locale} id={u.id} role={u.role} status={u.status} />}
          </Card>
          {u.role === 'support' && (
            <Card title={d.team.sales}>
              <StaffSalesForm key={`${u.teamLead}-${u.commissionRate}`} t={t} locale={locale} id={u.id} teamLead={u.teamLead} commissionRate={u.commissionRate} />
            </Card>
          )}
          <Card title={d.team.setPassword}>
            <StaffPasswordForm d={d} locale={locale} id={u.id} />
          </Card>
        </div>
      </div>
    </>
  );
}
