import Link from '@/ui/link';
import { notFound } from 'next/navigation';
import { fmtDate } from '@/lib/format';
import { canOpenCustomer } from '@/modules/crm/access';
import { ksaNoon } from '@/modules/crm/dates';
import { dict as staffDict } from '@/modules/staff/i18n';
import { warehouseRepo } from '@/modules/warehouse/repo';
import { canSee, requireStaff } from '@/modules/staff/session';
import { Pager } from '@/modules/staff/ui';
import { canEditTask, canSeeTask, canWorkTask, isTasksAdmin } from '@/modules/tasks/access';
import { attachmentDeleteAction, checklistItemAction, commentDeleteAction, taskDeleteAction } from '@/modules/tasks/actions';
import { TASK_FILE_RULES } from '@/modules/tasks/attachments';
import { AttachmentUpload, ChecklistAdd, CommentForm } from '@/modules/tasks/components';
import { put, tasksDict, taskTitle, type TasksDict } from '@/modules/tasks/i18n';
import { tasksRepo } from '@/modules/tasks/repo';
import { LabelChips, pageOf, PriorityBadge, ProgressBar, qs, RowStatus, TaskDue, UUID } from '@/modules/tasks/ui';
import { Alert, Button, ButtonLink, Card, cx, Icon, IconButton, InfoGrid, PageHead } from '@/ui';
import { ActionForm } from '@/ui/toast';

/** One line of the history in the reader's language. */
function activityText(d: TasksDict, locale: string, kind: string, detail: unknown) {
  const v = (detail && typeof detail === 'object' ? detail : {}) as Record<string, unknown>;
  const s = (k: string) => (typeof v[k] === 'string' ? (v[k] as string) : '');
  const day = (k: string) => (/^\d{4}-\d{2}-\d{2}$/.test(s(k)) ? fmtDate(ksaNoon(s(k)), locale) : '—');
  const t = d.act[kind];
  if (!t) return kind;
  if (kind === 'status') return put(t, { from: d.statuses[s('from')] ?? s('from'), to: d.statuses[s('to')] ?? s('to') });
  if (kind === 'priority') return put(t, { from: d.priorities[s('from')] ?? s('from'), to: d.priorities[s('to')] ?? s('to') });
  if (kind === 'due' || kind === 'start') return put(t, { from: day('from'), to: day('to') });
  return put(t, { from: s('from'), to: s('to'), title: s('title'), name: s('name') });
}

// The task page: fields, checklist, comments, files and history. Only those who may see the task; anyone else gets "not found".
export default async function TaskPage({ params, searchParams }: { params: Promise<{ locale: string; id: string }>; searchParams: Promise<{ ap?: string }> }) {
  const { locale, id } = await params;
  const sp = await searchParams;
  const me = await requireStaff(locale);
  if (!UUID.test(id)) notFound();
  const t = await tasksRepo.get(id);
  if (!t) notFound();
  const member = !isTasksAdmin(me) && t.projectId ? await tasksRepo.isMember(t.projectId, me.id) : false;
  if (!canSeeTask(me, t, member)) notFound();
  const d = tasksDict(locale);
  const base = `/${locale}/staff`;
  const ap = pageOf(sp.ap);
  const [x, labels, copies] = await Promise.all([
    tasksRepo.detail(t.id, ap), t.labelIds ? tasksRepo.labels() : [],
    t.batchId && (isTasksAdmin(me) || t.createdBy === me.id) ? tasksRepo.batch(t.batchId) : [],
  ]);
  // the waybill task: its receipt, or the receiving form while the order's goods have none
  let receiptHref: string | null = null;
  if (t.kind === 'warehouse_waybill' && canSee(me.role, 'warehouse')) {
    const rid = await warehouseRepo.idByNo(t.title);
    receiptHref = rid ? `${base}/warehouse/${rid}` : t.status !== 'done' ? `${base}/warehouse/new?customer=${t.customerId}&order=${t.orderId}` : null;
  }
  const edit = canEditTask(me, t);
  const work = canWorkTask(me, t);
  const day = (v: string | null) => (v ? fmtDate(ksaNoon(v), locale) : '—');
  const doneItems = x.checklist.filter((i) => i.done).length;
  const hidden = (v: string) => <><input type="hidden" name="locale" value={locale} /><input type="hidden" name="id" value={v} /></>;
  const size = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4">
      <PageHead title={taskTitle(d, t)} back={t.projectId && t.project ? { href: `${base}/tasks/projects/${t.projectId}`, label: t.project } : { href: `${base}/tasks`, label: d.title }} action={edit && (
        <>
          <ButtonLink href={`${base}/tasks/${t.id}/edit`} variant="outline" icon={false}>{d.edit}</ButtonLink>
          <ActionForm action={taskDeleteAction}>{hidden(t.id)}<Button variant="danger" icon="close">{d.delete}</Button></ActionForm>
        </>
      )} />
      {t.kind !== 'manual' && <Alert tone="info">{d.systemTask}</Alert>}

      <Card label={d.details}>
        <InfoGrid cols={4} items={[
          { label: d.status, value: <RowStatus d={d} locale={locale} me={me} r={t} /> },
          { label: d.priority, value: <PriorityBadge d={d} priority={t.priority} /> },
          { label: d.assignee, value: t.assignee },
          { label: d.creator, value: t.creator ?? d.system },
          { label: d.start, value: day(t.startOn) },
          { label: d.due, value: <TaskDue d={d} locale={locale} task={t} /> },
          { label: d.repeat, value: d.repeats[t.repeat] ?? t.repeat },
          { label: d.project, value: t.projectId && t.project ? <Link href={`${base}/tasks/projects/${t.projectId}`} className="text-primary hover:text-accent-text">{t.project}</Link> : '—' },
          ...(t.customerId && t.customer ? [{ label: d.customer, value: canSee(me.role, 'customers') && canOpenCustomer(me, t.customerOwnerId) ? <Link href={`${base}/customers/${t.customerId}`} className="text-primary hover:text-accent-text">{t.customer}</Link> : t.customer }] : []),
          ...(t.orderId && t.orderNo ? [{ label: d.order, value: canSee(me.role, 'orders') ? <Link href={`${base}/orders/${t.orderId}`} className="text-primary hover:text-accent-text"><bdi dir="ltr">{t.orderNo}</bdi></Link> : <bdi dir="ltr">{t.orderNo}</bdi> }] : []),
          ...(receiptHref ? [{ label: d.openReceipt, value: <Link href={receiptHref} className="text-primary hover:text-accent-text"><bdi dir="ltr">{t.title}</bdi></Link> }] : []),
          ...(t.shipmentId && t.trackingNo ? [{ label: d.shipment, value: canSee(me.role, 'shipments') ? <Link href={`${base}/shipments/${t.shipmentId}`} className="text-primary hover:text-accent-text"><bdi dir="ltr">{t.trackingNo}</bdi></Link> : <bdi dir="ltr">{t.trackingNo}</bdi> }] : []),
          ...(t.labelIds ? [{ label: d.labels, value: <LabelChips ids={t.labelIds} labels={labels} /> }] : []),
        ]} />
        {t.note && <p className="mt-5 whitespace-pre-wrap text-[15px] leading-relaxed text-body">{t.note}</p>}
        {copies.length > 1 && t.batchId && (
          <p className="mt-5 text-sm">
            <Link href={`${base}/tasks/list${qs({ batch: t.batchId })}`} className="text-primary hover:text-accent-text">{put(d.batchOf, { done: copies.filter((c) => c.status === 'done').length, n: copies.length })}</Link>
          </p>
        )}
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card label={d.checklist} action={x.checklist.length > 0 && <span className="w-40"><ProgressBar done={doneItems} total={x.checklist.length} label={d.checklist} /></span>}>
          {x.checklist.length ? (
            <ul className="mb-4 flex flex-col">
              {x.checklist.map((i) => (
                <li key={i.id} className="flex items-center gap-2 border-b border-line py-1.5 last:border-0">
                  {work ? (
                    <ActionForm action={checklistItemAction} className="min-w-0 flex-1">
                      {hidden(i.id)}
                      <button aria-pressed={i.done} className="flex w-full items-center gap-3 rounded-xs px-1 py-1.5 text-start text-sm hover:bg-bg focus-visible:outline-2 focus-visible:outline-primary">
                        <span aria-hidden className={cx('grid size-5 shrink-0 place-items-center rounded-xs border', i.done ? 'border-primary bg-primary text-white' : 'border-line bg-white')}>{i.done && <Icon name="check" size={14} />}</span>
                        <span className={cx('min-w-0 break-words', i.done ? 'text-muted line-through' : 'text-ink')}>{i.title}</span>
                      </button>
                    </ActionForm>
                  ) : (
                    <span className="flex min-w-0 flex-1 items-center gap-3 px-1 py-1.5 text-sm">
                      <span aria-hidden className={cx('grid size-5 shrink-0 place-items-center rounded-xs border', i.done ? 'border-primary bg-primary text-white' : 'border-line bg-white')}>{i.done && <Icon name="check" size={14} />}</span>
                      <span className={cx('min-w-0 break-words', i.done ? 'text-muted line-through' : 'text-ink')}>{i.title}</span>
                    </span>
                  )}
                  {work && <ActionForm action={checklistItemAction}>{hidden(i.id)}<input type="hidden" name="op" value="remove" /><IconButton type="submit" name="close" label={`${d.removeItem}: ${i.title}`} tone="plain" className="size-8" /></ActionForm>}
                </li>
              ))}
            </ul>
          ) : <p className="mb-4 text-sm text-muted">{d.checklistEmpty}</p>}
          {work && <ChecklistAdd d={d} locale={locale} taskId={t.id} />}
        </Card>

        <Card label={d.attachments}>
          {x.attachments.length ? (
            <ul className="mb-4 flex flex-col gap-1.5">
              {x.attachments.map((f) => (
                <li key={f.id} className="flex items-center gap-3 rounded-xs bg-bg px-3 py-2">
                  <Icon name={f.mime.startsWith('image/') ? 'eye' : 'document'} size={18} className="text-primary" />
                  <a href={`/api/staff/tasks/attachment/${f.id}`} target="_blank" rel="noopener" className="min-w-0 flex-1 truncate text-sm text-ink hover:text-primary"><bdi>{f.name}</bdi></a>
                  <span className="text-xs text-muted" dir="ltr">{size(f.size)}</span>
                  <a href={`/api/staff/tasks/attachment/${f.id}?download=1`} aria-label={`${d.download}: ${f.name}`} title={d.download} className="grid size-8 place-items-center rounded-xs text-primary hover:bg-white"><Icon name="download" size={16} /></a>
                  {(isTasksAdmin(me) || f.uploadedBy === me.id) && <ActionForm action={attachmentDeleteAction}>{hidden(f.id)}<IconButton type="submit" name="close" label={`${d.attachRemove}: ${f.name}`} tone="plain" className="size-8" /></ActionForm>}
                </li>
              ))}
            </ul>
          ) : <p className="mb-4 text-sm text-muted">{d.attachEmpty}</p>}
          {work && <AttachmentUpload d={d} taskId={t.id} left={TASK_FILE_RULES.maxPerTask - x.attachments.length} />}
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card label={d.comments}>
          {x.comments.length ? (
            <ul className="mb-4 flex flex-col gap-3">
              {x.comments.map((c) => (
                <li key={c.id} className="flex flex-col gap-1 rounded-xs bg-bg px-4 py-3">
                  <span className="flex items-center justify-between gap-2 text-xs text-muted">
                    <span><span className="text-ink">{c.author}</span> · {fmtDate(c.createdAt, locale, true)}</span>
                    {(isTasksAdmin(me) || c.authorId === me.id) && <ActionForm action={commentDeleteAction}>{hidden(c.id)}<IconButton type="submit" name="close" label={d.deleteComment} tone="plain" className="size-7" /></ActionForm>}
                  </span>
                  <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-body">{c.body}</p>
                </li>
              ))}
            </ul>
          ) : <p className="mb-4 text-sm text-muted">{d.commentsEmpty}</p>}
          <CommentForm d={d} locale={locale} taskId={t.id} />
        </Card>

        <Card label={d.activity} pad={false}>
          {x.activity.length ? (
            <>
              <ul className="flex flex-col px-5 pb-2 sm:px-6">
                {x.activity.map((a) => (
                  <li key={a.id} className="flex flex-col gap-0.5 border-b border-line py-2.5 last:border-0">
                    <span className="text-sm text-ink"><span className="text-primary">{a.actor ?? d.system}</span> {activityText(d, locale, a.kind, a.detail)}</span>
                    <span className="text-xs text-muted">{fmtDate(a.createdAt, locale, true)}</span>
                  </li>
                ))}
              </ul>
              {x.activityTotal > 20 && <Pager d={staffDict(locale)} page={ap} total={x.activityTotal} size={20} href={(p) => `${base}/tasks/${t.id}${qs({ ap: p > 1 && p })}`} />}
            </>
          ) : <p className="px-5 pb-5 text-sm text-muted sm:px-6">{d.activityEmpty}</p>}
        </Card>
      </div>
    </div>
  );
}
