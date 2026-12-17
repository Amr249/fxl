import { eq, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { NextResponse } from 'next/server';
import { getDb, schema as s } from '@/db';
import { asLocale, getDict } from '@/lib/i18n';
import { toInput, type Draft } from '@/modules/agent/draft';
import { agentRepo } from '@/modules/agent/repo';
import { createServiceRequest, isAgentService } from '@/modules/agent/services';
import { currentCustomer } from '@/modules/auth/session';
import { dict as ordersDict } from '@/modules/orders/i18n';
import { createShippingOrder } from '@/modules/orders/service';
import { dict as payDict } from '@/modules/services/supplier-payment/i18n';
import { dict as simpleDict } from '@/modules/services/simple/i18n';
import { dict as inspDict } from '@/modules/services/inspection/i18n';

const SENT = {
  ar: (no: string, link: string) => `✅ تم إرسال طلبك **${no}** إلى فليكس للتسعير. سيصلك عرض السعر في البوابة. [افتح الطلب](${link})`,
  en: (no: string, link: string) => `✅ Your request **${no}** was sent to FXL for pricing. The quote will reach you in the portal. [Open the request](${link})`,
  zh: (no: string, link: string) => `✅ 您的申请 **${no}** 已发送给 FXL 报价。报价将在门户中通知您。[打开申请](${link})`,
};

// The customer pressed Confirm on the summary card: the request the agent prepared is created and sent for pricing,
// through the same service as the shipping form. This is the only way the agent's work becomes a request.
export async function POST(req: Request) {
  const me = await currentCustomer();
  if (!me) return NextResponse.json({ error: 'auth' }, { status: 401 });
  const b = (await req.json().catch(() => null)) as { chatId?: unknown; prohibitedAck?: unknown; locale?: unknown } | null;
  const locale = asLocale(b?.locale);
  const t: Record<string, string> = { ...inspDict(locale).errors, ...simpleDict(locale).errors, ...payDict(locale).errors, ...(getDict(locale).shipping.errors as Record<string, string>), ...ordersDict(locale).errors };
  const chat = typeof b?.chatId === 'string' && /^[0-9a-f-]{36}$/i.test(b.chatId) ? await agentRepo.chat(me.id, b.chatId) : null;
  if (!chat) return NextResponse.json({ error: t.invalid ?? 'invalid' }, { status: 400 });
  if (chat.orderId) return NextResponse.json({ ok: true, orderId: chat.orderId });
  if (b?.prohibitedAck !== true) return NextResponse.json({ error: t.prohibited ?? 'prohibited' }, { status: 400 });

  const d = chat.draft as Draft;
  let r;
  if (isAgentService(d.service)) r = await createServiceRequest(me, d.service, d);
  else {
    const v = toInput(d, true);
    if (!v.ok) return NextResponse.json({ error: t[v.code] ?? t.invalid ?? v.code }, { status: 400 });
    r = await createShippingOrder(me, v.input, v.docs);
  }
  if (!r.ok) return NextResponse.json({ error: t[r.code] ?? t.invalid ?? r.code }, { status: 400 });

  const db = await getDb();
  // staff see on the request that the assistant prepared it, with a link to the conversation
  await db.update(s.orders).set({ details: sql`coalesce(${s.orders.details}, '{}'::jsonb) || ${JSON.stringify({ via: 'agent', agentChatId: chat.id })}::jsonb` }).where(eq(s.orders.id, r.value.id));
  await agentRepo.update(chat.id, { orderId: r.value.id, ui: {} });
  const link = `/${locale}/orders/${r.value.id}`;
  await agentRepo.add(chat.id, 'note', [], (SENT[locale as keyof typeof SENT] ?? SENT.ar)(r.value.orderNo, link));
  // the model reads this on the next message (it is not shown to the customer)
  await agentRepo.add(chat.id, 'user', [{ type: 'text', text: `[portal] The customer pressed Confirm. Request ${r.value.orderNo} was created and sent to FXL for pricing (link ${link}). The draft in this chat is closed.` }], '');
  revalidatePath(`/${locale}/orders`);
  revalidatePath(`/${locale}/dashboard`);
  return NextResponse.json({ ok: true, orderId: r.value.id, orderNo: r.value.orderNo });
}
