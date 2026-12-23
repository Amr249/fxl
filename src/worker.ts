// The Worker's entry on Cloudflare. Web requests go straight to the app (vinext). The only addition is the
// scheduled run: a Cron Trigger (every minute, see cloudflare.config.ts) calls the app's own
// /api/cron/outbox route, which sends the pending notification emails and WhatsApp messages.
// The same trigger, at 03:00 UTC (06:00 in Saudi Arabia), also calls /api/cron/invoice-drafts, which drafts the
// shipping invoices of containers arriving within five days, and at 05:00 UTC (08:00 in Saudi Arabia) /api/cron/daily-summary,
// which queues the owner's daily summary for every admin.
import { discovery } from './modules/mcp/config';
import app from 'vinext/server/fetch-handler';

type Env = { CLIENT_HOST?: string; CRON_SECRET?: string };
type Ctx = { waitUntil(p: Promise<unknown>): void };
const handler = app as { fetch(req: Request, env: Env, ctx: Ctx): Promise<Response> };

/** Calls one of the app's cron routes with the cron secret. Throws when the route fails. */
async function cron(name: string, env: Env, ctx: Ctx) {
  const req = new Request(`https://${env.CLIENT_HOST ?? 'client.flexlogistics.pro'}/api/cron/${name}`, {
    headers: { authorization: `Bearer ${env.CRON_SECRET ?? ''}` },
  });
  const res = await handler.fetch(req, env, ctx);
  const body = await res.text();
  if (!res.ok) throw new Error(`${name} run failed: ${res.status} ${body.slice(0, 200)}`); // shows as a failed run in the dashboard
  console.log(`${name}: ${body.slice(0, 200)}`);
}

const worker = {
  fetch: (req: Request, env: Env, ctx: Ctx) => discovery(new URL(req.url).pathname) ?? handler.fetch(req, env, ctx),
  async scheduled(event: { scheduledTime?: number } | undefined, env: Env, ctx: Ctx) {
    const at = new Date(event?.scheduledTime ?? Date.now());
    const daily = at.getUTCHours() === 3 && at.getUTCMinutes() === 0;
    const summary = at.getUTCHours() === 5 && at.getUTCMinutes() === 0;
    // every run is attempted; a failure in one does not stop the others, and any failure fails the run
    const results = await Promise.allSettled([cron('outbox', env, ctx), ...(daily ? [cron('invoice-drafts', env, ctx)] : []), ...(summary ? [cron('daily-summary', env, ctx)] : [])]);
    const failed = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
    if (failed) throw failed.reason;
  },
};
export default worker;
