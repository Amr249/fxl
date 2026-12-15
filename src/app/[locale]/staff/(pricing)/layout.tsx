import Image from 'next/image';
import Link from '@/ui/link';
import { priceLangAction } from '@/modules/pricing/actions';
import { pricingDict } from '@/modules/pricing/i18n';
import { deskLang, deskName } from '@/modules/pricing/lang';
import { staffSignOutAction } from '@/modules/staff/actions';
import { PRICING_DESK, requireStaff } from '@/modules/staff/session';
import { cx, Icon } from '@/ui';

// The price updater's own dashboard: no console menu, nothing but the price board. Arabic or Chinese, chosen with a cookie
// and independent of the /ar or /en in the address. Management may open it too.
export default async function PricingDeskLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const me = await requireStaff(locale, ['pricing']);
  const lang = await deskLang();
  const t = pricingDict(lang);
  const zh = lang === 'zh';
  const langBtn = (v: 'ar' | 'zh', label: string) => (
    <button name="lang" value={v} lang={v === 'zh' ? 'zh-Hans' : 'ar'} aria-pressed={lang === v}
      className={cx('h-10 px-3 text-sm transition-colors', lang === v ? 'bg-primary text-white' : 'text-ink hover:bg-tint hover:text-primary')}>{label}</button>
  );
  return (
    <div dir={zh ? 'ltr' : 'rtl'} lang={zh ? 'zh-Hans' : 'ar'} className="min-h-dvh"
      style={zh ? { fontFamily: 'system-ui, "PingFang SC", "Microsoft YaHei", "Noto Sans SC", "Noto Sans CJK SC", sans-serif' } : undefined}>
      <header className="sticky top-0 z-20 flex min-h-[72px] flex-wrap items-center gap-x-4 gap-y-2 border-b border-line bg-white/90 px-4 py-2 backdrop-blur sm:px-6 lg:px-8">
        <Image src="/brand/fxl-logo-primary.svg" alt="FXL" width={74} height={40} priority className="h-10 w-auto shrink-0" />
        <h1 className="min-w-0 flex-1 truncate text-lg text-ink sm:text-xl">{t.deskTitle}</h1>
        <span className="hidden max-w-48 truncate text-sm text-body sm:block">{deskName(me, lang)}</span>
        <form action={priceLangAction} className="flex overflow-hidden rounded-xs border border-line">
          <input type="hidden" name="locale" value={locale} />
          {langBtn('ar', 'العربية')}
          {langBtn('zh', '中文')}
        </form>
        <Link href={`/${locale}/${PRICING_DESK}/account`} className="inline-flex h-10 items-center gap-2 rounded-xs border border-line px-3 text-sm text-ink hover:bg-tint hover:text-primary">
          <Icon name="user" size={18} />{t.account.open}
        </Link>
        <form action={staffSignOutAction}>
          <input type="hidden" name="locale" value={locale} />
          <button className="inline-flex h-10 items-center gap-2 rounded-xs border border-line px-3 text-sm text-ink hover:bg-danger-tint hover:text-accent-text">
            <Icon name="arrow-up-left" size={18} />{t.signOut}
          </button>
        </form>
      </header>
      <main className="mx-auto w-full max-w-[1500px] px-4 py-6 sm:px-6 sm:py-8 lg:px-8">{children}</main>
    </div>
  );
}
