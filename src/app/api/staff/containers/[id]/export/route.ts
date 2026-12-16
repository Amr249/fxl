import { NextResponse } from 'next/server';
import { containerCsv } from '@/modules/containers/data-file';
import { containersRepo } from '@/modules/containers/repo';
import { currentStaff } from '@/modules/staff/session';
import { asLocale } from '@/lib/i18n';

// The container's data file for Excel. Same readers as the container page: operations, management and the accountant.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await currentStaff();
  if (!me) return NextResponse.json({ error: 'auth' }, { status: 401 });
  if (!['admin', 'ops', 'finance'].includes(me.role)) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  const { id } = await params;
  const c = /^[0-9a-f-]{36}$/i.test(id) ? await containersRepo.get(id) : null;
  if (!c) return NextResponse.json({ error: 'notFound' }, { status: 404 });
  const locale = asLocale(new URL(req.url).searchParams.get('locale'));
  return new NextResponse(await containerCsv(c, await containersRepo.linked(id), locale), {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="container-${c.number.replace(/[^A-Za-z0-9-]/g, '')}.csv"`,
      'cache-control': 'private, no-store',
    },
  });
}
