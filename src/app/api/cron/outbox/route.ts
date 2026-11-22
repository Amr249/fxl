import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { flushOutbox } from '@/modules/notify/sender';

// Sends pending WhatsApp / email / staff messages from the outbox.
// Production: a Cloudflare Cron Trigger (every minute) calls this with `Authorization: Bearer ${CRON_SECRET}`.
// Development: allowed without the secret when CRON_SECRET is not set.
export const dynamic = 'force-dynamic';

function authorised(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return process.env.NODE_ENV !== 'production';
  const got = req.headers.get('authorization') ?? '';
  const want = `Bearer ${secret}`;
  const a = Buffer.from(got), b = Buffer.from(want);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function run(req: Request) {
  if (!authorised(req)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const limit = Number(new URL(req.url).searchParams.get('limit')) || 50;
  const result = await flushOutbox(Math.min(limit, 200));
  return NextResponse.json({ ok: true, ...result });
}

export const GET = run;
export const POST = run;
