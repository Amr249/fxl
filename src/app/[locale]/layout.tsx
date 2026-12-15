import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { dirOf, getDict, isLocale, LOCALES } from '@/lib/i18n';
import { Toaster } from '@/ui/toast';
import '../globals.css';

export function generateStaticParams() {
  return LOCALES.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = getDict(locale);
  return { title: { default: t.meta.title, template: `%s · ${t.meta.title}` }, robots: { index: false, follow: false } };
}

export default async function RootLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return (
    <html lang={locale} dir={dirOf(locale)}>
      <body className="min-h-dvh antialiased">{children}<Toaster /></body>
    </html>
  );
}
