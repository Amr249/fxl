import { NextResponse } from 'next/server';
import { getDb } from '@/db';
import { audit } from '@/modules/notify';
import { saveStoreImage } from '@/modules/store/images';
import { currentStaff } from '@/modules/staff/session';

// Upload one store picture (multipart: file). Management only. Answers { url }, which the product form keeps
// and sends with the rest of the product; the picture is public from the moment it is stored.
export async function POST(req: Request) {
  const me = await currentStaff();
  if (!me) return NextResponse.json({ error: 'auth' }, { status: 401 });
  if (me.role !== 'admin') return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  const fd = await req.formData().catch(() => null);
  const file = fd?.get('file');
  if (!(file instanceof File) || !file.size) return NextResponse.json({ error: 'file' }, { status: 400 });
  try {
    const url = await saveStoreImage(file);
    await audit(await getDb(), { actorType: 'staff', actorId: me.id, action: 'store_image.upload', entity: 'store_image', entityId: url.slice(url.lastIndexOf('/') + 1), diff: { name: file.name.slice(0, 200), size: file.size } });
    return NextResponse.json({ url });
  } catch (e) {
    const code = e instanceof Error && (e.message === 'size' || e.message === 'type') ? e.message : 'save';
    if (code === 'save') console.error('[store image]', e);
    return NextResponse.json({ error: code }, { status: code === 'save' ? 500 : 400 });
  }
}
