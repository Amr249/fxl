import { getDict } from '@/lib/i18n';
import { staffSignOutAction } from '@/modules/staff/actions';
import { staffCounts } from '@/modules/staff/counts';
import { dict } from '@/modules/staff/i18n';
import { requireStaff } from '@/modules/staff/session';
import { Icon } from '@/ui';
import { LangSwitch, Sidebar, type NavGroup } from '@/ui/shell';
import { sidebarPrefs } from '@/ui/shell-prefs';

export default async function StaffConsoleLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const sb = await sidebarPrefs('staff');
  const t = getDict(locale);
  const d = dict(locale);
  const me = await requireStaff(locale);
  const counts = await staffCounts();
  const n = d.nav;
  const admin = me.role === 'admin';

  const groups: NavGroup[] = [
    {
      label: n.work,
      items: [
        { href: 'staff', label: n.dashboard, icon: 'warehouse', exact: true },
        { href: 'staff/orders', label: n.orders, icon: 'package', badge: counts.awaitingPricing },
        { href: 'staff/shipments', label: n.shipments, icon: 'route' },
        { href: 'staff/warehouse', label: n.warehouse, icon: 'warehouse' },
        { href: 'staff/invoices', label: n.invoices, icon: 'invoice' },
        { href: 'staff/payments', label: n.payments, icon: 'cash', badge: counts.pendingTransfers },
        { href: 'staff/tickets', label: n.tickets, icon: 'chat', badge: counts.openTickets },
        { href: 'staff/claims', label: n.claims, icon: 'warning' },
        { href: 'staff/customers', label: n.customers, icon: 'user' },
      ],
    },
    ...(admin ? [{
      label: n.admin,
      items: [
        { href: 'staff/team', label: n.team, icon: 'lock' as const },
        { href: 'staff/audit', label: n.audit, icon: 'document' as const },
      ],
    }] : []),
  ];

  const initials = me.name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('');
  const role = d.roles[me.role] ?? me.role;
  const signOut = (
    <form action={staffSignOutAction} className="min-w-0 flex-1">
      <input type="hidden" name="locale" value={locale} />
      <button className="inline-flex h-10 w-full items-center justify-center gap-2 whitespace-nowrap rounded-xs bg-bg px-3 text-sm text-ink hover:bg-danger-tint hover:text-accent-text">
        <Icon name="arrow-up-left" size={18} /><span className="group-data-[rail=true]/sb:sr-only">{t.common.signOut}</span>
      </button>
    </form>
  );

  return (
    <div className="min-h-dvh">
      <Sidebar
        locale={locale}
        groups={groups}
        brand={t.meta.brand}
        home="staff"
        tagline={d.tagline}
        labels={{ open: t.nav.openMenu, close: t.nav.closeMenu , collapse: t.nav.collapseMenu, expand: t.nav.expandMenu }}
        scope="staff"
        rail={sb.rail}
        closedGroups={sb.closedGroups}
        footer={<div className="flex items-center gap-2">{signOut}</div>}
      >
        <header className="sticky top-0 z-20 flex h-[72px] items-center justify-end gap-2 border-b border-line bg-white/90 px-4 backdrop-blur ps-16 sm:px-6 lg:ps-8 lg:pe-8">
          <LangSwitch locale={locale} label={t.common.language} className="shrink-0" />
          <form action={staffSignOutAction}>
            <input type="hidden" name="locale" value={locale} />
            <button aria-label={t.common.signOut} title={t.common.signOut} className="grid size-10 place-items-center rounded-xs border border-line text-ink hover:bg-danger-tint hover:text-accent-text">
              <Icon name="arrow-up-left" />
            </button>
          </form>
          <span className="flex min-w-0 items-center gap-3">
            <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-xs bg-primary text-sm text-white">{initials}</span>
            <span className="hidden min-w-0 max-w-48 sm:block">
              <span className="block truncate text-sm text-ink">{me.name}</span>
              <span className="block text-xs text-accent-text">{role}</span>
            </span>
          </span>
        </header>
        <main className="mx-auto w-full max-w-[1360px] px-4 py-6 sm:px-6 sm:py-8 lg:px-8">{children}</main>
      </Sidebar>
    </div>
  );
}
