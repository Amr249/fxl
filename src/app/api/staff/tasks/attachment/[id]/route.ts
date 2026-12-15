import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { getDb, schema } from '@/db';
import { consoleStaff } from '@/modules/staff/session';
import { canSeeTask } from '@/modules/tasks/access';
import { readTaskFile } from '@/modules/tasks/attachments';
import { tasksRepo } from '@/modules/tasks/repo';

// Open or download a task's file. Signed-in console staff only, and only those who may see the task
// (assignee, creator, project member, the sales manager for the sales team, management). Anyone else gets "not found".
export const dynamic = 'force-dynamic';

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const none = () => new NextResponse(null, { status: 404 });
  if (!/^[0-9a-f-]{36}$/i.test(id)) return none();
  const me = await consoleStaff();
  if (!me) return none();
  const db = await getDb();
  const [f] = await db.select().from(schema.taskAttachments).where(eq(schema.taskAttachments.id, id)).limit(1);
  const t = f ? await tasksRepo.get(f.taskId) : null;
  if (!f || !t) return none();
  const member = me.role !== 'admin' ? await tasksRepo.isMember(t.projectId, me.id) : false;
  if (!canSeeTask(me, t, member)) return none();
  const bytes = await readTaskFile(f.key);
  if (!bytes) return none();
  const download = new URL(req.url).searchParams.has('download');
  const inline = !download && (f.mime === 'application/pdf' || f.mime.startsWith('image/'));
  return new NextResponse(bytes as BodyInit, {
    headers: {
      'content-type': f.mime,
      'content-length': String(bytes.byteLength),
      'content-disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(f.name)}`,
      'cache-control': 'private, no-store',
      'x-content-type-options': 'nosniff',
    },
  });
}
