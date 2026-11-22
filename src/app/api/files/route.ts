import { and, eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { getDb, schema as s } from '@/db';
import { currentCustomer } from '@/modules/auth/session';
import { FILE_KINDS, saveUpload, type FileKind } from '@/modules/files/service';
import { currentStaff } from '@/modules/staff/session';

// Upload one file (multipart: file, kind, orderId?, customerId? for staff, internal=1 for staff-only files).
// The browser uploads first and the form then sends the returned id with the rest of the fields.
export async function POST(req: Request) {
  const fd = await req.formData().catch(() => null);
  const file = fd?.get('file');
  if (!fd || !(file instanceof File) || !file.size) return NextResponse.json({ error: 'file' }, { status: 400 });
  const kind = (FILE_KINDS as readonly string[]).includes(String(fd.get('kind'))) ? (String(fd.get('kind')) as FileKind) : 'other';
  const orderId = (fd.get('orderId') as string | null) || null;
  const db = await getDb();

  const customer = await currentCustomer();
  const staff = customer ? null : await currentStaff();
  if (!customer && !staff) return NextResponse.json({ error: 'auth' }, { status: 401 });

  let ownerId: string | null = customer?.id ?? ((fd.get('customerId') as string | null) || null);
  if (orderId) {
    const [o] = await db.select({ customerId: s.orders.customerId }).from(s.orders)
      .where(customer ? and(eq(s.orders.id, orderId), eq(s.orders.customerId, customer.id)) : eq(s.orders.id, orderId)).limit(1);
    if (!o) return NextResponse.json({ error: 'order' }, { status: 404 });
    ownerId = o.customerId;
  }

  try {
    const row = await saveUpload({
      file, customerId: ownerId, orderId, kind, uploadedBy: customer ? 'customer' : 'staff', uploaderId: (customer ?? staff)!.id,
      visibleToCustomer: customer ? true : fd.get('internal') !== '1',
    });
    return NextResponse.json({ id: row.id, name: row.name, size: row.size, mime: row.mime });
  } catch (e) {
    const code = e instanceof Error && (e.message === 'size' || e.message === 'type') ? e.message : 'save';
    return NextResponse.json({ error: code }, { status: code === 'save' ? 500 : 400 });
  }
}
