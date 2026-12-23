import { McpSettings } from '@/modules/mcp/settings';
import { dict } from '@/modules/staff/i18n';
import { staffRepo } from '@/modules/staff/repo';
import { requireStaff } from '@/modules/staff/session';
import { SettingsTabs } from '@/modules/staff/settings-tabs';
import { PageHead } from '@/ui';

export default async function StaffSettingsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const me = await requireStaff(locale);
  const d = dict(locale);
  const sessions = await staffRepo.activeSessions(me.id);
  return (
    <>
      <PageHead title={d.nav.settings} />
      <SettingsTabs locale={locale} admin={me.role === 'admin'} active="mcp" />
      <McpSettings locale={locale} connected={sessions.some(s => s.tokenHash.startsWith('mcp:'))} />
    </>
  );
}
