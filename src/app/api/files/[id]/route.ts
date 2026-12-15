import { NextResponse } from 'next/server';
import { currentCustomer } from '@/modules/auth/session';
import { staffFileGate } from '@/modules/files/access';
import { anyFile, customerFile, readFileBytes } from '@/modules/files/service';
import { consoleStaff } from '@/modules/staff/session';

// Download / preview a file. Customers only get their own visible files; staff get what the order page would list for them
// (no money files for operations, ACD files only for whoever handles that certificate): modules/files/access.ts.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse(null, { status: 404 });
  const customer = await currentCustomer();
  const staff = customer ? null : await consoleStaff(); // not the price updater
  const f = customer ? await customerFile(id, customer.id) : staff ? await anyFile(id) : null;
  if (!f) return new NextResponse(null, { status: 404 });
  if (staff && !(await staffFileGate(staff)(f))) return new NextResponse(null, { status: 404 });
  const bytes = await readFileBytes(f);
  if (!bytes) return new NextResponse(null, { status: 404 });
  const download = new URL(req.url).searchParams.has('download');
  const inline = !download && (f.mime === 'application/pdf' || f.mime.startsWith('image/'));
  return new NextResponse(bytes as BodyInit, {
    headers: {
      'content-type': f.mime,
      'content-length': String(bytes.byteLength),
      'content-disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(f.name)}`,
      'cache-control': 'private, max-age=300',
      'x-content-type-options': 'nosniff',
    },
  });
}
