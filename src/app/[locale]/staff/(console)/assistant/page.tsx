import { redirect } from 'next/navigation';
import { AssistantPage } from '@/modules/assistant/widget';
import { toolsFor } from '@/modules/assistant/tools';
import { requireStaff } from '@/modules/staff/session';

// The AI assistant on its own page: saved chats beside the conversation. The conversation itself is kept by the
// AssistantWidget in the layout, so it goes on when the employee moves between the side panel and this page.
export default async function StaffAssistantPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const me = await requireStaff(locale);
  if (!toolsFor({ id: me.id, role: me.role, teamLead: me.teamLead, name: me.name }).length) redirect(`/${locale}/staff`);
  return <AssistantPage locale={locale} />;
}
