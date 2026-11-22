import Image from 'next/image';
import type { ReactNode } from 'react';
import { getDict } from '@/lib/i18n';
import { LangLink } from '@/ui/client';
import { dict } from './i18n';

/** Public website (the portal's sign-in pages link back to it, like the website's own login page). */
export const WEBSITE_URL = (process.env.WEBSITE_URL || 'https://fxl-logistics.pages.dev').replace(/\/+$/, '');

/**
 * Same layout as the website's login page (ciketo-clone/login.html + login.css):
 * container photo 65 % on the left, white panel 35 % on the right with the logo, an orange-square label
 * and a bold title; stacked on phones with the photo on top. Used by customer and staff sign-in.
 */
export function AuthFrame({ children, locale, tagline }: { children: ReactNode; locale: string; panelLabel?: string; panel?: string; tagline?: string }) {
  const t = getDict(locale);
  const a = dict(locale);
  return (
    <div className="grid min-h-svh bg-white [direction:ltr] md:grid-cols-[minmax(0,65fr)_minmax(0,35fr)]">
      <div className="relative min-h-[clamp(180px,37vw,280px)] bg-primary-deep md:min-h-0" aria-hidden="true">
        <Image src="/brand/fxl-containers-cta.webp" alt="" fill priority sizes="(min-width: 810px) 65vw, 100vw" className="object-cover object-[60%_center]" />
      </div>
      <section dir={locale === 'en' ? 'ltr' : 'rtl'} className="grid min-w-0 grid-cols-[minmax(0,1fr)] items-start px-6 pt-8 pb-10 md:items-center md:px-[clamp(24px,4vw,80px)] md:py-14">
        <div className="mx-auto w-full max-w-[420px]">
          <div className="mb-6 flex items-center justify-between gap-4 md:mb-10">
            <a href={`${WEBSITE_URL}/index.html`} aria-label={a.home} className="inline-flex items-center gap-3">
              <Image src="/brand/fxl-logo-primary.svg" alt="" width={96} height={52} priority className="h-[52px] w-auto" />
              {tagline && <span className="rounded-xs bg-primary px-2 py-0.5 text-[11px] text-white">{tagline}</span>}
            </a>
            <LangLink locale={locale} label={t.common.language} className="text-[13px] text-primary underline-offset-4 hover:underline" />
          </div>
          {children}
          <a href={`${WEBSITE_URL}/contact.html`} className="mt-4 inline-block text-[13px] text-primary underline underline-offset-4">{a.contact}</a>
        </div>
      </section>
    </div>
  );
}
