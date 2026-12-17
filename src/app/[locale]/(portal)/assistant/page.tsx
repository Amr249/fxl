import { redirect } from 'next/navigation';
import { AgentPage } from '@/modules/agent/widget';
import { requireCustomer } from '@/modules/auth/session';

// The customer assistant on its own page: saved chats beside the conversation. The conversation itself is kept by the
// AgentWidget in the portal layout, so it goes on when the customer moves between the floating panel and this page.
export default async function AssistantPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  await requireCustomer(locale);
  if (!process.env.ANTHROPIC_API_KEY) redirect(`/${locale}/dashboard`);
  return <AgentPage locale={locale} />;
}
