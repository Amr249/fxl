import { authorize, register, exchange, disconnect } from '@/modules/mcp/oauth';
import { issuer } from '@/modules/mcp/config';

async function route(req: Request) {
  const url = new URL(req.url);
  if (url.origin !== issuer) return new Response(null, { status: 404 });
  const op = url.pathname.split('/').pop();
  if (op === 'authorize') return authorize(req);
  if (req.method === 'POST') {
    if (op === 'register') return register(req);
    if (op === 'token') return exchange(req);
    if (op === 'disconnect') return disconnect(req);
  }
  return new Response(null, { status: 404 });
}
export { route as POST, route as GET };
