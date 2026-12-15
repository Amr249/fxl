import { StaffPasswordForm, StaffUsernameForm } from '@/modules/staff/components';
import { dict } from '@/modules/staff/i18n';
import { requireStaff } from '@/modules/staff/session';
import { SettingsTabs } from '@/modules/staff/settings-tabs';
import { Card, PageHead } from '@/ui';

export default async function StaffSettingsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const me = await requireStaff(locale);
  const d = dict(locale);
  return (
    <>
      <PageHead title={d.nav.settings} />
      <SettingsTabs locale={locale} admin={me.role === 'admin'} active="account" />
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title={d.team.username}><StaffUsernameForm d={d} locale={locale} username={me.username ?? ''} /></Card>
        <Card title={d.team.password}><StaffPasswordForm d={d} locale={locale} id={me.id} /></Card>
      </div>
    </>
  );
}
