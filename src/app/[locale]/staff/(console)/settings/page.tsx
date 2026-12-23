import { fmtDate } from '@/lib/format';
import { getDict } from '@/lib/i18n';
import { ContactChannel } from '@/modules/customers/components';
import { deviceLabel, isPhone } from '@/modules/customers/device';
import { dict as customersDict } from '@/modules/customers/i18n';
import { staffConfirmContactCodeAction, staffRevokeSessionAction, staffSendContactCodeAction } from '@/modules/staff/actions';
import { StaffPasswordForm, StaffUsernameForm } from '@/modules/staff/components';
import { dict } from '@/modules/staff/i18n';
import { staffRepo } from '@/modules/staff/repo';
import { currentStaffSessionHash, requireStaff } from '@/modules/staff/session';
import { SettingsTabs } from '@/modules/staff/settings-tabs';
import { Badge, Button, Card, Icon, PageHead } from '@/ui';
import { ActionForm } from '@/ui/toast';

export default async function StaffSettingsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const me = await requireStaff(locale);
  const d = dict(locale);
  const t = getDict(locale);
  const cd = customersDict(locale);
  const a = cd.account;
  const [sessions, mine] = await Promise.all([staffRepo.activeSessions(me.id), currentStaffSessionHash()]);
  const others = sessions.filter((s) => s.tokenHash !== mine);
  return (
    <>
      <PageHead title={d.nav.settings} />
      <SettingsTabs locale={locale} admin={me.role === 'admin'} active="account" />
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title={d.team.username}><StaffUsernameForm d={d} locale={locale} username={me.username ?? ''} /></Card>
        <Card title={d.team.password}><StaffPasswordForm d={d} locale={locale} id={me.id} /></Card>
        <Card title={a.contacts}>
          <div className="flex flex-col gap-5">
            <ContactChannel t={t} d={cd} locale={locale} field="email" value={me.email ?? ''} verified badge={false}
              send={staffSendContactCodeAction} confirm={staffConfirmContactCodeAction} />
            <ContactChannel t={t} d={cd} locale={locale} field="phone" value={me.phone ?? ''} verified badge={false}
              send={staffSendContactCodeAction} confirm={staffConfirmContactCodeAction} />
          </div>
        </Card>
        <Card title={a.sessions}>
          <ul className="flex flex-col">
            {sessions.map((s) => {
              const here = s.tokenHash === mine;
              return (
                <li key={s.id} className="flex items-start gap-3 border-b border-line py-3 first:pt-0 last:border-0">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xs bg-bg text-primary"><Icon name={isPhone(s.userAgent) ? 'phone' : 'globe'} size={18} /></span>
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 text-sm text-ink">{s.tokenHash.startsWith('mcp:') ? s.userAgent : deviceLabel(s.userAgent) ?? a.unknownDevice}{here && <Badge tone="primary">{a.thisDevice}</Badge>}</p>
                    <p className="mt-1 text-xs text-muted">{a.lastSeen}: {fmtDate(s.lastSeenAt, locale, true)}{s.ip && <> · <bdi dir="ltr">{s.ip}</bdi></>}</p>
                  </div>
                  {!here && (
                    <ActionForm action={staffRevokeSessionAction}>
                      <input type="hidden" name="locale" value={locale} /><input type="hidden" name="id" value={s.id} />
                      <button aria-label={a.signOut} title={a.signOut} className="grid size-9 place-items-center rounded-xs text-body hover:bg-danger-tint hover:text-accent-text"><Icon name="close" size={16} /></button>
                    </ActionForm>
                  )}
                </li>
              );
            })}
          </ul>
          <div className="mt-5">
            {others.length ? (
              <ActionForm action={staffRevokeSessionAction}><input type="hidden" name="locale" value={locale} />
                <Button variant="danger" size="sm" icon="lock" full>{a.signOutOthers}</Button>
              </ActionForm>
            ) : <p className="text-sm text-muted">{a.noOthers}</p>}
          </div>
        </Card>
      </div>
    </>
  );
}
