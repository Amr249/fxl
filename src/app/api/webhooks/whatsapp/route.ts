import { getDb } from '@/db';
import { receive } from '@/modules/notify/whatsapp-webhook';
export { GET } from '@/modules/notify/whatsapp-webhook';

export function POST(request: Request) {
  return receive(request, () => getDb(false));
}
