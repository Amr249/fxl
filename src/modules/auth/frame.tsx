import Image from 'next/image';
import type { ReactNode } from 'react';
import { getDict, type Locale } from '@/lib/i18n';
import { LangLink } from '@/ui/client';
import { dict } from './i18n';

/** Public website (the portal's sign-in pages link back to it, like the website's own login page). */
export const WEBSITE_URL = (process.env.WEBSITE_URL || 'https://flexlogistics.pro').replace(/\/+$/, '');

/**
 * Same layout as the website's login page (ciketo-clone/login.html + login.css):
 * container photo 55 % on the left, white panel 45 % on the right with the logo, an orange-square label
 * and a bold title; stacked on phones with the photo on top. Used by customer and staff sign-in.
 * From md up the page is exactly one screen tall: the photo never scrolls and the panel scrolls inside itself if it must.
 */
export function AuthFrame({ children, locale, tagline, locales }: { children: ReactNode; locale: string; panelLabel?: string; panel?: string; tagline?: string; locales?: readonly Locale[] }) {
  const t = getDict(locale);
  const a = dict(locale);
  return (
    <div className="grid min-h-svh bg-white [direction:ltr] md:h-svh md:overflow-hidden md:grid-cols-[minmax(0,55fr)_minmax(0,45fr)]">
      <div className="relative min-h-[clamp(180px,37vw,280px)] bg-primary-deep md:min-h-0" aria-hidden="true">
        <Image src="/brand/fxl-containers-cta.webp" alt="" fill priority sizes="(min-width: 810px) 55vw, 100vw" className="object-cover object-[60%_center]" />
      </div>
      <section dir={locale !== 'ar' ? 'ltr' : 'rtl'} className="grid min-w-0 grid-cols-[minmax(0,1fr)] items-start px-6 pt-8 pb-10 md:min-h-0 md:overflow-y-auto md:items-center md:px-[clamp(24px,4vw,80px)] md:py-8">
        <div className="mx-auto w-full max-w-[420px]">
          <div className="mb-6 flex items-center justify-between gap-4 md:mb-8">
            <a href={`${WEBSITE_URL}/index.html`} aria-label={a.home} className="inline-flex items-center gap-3">
              <Image src="/brand/fxl-logo-primary.svg" alt="" width={96} height={52} priority className="h-[52px] w-auto" />
              {tagline && <span className="rounded-xs bg-primary px-2 py-0.5 text-[11px] text-white">{tagline}</span>}
            </a>
            <LangLink locale={locale} locales={locales} className="text-[13px] text-primary underline-offset-4 hover:underline" />
          </div>
          {children}
        </div>
      </section>
    </div>
  );
}
