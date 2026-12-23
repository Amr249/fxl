import { Client } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { GET, receive } from './modules/notify/whatsapp-webhook';

// Only the signed callback needs database access. No outbox, cron or portal secrets.
const webhook = {
  async fetch(request: Request, env: { HYPERDRIVE: { connectionString: string } }) {
    if (new URL(request.url).pathname !== '/api/webhooks/whatsapp') return new Response(null, { status: 404 });
    if (request.method === 'GET') return GET(request);
    if (request.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'GET, POST' } });
    let client: Client | undefined;
    try {
      return await receive(request, async () => {
        client = new Client({ connectionString: env.HYPERDRIVE.connectionString, connectionTimeoutMillis: 5000 });
        await client.connect();
        return drizzle<Record<string, never>, Client>(client);
      });
    } finally {
      await client?.end().catch(() => {});
    }
  },
};
export default webhook;
