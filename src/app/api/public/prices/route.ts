import { priceFeed } from '@/modules/pricing/public';

// Public and read-only: the website's price calculator reads the available sailings from here.
export async function GET() {
  const headers = { 'access-control-allow-origin': '*', 'cache-control': 'public, max-age=60' };
  try {
    return Response.json(await priceFeed(), { headers });
  } catch {
    return Response.json({ error: 'unavailable' }, { status: 503, headers: { 'access-control-allow-origin': '*', 'cache-control': 'no-store' } });
  }
}
