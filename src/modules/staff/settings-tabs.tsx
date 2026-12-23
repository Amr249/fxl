import { articlesDict } from '@/modules/assistant/articles-i18n';
import { agentStaffDict } from '@/modules/agent/staff-i18n';
import { crmDict } from '@/modules/crm/i18n';
import { dict as shipmentsDict } from '@/modules/shipments/i18n';
import { TabLinks } from '@/ui';
import { dict } from './i18n';

/** Tabs of the settings area: my account for everyone; customer stages, shipment statuses and the audit log for management. */
export function SettingsTabs({ locale, admin, active }: { locale: string; admin: boolean; active: 'mcp' | 'account' | 'stages' | 'statuses' | 'articles' | 'agent' | 'audit' }) {
  const base = `/${locale}/staff`;
  return (
    <div className="mb-5">
      <TabLinks tabs={[
        { href: `${base}/settings`, label: locale !== 'ar' ? 'My account' : 'حسابي', active: active === 'account' },
        { href: base+'/settings/mcp', label: locale==='ar'?'ربط MCP':locale==='zh'?'连接 MCP':'Connect MCP', active: active==='mcp' },
        ...(admin ? [
        { href: `${base}/stages`, label: crmDict(locale).stagesNav, active: active === 'stages' },
        { href: `${base}/shipment-statuses`, label: shipmentsDict(locale).admin.title, active: active === 'statuses' },
        { href: `${base}/articles`, label: articlesDict(locale).tab, active: active === 'articles' },
        { href: `${base}/agent-chats`, label: agentStaffDict(locale).tab, active: active === 'agent' },
        { href: `${base}/audit`, label: dict(locale).nav.audit, active: active === 'audit' },
        ] : []),
      ]} />
    </div>
  );
}
