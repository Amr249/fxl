import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { draftShippingInvoices } from '@/modules/billing/drafts';

// Drafts the shipping invoices of containers arriving within five days (modules/billing/drafts.ts).
// Production: the Worker's scheduled run calls this once a day at 03:00 UTC (06:00 in Saudi Arabia) with
// `Authorization: Bearer ${CRON_SECRET}` (src/worker.ts). Running it again is safe: existing drafts are skipped.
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
  const r = await draftShippingInvoices();
  return NextResponse.json({ ok: true, containers: r.containers, created: r.created });
}

export const GET = run;
export const POST = run;
