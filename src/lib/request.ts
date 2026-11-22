import 'server-only';
import { headers } from 'next/headers';

export async function clientInfo() {
  const h = await headers();
  const ip = h.get('cf-connecting-ip') ?? h.get('x-forwarded-for')?.split(',')[0]?.trim() ?? '127.0.0.1';
  return { ip, userAgent: h.get('user-agent')?.slice(0, 300) ?? null };
}
