import { storeFeed } from '@/modules/store/catalog';

// Public and read-only: the website's store pages read the visible categories and products from here.
export async function GET() {
  const headers = { 'access-control-allow-origin': '*', 'cache-control': 'public, max-age=300' };
  try {
    return Response.json(await storeFeed(), { headers });
  } catch {
    return Response.json({ error: 'unavailable' }, { status: 503, headers: { 'access-control-allow-origin': '*', 'cache-control': 'no-store' } });
  }
}
