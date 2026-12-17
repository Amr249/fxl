import { revalidatePath } from 'next/cache';
import { NextResponse } from 'next/server';
import { asLocale } from '@/lib/i18n';
import { agentRepo, type AgentUi } from '@/modules/agent/repo';
import { currentCustomer } from '@/modules/auth/session';
import { dict as quotesDict } from '@/modules/quotes/i18n';
import { acceptQuote, rejectQuote, type RejectReason } from '@/modules/quotes/service';

const DONE = {
  ar: { accept: (no: string, link: string) => `✅ قبلتَ عرض السعر للطلب **${no}**. ستصلك الفاتورة في البوابة. [افتح الطلب](${link})`, reject: (no: string, link: string) => `تم رفض عرض السعر للطلب **${no}**، وأُبلغ فريق فليكس. [افتح الطلب](${link})` },
  en: { accept: (no: string, link: string) => `✅ You accepted the quote for **${no}**. The invoice will reach you in the portal. [Open the request](${link})`, reject: (no: string, link: string) => `The quote for **${no}** was rejected and the FXL team was told. [Open the request](${link})` },
  zh: { accept: (no: string, link: string) => `✅ 您已接受 **${no}** 的报价。发票将在门户中发送给您。[打开申请](${link})`, reject: (no: string, link: string) => `已拒绝 **${no}** 的报价，并已通知 FXL 团队。[打开申请](${link})` },
};

// The customer pressed the button on the quote card the agent showed: the quote is accepted or rejected through the same
// service as the buttons on the order page. The card says which quote and what answer; the press is the customer's own.
export async function POST(req: Request) {
  const me = await currentCustomer();
  if (!me) return NextResponse.json({ error: 'auth' }, { status: 401 });
  const b = (await req.json().catch(() => null)) as { chatId?: unknown; locale?: unknown } | null;
  const locale = asLocale(b?.locale);
  const t = quotesDict(locale);
  const chat = typeof b?.chatId === 'string' && /^[0-9a-f-]{36}$/i.test(b.chatId) ? await agentRepo.chat(me.id, b.chatId) : null;
  const card = (chat?.ui as AgentUi | null)?.quote;
  if (!chat || !card) return NextResponse.json({ error: t.errors.notFound }, { status: 400 });

  const r = card.decision === 'accept'
    ? await acceptQuote(me.id, card.quoteId)
    : await rejectQuote(me.id, card.quoteId, (card.reason ?? 'other') as RejectReason, card.details ?? null);
  if (!r.ok) return NextResponse.json({ error: (t.errors as Record<string, string>)[r.code] ?? t.errors.generic ?? r.code }, { status: 400 });

  const link = `/${locale}/orders/${card.orderId}`;
  const words = DONE[locale as keyof typeof DONE] ?? DONE.ar;
  await agentRepo.setUi(chat.id, {});
  await agentRepo.add(chat.id, 'note', [], words[card.decision](card.orderNo, link));
  // the model reads this on the next message (it is not shown to the customer)
  await agentRepo.add(chat.id, 'user', [{ type: 'text', text: `[portal] The customer pressed the button: the quote of ${card.orderNo} was ${card.decision === 'accept' ? 'accepted (an invoice follows)' : 'rejected'}.` }], '');
  revalidatePath(link);
  revalidatePath(`/${locale}/orders`);
  return NextResponse.json({ ok: true });
}
