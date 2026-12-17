import Link from '@/ui/link';
import { getDict, pick } from '@/lib/i18n';
import { signOutAction } from '@/modules/auth/actions';
import { requireCustomer } from '@/modules/auth/session';
import { AgentWidget } from '@/modules/agent/widget';
import { dict as agentDict } from '@/modules/agent/i18n';
import { navCounts } from '@/modules/notify/counts';
import { Icon } from '@/ui';
import { HideOn } from '@/ui/hide-on';
import { LangSwitch, Sidebar, type NavGroup } from '@/ui/shell';
import { sidebarPrefs } from '@/ui/shell-prefs';

export default async function PortalLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const agentOn = !!process.env.ANTHROPIC_API_KEY; // the assistant shows only where its key is set
  const sb = await sidebarPrefs('portal');
  const t = getDict(locale);
  const c = await requireCustomer(locale);
  const counts = await navCounts(c.id);
  const n = t.nav;

  const groups: NavGroup[] = [
    {
      label: n.main,
      items: [
        { href: 'dashboard', label: n.dashboard, icon: 'warehouse' },
        ...(agentOn ? [{ href: 'assistant', label: agentDict(locale).nav, icon: 'assistant' as const }] : []),
        { href: 'orders', label: n.orders, icon: 'package', badge: counts.ordersNeedingAction },
        { href: 'shipments', label: n.shipments, icon: 'route' },
        { href: 'warehouse', label: n.warehouse, icon: 'warehouse' },
        { href: 'products', label: n.products, icon: 'container' },
        { href: 'invoices', label: n.invoices, icon: 'invoice', badge: counts.unpaidInvoices },
        { href: 'documents', label: n.documents, icon: 'document' },
      ],
    },
    {
      label: n.newRequest,
      items: [
        { href: 'orders/new/shipping', label: t.services.shipping[0], icon: 'ship' },
        { href: 'orders/new/customs', label: t.services.customs[0], icon: 'customs' },
        { href: 'orders/new/purchase', label: t.services.purchase[0], icon: 'card' },
        { href: 'orders/new/transport', label: t.services.transport[0], icon: 'truck' },
        { href: 'orders/new/sourcing', label: t.services.sourcing[0], icon: 'search' },
        { href: 'orders/new/inspection', label: t.services.inspection[0], icon: 'inspection' },
        { href: 'orders/new/supplier_payment', label: t.services.supplier_payment[0], icon: 'cash' },
        { href: 'orders/new/visit', label: t.services.visit[0], icon: 'calendar' },
        { href: 'orders/new/car', label: t.services.car[0], icon: 'car' },
        { href: 'orders/new/equipment', label: t.services.equipment[0], icon: 'factory' },
      ],
    },
    {
      label: n.tools,
      items: [
        { href: 'tools/calculator', label: n.calculator, icon: 'calculator' },
        { href: 'tools/track', label: n.track, icon: 'search' },
      ],
    },
    {
      label: n.more,
      items: [
        { href: 'notifications', label: n.notifications, icon: 'bell', badge: counts.unreadNotifications },
        { href: 'support', label: n.support, icon: 'chat', badge: counts.ticketsAnswered },
        { href: 'claims', label: n.claims, icon: 'warning' },
        { href: 'account', label: n.account, icon: 'user' },
      ],
    },
  ];

  const initials = c.fullName.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('');

  return (
    <div className="min-h-dvh">
      <Sidebar
        locale={locale}
        groups={groups}
        brand={t.meta.brand}
        labels={{ open: n.openMenu, close: n.closeMenu , collapse: n.collapseMenu, expand: n.expandMenu }}
        scope="portal"
        rail={sb.rail}
        closedGroups={sb.closedGroups}
        footer={
          <div className="flex items-center gap-2">
            <form action={signOutAction} className="min-w-0 flex-1">
              <input type="hidden" name="locale" value={locale} />
              <button className="inline-flex h-10 w-full items-center justify-center gap-2 whitespace-nowrap rounded-xs bg-bg px-3 text-sm text-ink hover:bg-danger-tint hover:text-accent-text">
                <Icon name="arrow-up-left" size={18} /><span className="group-data-[rail=true]/sb:sr-only">{t.common.signOut}</span>
              </button>
            </form>
          </div>
        }
      >
        <header className="sticky top-0 z-20 flex h-[72px] items-center justify-end gap-2 border-b border-line bg-white/90 px-4 backdrop-blur ps-16 sm:px-6 lg:ps-8 lg:pe-8">
          <LangSwitch locale={locale} className="shrink-0" />
          <Link href={`/${locale}/notifications`} aria-label={n.notifications} className="relative grid size-10 place-items-center rounded-xs border border-line text-ink hover:bg-tint hover:text-primary">
            <Icon name="bell" />
            {counts.unreadNotifications > 0 && <span className="absolute -top-1.5 -end-1.5 min-w-5 rounded-xs bg-accent px-1 text-center text-[11px] leading-5 text-white">{counts.unreadNotifications}</span>}
          </Link>
          <Link href={`/${locale}/account`} aria-label={n.account} className="group flex min-w-0 items-center gap-3 rounded-xs">
            <span className="grid size-10 shrink-0 place-items-center rounded-xs bg-primary text-sm text-white group-hover:bg-primary-deep">{initials}</span>
            <span className="hidden min-w-0 max-w-48 sm:block">
              <span className="block truncate text-sm text-ink group-hover:text-primary">{c.fullName}</span>
              <span className="block text-xs text-muted">{t.dash.accountCode}: <bdi dir="ltr" className="text-accent-text">{c.accountCode}</bdi></span>
            </span>
          </Link>
        </header>
        <main className="mx-auto w-full max-w-[1360px] px-4 py-6 sm:px-6 sm:py-8 lg:px-8">{children}</main>
      </Sidebar>

      <HideOn paths={['/assistant']}>
      <a href={`https://wa.me/8619124255331?text=${encodeURIComponent(pick(locale, `مرحباً فليكس، رقم حسابي: ${c.accountCode}\n`, `Hello FXL, my account number: ${c.accountCode}\n`, `您好 FXL，我的账户编号：${c.accountCode}\n`))}`} target="_blank" rel="noopener" aria-label={t.common.whatsappSupport}
        className="fixed bottom-5 end-5 z-20 grid size-14 place-items-center rounded-full bg-[#25D366] shadow-lg transition-transform hover:scale-105">
        <svg viewBox="0 0 24 24" className="size-7 fill-white" aria-hidden><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm5.3 14.1c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .2-3.4-.7-2.9-1.1-4.7-4.1-4.9-4.3-.1-.2-1.2-1.6-1.2-3s.7-2.2 1-2.5c.3-.3.6-.3.8-.3h.6c.2 0 .4 0 .7.5l.9 2.2c.1.2.1.4 0 .6l-.5.7c-.2.2-.3.4-.1.7.2.3.9 1.4 1.9 2.3 1.3 1.1 2.4 1.5 2.7 1.6.3.2.5.1.7-.1l.9-1.1c.2-.3.4-.2.7-.1l2.1 1c.3.2.5.2.6.4.1.1.1.7-.2 1.4Z" /></svg>
      </a>
      </HideOn>
      {agentOn && <AgentWidget locale={locale} />}
    </div>
  );
}
