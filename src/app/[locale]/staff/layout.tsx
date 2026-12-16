import type { Metadata } from 'next';

// The staff system's own name in the browser tab (the root layout names the customer portal).
const TITLE: Record<string, string> = { ar: 'بوابة موظفين فليكس', en: 'FXL Staff Portal', zh: 'FXL 员工门户' };

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = TITLE[locale] ?? TITLE.en;
  return { title: { absolute: t, template: `%s · ${t}` } };
}

export default function StaffLayout({ children }: { children: React.ReactNode }) {
  return children;
}
