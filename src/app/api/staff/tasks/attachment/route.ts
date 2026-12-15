import { NextResponse } from 'next/server';
import { count, eq } from 'drizzle-orm';
import { getDb, schema } from '@/db';
import { audit } from '@/modules/notify';
import { consoleStaff } from '@/modules/staff/session';
import { canSeeTask, canWorkTask } from '@/modules/tasks/access';
import { saveTaskFile, TASK_FILE_RULES } from '@/modules/tasks/attachments';
import { tasksRepo } from '@/modules/tasks/repo';

// Upload one file to a task (multipart: file, taskId). Whoever works on the task: its assignee, its creator, management.
// The type is read from the file's bytes; at most 10 MB and 10 files per task. The file is private (see ./[id]/route.ts).
export async function POST(req: Request) {
  const me = await consoleStaff();
  if (!me) return NextResponse.json({ error: 'auth' }, { status: 401 });
  const fd = await req.formData().catch(() => null);
  const file = fd?.get('file');
  const taskId = String(fd?.get('taskId') ?? '');
  if (!(file instanceof File) || !file.size || !/^[0-9a-f-]{36}$/i.test(taskId)) return NextResponse.json({ error: 'invalid' }, { status: 400 });
  const t = await tasksRepo.get(taskId);
  const member = t && me.role !== 'admin' ? await tasksRepo.isMember(t.projectId, me.id) : false;
  if (!t || !canSeeTask(me, t, member)) return NextResponse.json({ error: 'notFound' }, { status: 404 });
  if (!canWorkTask(me, t)) return NextResponse.json({ error: 'denied' }, { status: 403 });
  const db = await getDb();
  const { taskAttachments: a, taskActivity } = schema;
  const [{ n }] = await db.select({ n: count() }).from(a).where(eq(a.taskId, t.id));
  if (n >= TASK_FILE_RULES.maxPerTask) return NextResponse.json({ error: 'tooMany' }, { status: 400 });
  try {
    const f = await saveTaskFile(t.id, file);
    const id = await db.transaction(async (tx) => {
      const [row] = await tx.insert(a).values({ taskId: t.id, ...f, uploadedBy: me.id }).returning({ id: a.id });
      await tx.insert(taskActivity).values({ taskId: t.id, actorId: me.id, kind: 'attachAdd', detail: { name: f.name } });
      await tasksRepo.touch(tx, t.id);
      await audit(tx, { actorType: 'staff', actorId: me.id, action: 'task.attachment', entity: 'staff_task', entityId: t.id, diff: { name: f.name, size: f.size, mime: f.mime } });
      return row.id;
    });
    return NextResponse.json({ id, name: f.name });
  } catch (e) {
    const code = e instanceof Error && (e.message === 'size' || e.message === 'type') ? e.message : 'generic';
    if (code === 'generic') console.error('[task attachment]', e);
    return NextResponse.json({ error: code }, { status: code === 'generic' ? 500 : 400 });
  }
}
