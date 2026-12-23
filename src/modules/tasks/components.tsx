'use client';

import Link from '@/ui/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import { Alert, Checkbox, cx, Field, Icon, Input, inputCls, Select, Textarea } from '@/ui';
import { SubmitButton, useFormAction } from '@/ui/client';
import { toast } from '@/ui/toast';
import { checklistAddAction, commentAddAction, labelSaveAction, projectQuickAction, projectSaveAction, taskSaveAction, taskStatusAction, type TaskState } from './actions';
import { PROJECT_STATUSES, put, TASK_PRIORITIES, TASK_REPEATS, TASK_STATUSES, type TasksDict } from './i18n';

type Opt = { id: string; name: string };
type LabelOpt = Opt & { color: string };

/** Asks the server to move a task; resolves to an error text, or null when it worked. */
async function moveTask(locale: string, id: string, to: string): Promise<{ error?: string; ok?: string }> {
  const fd = new FormData();
  fd.set('locale', locale); fd.set('id', id); fd.set('to', to);
  try {
    const r = await taskStatusAction(fd);
    return r && r.error ? { error: r.error } : { ok: (r && r.ok) || undefined };
  } catch {
    return { error: locale !== 'ar' ? 'Could not save, please try again.' : 'تعذّر الحفظ، حاول مرة أخرى.' };
  }
}

/** The status of one task as a menu: works by touch and keyboard. Shows the new status at once and goes back if the server refuses. */
export function StatusMenu({ id, status, locale, options, label, compact }: { id: string; status: string; locale: string; options: { value: string; label: string }[]; label: string; compact?: boolean }) {
  const [v, setV] = useState(status);
  const [seen, setSeen] = useState(status);
  const [busy, start] = useTransition();
  if (seen !== status) { setSeen(status); setV(status); } // the server sent a newer status
  return (
    <select aria-label={label} value={v} disabled={busy} dir="auto"
      onChange={(e) => {
        const to = e.target.value, prev = v;
        setV(to);
        start(async () => {
          const r = await moveTask(locale, id, to);
          if (r.error) { setV(prev); toast('error', r.error); } else toast('success', r.ok);
        });
      }}
      className={cx(inputCls, 'appearance-auto', compact ? 'h-9 px-2 text-xs' : 'h-10 px-3 text-sm')}>
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

export type BoardCard = {
  id: string; title: string; status: string; due: string; late: boolean; today: boolean; assignee: string; priority: string; priorityLabel: string;
  labels: { name: string; color: string }[]; check: string | null; project: string | null; canMove: boolean; lockDone: boolean;
};

/**
 * The board: one column per status. A card is dragged to another column (HTML5 drag and drop) or moved with the menu
 * on the card (touch, keyboard). The card moves at once; if the server refuses, it goes back and the reason is shown.
 */
export function TaskBoard({ d, locale, cards, totals }: { d: TasksDict; locale: string; cards: BoardCard[]; totals: Record<string, number> }) {
  const [items, setItems] = useState(cards);
  const [over, setOver] = useState<string | null>(null);
  const [, start] = useTransition();
  const [seen, setSeen] = useState(cards);
  const drag = useRef<string | null>(null);
  if (seen !== cards) { setSeen(cards); setItems(cards); } // the server sent the board again

  const move = (id: string, to: string) => {
    const card = items.find((c) => c.id === id);
    if (!card || card.status === to || !card.canMove || (card.lockDone && card.status === 'done')) return;
    const before = items;
    setItems((list) => list.map((c) => (c.id === id ? { ...c, status: to } : c)));
    start(async () => {
      const r = await moveTask(locale, id, to);
      if (r.error) { setItems(before); toast('error', r.error); } else toast('success', r.ok);
    });
  };
  const tone: Record<string, string> = { low: 'bg-bg text-muted', normal: 'bg-bg text-muted', high: 'bg-warning-tint text-warning', urgent: 'bg-danger-tint text-accent-text' };

  return (
    <div>
      <p className="mb-3 text-xs text-muted">{d.board.dropHint}</p>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {TASK_STATUSES.map((s) => {
          const col = items.filter((c) => c.status === s);
          const moved = col.length - cards.filter((c) => c.status === s).length; // cards moved here or away since the page loaded
          const n = Math.max(col.length, (totals[s] ?? 0) + moved);
          return (
            <section key={s} aria-label={d.statuses[s]} data-status={s}
              onDragOver={(e) => { if (drag.current) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (over !== s) setOver(s); } }}
              onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null); }}
              onDrop={(e) => { e.preventDefault(); const id = drag.current ?? e.dataTransfer.getData('text/plain'); drag.current = null; setOver(null); if (id) move(id, s); }}
              className={cx('flex min-h-40 min-w-0 flex-col gap-2 rounded-xs border p-2 transition-colors', over === s ? 'border-primary bg-tint' : 'border-transparent bg-white')}>
              <h2 className="flex items-center justify-between gap-2 px-2 py-1.5 text-sm text-ink">
                <span className="flex items-center gap-2"><span aria-hidden className={cx('size-2 rounded-full', s === 'done' ? 'bg-success' : s === 'waiting' ? 'bg-warning' : s === 'in_progress' ? 'bg-primary' : 'bg-muted')} />{d.statuses[s]}</span>
                <span className="rounded-xs bg-bg px-1.5 text-xs text-muted" aria-label={put(d.board.count, { n })}>{n}</span>
              </h2>
              <ul className="flex flex-col gap-2">
                {col.map((c) => {
                  const movable = c.canMove && !(c.lockDone && c.status === 'done');
                  return (
                    <li key={c.id} draggable={movable} data-task={c.id}
                      onDragStart={(e) => { drag.current = c.id; e.dataTransfer.setData('text/plain', c.id); e.dataTransfer.effectAllowed = 'move'; }}
                      onDragEnd={() => { drag.current = null; setOver(null); }}
                      className={cx('flex flex-col gap-2 rounded-xs bg-bg p-3', movable && 'cursor-grab active:cursor-grabbing')}>
                      <Link href={`/${locale}/staff/tasks/${c.id}`} draggable={false} className="text-sm leading-snug text-ink hover:text-primary focus-visible:outline-2 focus-visible:outline-primary">{c.title}</Link>
                      <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
                        <span className={cx('whitespace-nowrap rounded-xs px-1.5 py-0.5', c.late ? 'bg-danger-tint text-accent-text' : c.today ? 'bg-warning-tint text-warning' : 'bg-white text-body')}>{c.due}{c.late && ` · ${d.overdue}`}</span>
                        {c.priority !== 'normal' && <span className={cx('rounded-xs px-1.5 py-0.5', tone[c.priority])}>{c.priorityLabel}</span>}
                        {c.check && <span dir="ltr">☑ {c.check}</span>}
                      </span>
                      {(c.labels.length > 0 || c.project) && (
                        <span className="flex flex-wrap gap-1 text-xs text-ink">
                          {c.project && <span className="rounded-xs bg-white px-1.5 py-0.5 text-muted">{c.project}</span>}
                          {c.labels.map((l) => <span key={l.name} className="inline-flex items-center gap-1 rounded-xs bg-white px-1.5 py-0.5"><span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: l.color }} />{l.name}</span>)}
                        </span>
                      )}
                      <span className="flex items-center justify-between gap-2">
                        <span className="min-w-0 truncate text-xs text-muted">{c.assignee}</span>
                        {movable && (
                          <select aria-label={put(d.board.statusOf, { title: c.title })} value={c.status} onChange={(e) => move(c.id, e.target.value)}
                            className="h-8 max-w-[55%] rounded-xs border border-line bg-white px-1.5 text-xs text-ink focus:border-primary focus:outline-none">
                            {TASK_STATUSES.map((x) => <option key={x} value={x}>{d.statuses[x]}</option>)}
                          </select>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
              {(totals[s] ?? 0) > cards.filter((c) => c.status === s).length && (
                <Link href={`/${locale}/staff/tasks/list?status=${s}&who=all`} className="px-2 py-1 text-xs text-primary hover:text-accent-text">{put(d.board.more, { n: (totals[s] ?? 0) - cards.filter((c) => c.status === s).length })}</Link>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}

/**
 * New task or an existing manual task. `assignable` is who this employee may give a task to (one entry = themself only).
 * `minDay` is today in Saudi Arabia: a new task is not dated in the past.
 */
/** The project menu of the task form, with "New project": a name is enough, and the new project is chosen at once. */
function ProjectPicker({ d, locale, projects, value }: { d: TasksDict; locale: string; projects: Opt[]; value: string }) {
  const [list, setList] = useState(projects);
  const [v, setV] = useState(value);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [busy, start] = useTransition();
  const create = () => {
    if (busy) return;
    start(async () => {
      const fd = new FormData();
      fd.set('locale', locale); fd.set('name', name);
      const r = await projectQuickAction(fd).catch((): { id?: string; name?: string; error?: string } => ({ error: d.errors.generic }));
      if (!r.id || !r.name) { toast('error', r.error ?? d.errors.generic); return; }
      const made = { id: r.id, name: r.name };
      setList((l) => [made, ...l]); setV(made.id); setOpen(false); setName('');
      toast('success', d.proj.created);
    });
  };
  return (
    <div className="flex flex-col gap-2">
      <Field label={d.project} optional={d.optional}>
        <Select name="projectId" value={v} onChange={(e) => setV(e.target.value)}>
          <option value="">{d.none}</option>
          {list.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </Select>
      </Field>
      {open ? (
        <div className="flex items-stretch gap-2">
          {/* no name attribute: this box is not part of the task. Enter adds the project, not the task. */}
          <Input value={name} onChange={(e) => setName(e.target.value)} aria-label={d.proj.name} placeholder={d.proj.name} maxLength={120} autoFocus className="h-10"
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); create(); } else if (e.key === 'Escape') setOpen(false); }} />
          <button type="button" onClick={create} disabled={busy || !name.trim()} className="h-10 shrink-0 rounded-xs bg-primary px-4 text-sm text-white disabled:opacity-50">{d.add}</button>
        </div>
      ) : (
        <button type="button" onClick={() => setOpen(true)} className="inline-flex min-h-8 items-center gap-1.5 self-start text-sm text-primary hover:underline"><Icon name="plus" size={14} />{d.proj.new}</button>
      )}
    </div>
  );
}

export function TaskForm({ d, locale, me, minDay, task, customer, assignable, canAll, projects, labels, projectId }: {
  d: TasksDict; locale: string; me: string; minDay: string; assignable: Opt[]; canAll: boolean; projects: Opt[]; labels: LabelOpt[]; projectId?: string;
  task?: { id: string; title: string; note: string | null; assigneeId: string; dueOn: string; startOn: string | null; priority: string; repeat: string; projectId: string | null; orderNo: string | null; trackingNo: string | null; labelIds: string[] };
  customer?: { id: string; name: string } | null;
}) {
  const [state, action, pending] = useFormAction<TaskState>(taskSaveAction, null);
  const [all, setAll] = useState(false);
  return (
    <form onSubmit={action} className="grid gap-4 sm:grid-cols-2" noValidate>
      <input type="hidden" name="locale" value={locale} />
      {task && <input type="hidden" name="id" value={task.id} />}
      {!task && customer && <input type="hidden" name="customerId" value={customer.id} />}
      {customer && <p className="text-sm text-muted sm:col-span-2">{d.customer}: <span className="text-ink">{customer.name}</span></p>}
      <Field label={d.task} className="sm:col-span-2"><Input name="title" defaultValue={task?.title} maxLength={160} required autoFocus={!task} /></Field>
      <Field label={d.note} optional={d.optional} className="sm:col-span-2"><Textarea name="note" defaultValue={task?.note ?? ''} maxLength={4000} /></Field>
      <Field label={d.start} optional={d.optional}><Input name="startOn" type="date" defaultValue={task?.startOn ?? ''} /></Field>
      <Field label={d.due}><Input name="dueOn" type="date" defaultValue={task?.dueOn ?? minDay} min={task ? undefined : minDay} required /></Field>
      <Field label={d.priority}>
        <Select name="priority" defaultValue={task?.priority ?? 'normal'}>{TASK_PRIORITIES.map((p) => <option key={p} value={p}>{d.priorities[p]}</option>)}</Select>
      </Field>
      <Field label={d.repeat} hint={d.repeatHint}>
        <Select name="repeat" defaultValue={task?.repeat ?? 'none'}>{TASK_REPEATS.map((p) => <option key={p} value={p}>{d.repeats[p]}</option>)}</Select>
      </Field>
      {task ? (
        <Field label={d.assignee}>
          <Select name="assigneeId" required defaultValue={assignable.some((s) => s.id === task.assigneeId) ? task.assigneeId : ""}>{!assignable.some((s) => s.id === task.assigneeId) && <option value="" disabled>—</option>}{assignable.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
        </Field>
      ) : assignable.length > 1 || (assignable.length === 1 && assignable[0].id !== me) ? (
        <fieldset className="flex flex-col gap-2 sm:col-span-2">
          <legend className="mb-2 text-sm text-ink">{d.assignTo}</legend>
          {canAll && <Checkbox name="allStaff" label={d.assignAll} checked={all} onChange={(e) => setAll(e.target.checked)} />}
          <div className={cx('grid max-h-56 gap-x-4 gap-y-2 overflow-y-auto rounded-xs bg-bg p-3 sm:grid-cols-2 lg:grid-cols-3', all && 'opacity-50')}>
            {assignable.map((s) => <Checkbox key={s.id} name="assignees" value={s.id} label={s.id === me ? `${s.name} (${d.me})` : s.name} defaultChecked={s.id === me} disabled={all} />)}
          </div>
          <span className="text-xs leading-relaxed text-muted">{d.assignHint}</span>
        </fieldset>
      ) : null}
      <ProjectPicker d={d} locale={locale} projects={projects} value={task?.projectId ?? projectId ?? ''} />
      <span className="hidden sm:block" />
      <Field label={d.orderNo} optional={d.optional} hint={d.linkHint}><Input name="orderNo" dir="ltr" className="text-start" defaultValue={task?.orderNo ?? ''} maxLength={60} autoComplete="off" /></Field>
      <Field label={d.trackingNo} optional={d.optional}><Input name="trackingNo" dir="ltr" className="text-start" defaultValue={task?.trackingNo ?? ''} maxLength={80} autoComplete="off" /></Field>
      {labels.length > 0 && (
        <fieldset className="flex flex-col gap-2 sm:col-span-2">
          <legend className="mb-2 text-sm text-ink">{d.labels} <span className="text-muted">({d.optional})</span></legend>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            {labels.map((l) => <Checkbox key={l.id} name="labels" value={l.id} defaultChecked={task?.labelIds.includes(l.id)} label={<span className="inline-flex items-center gap-1.5"><span aria-hidden className="size-2.5 rounded-full" style={{ backgroundColor: l.color }} />{l.name}</span>} />)}
          </div>
        </fieldset>
      )}
      <div className="sm:col-span-2"><SubmitButton pending={pending} variant="accent" icon="check">{task ? d.save : d.create}</SubmitButton></div>
      {state?.error && <div className="sm:col-span-2"><Alert>{state.error}</Alert></div>}
    </form>
  );
}

/** One-line form under the checklist. The box is emptied after the item is saved. */
export function ChecklistAdd({ d, locale, taskId }: { d: TasksDict; locale: string; taskId: string }) {
  const [state, action, pending] = useFormAction<TaskState>(checklistAddAction, null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { if (state?.ok && input.current) input.current.value = ''; }, [state]);
  return (
    <form onSubmit={action} className="flex items-stretch gap-2">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="taskId" value={taskId} />
      <Input ref={input} name="title" aria-label={d.checklistAdd} placeholder={d.checklistAdd} maxLength={200} required className="h-10" />
      <SubmitButton pending={pending} variant="outline" size="sm" icon="plus">{d.add}</SubmitButton>
    </form>
  );
}

export function CommentForm({ d, locale, taskId }: { d: TasksDict; locale: string; taskId: string }) {
  const [state, action, pending] = useFormAction<TaskState>(commentAddAction, null);
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (state?.ok && box.current) box.current.value = ''; }, [state]);
  return (
    <form onSubmit={action} className="flex flex-col gap-3">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="taskId" value={taskId} />
      <Textarea ref={box} name="body" aria-label={d.comments} placeholder={d.commentPh} maxLength={4000} required className="min-h-20" />
      <div><SubmitButton pending={pending} variant="primary" size="sm" icon="send">{d.commentSend}</SubmitButton></div>
    </form>
  );
}

/** Sends each chosen file to the task as soon as it is picked, then reloads the list. */
export function AttachmentUpload({ d, taskId, left }: { d: TasksDict; taskId: string; left: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  async function upload(list: FileList | null) {
    if (!list?.length) return;
    setBusy(true);
    let added = 0;
    for (const f of [...list].slice(0, Math.max(0, left))) {
      if (f.size > 10 * 1024 * 1024) { toast('error', d.errors.size); continue; }
      const fd = new FormData();
      fd.append('file', f); fd.append('taskId', taskId);
      try {
        const r = await fetch('/api/staff/tasks/attachment', { method: 'POST', body: fd });
        const j = (await r.json().catch(() => ({}))) as { error?: string };
        if (!r.ok) toast('error', d.errors[(j.error ?? 'generic') as keyof TasksDict['errors']] ?? d.errors.generic);
        else added++;
      } catch { toast('error', d.errors.generic); }
    }
    if (list.length > left) toast('error', d.errors.tooMany);
    if (added) { toast('success', d.ok.uploaded); router.refresh(); }
    if (input.current) input.current.value = '';
    setBusy(false);
  }
  if (left <= 0) return <p className="text-xs text-muted">{d.errors.tooMany}</p>;
  return (
    <label className="flex cursor-pointer items-center gap-3 rounded-xs border border-dashed border-line bg-bg p-3 transition-colors focus-within:border-primary hover:border-primary hover:bg-tint">
      <span className="grid size-10 shrink-0 place-items-center rounded-xs bg-white text-primary"><Icon name="upload" /></span>
      <span className="flex flex-col gap-0.5">
        <span className="text-sm text-ink">{busy ? d.uploading : d.attachAdd}</span>
        <span className="text-xs text-muted">{d.attachHint}</span>
      </span>
      <input ref={input} type="file" multiple disabled={busy} className="sr-only" accept=".jpg,.jpeg,.png,.webp,.gif,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx" onChange={(e) => upload(e.target.files)} />
    </label>
  );
}

export function ProjectForm({ d, locale, staff, project, me, canPickOwner }: {
  d: TasksDict; locale: string; staff: Opt[]; me: string; canPickOwner: boolean;
  project?: { id: string; name: string; description: string | null; ownerId: string; startOn: string | null; endOn: string | null; status: string; members: string[] };
}) {
  const [state, action, pending] = useFormAction<TaskState>(projectSaveAction, null);
  return (
    <form onSubmit={action} className="grid gap-4 sm:grid-cols-2" noValidate>
      <input type="hidden" name="locale" value={locale} />
      {project && <input type="hidden" name="id" value={project.id} />}
      <Field label={d.proj.name} className="sm:col-span-2"><Input name="name" defaultValue={project?.name} maxLength={120} required autoFocus={!project} /></Field>
      <Field label={d.proj.description} optional={d.optional} className="sm:col-span-2"><Textarea name="description" defaultValue={project?.description ?? ''} maxLength={4000} /></Field>
      {canPickOwner && (
        <Field label={d.proj.owner}>
          <Select name="ownerId" required defaultValue={staff.some((s) => s.id === (project?.ownerId ?? me)) ? project?.ownerId ?? me : ""}><option value="" disabled>—</option>{staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
        </Field>
      )}
      <Field label={d.proj.status}>
        <Select name="status" defaultValue={project?.status ?? 'active'}>{PROJECT_STATUSES.map((s) => <option key={s} value={s}>{d.proj.statuses[s]}</option>)}</Select>
      </Field>
      <Field label={d.proj.start} optional={d.optional}><Input name="startOn" type="date" defaultValue={project?.startOn ?? ''} /></Field>
      <Field label={d.proj.end} optional={d.optional}><Input name="endOn" type="date" defaultValue={project?.endOn ?? ''} /></Field>
      <fieldset className="flex flex-col gap-2 sm:col-span-2">
        <legend className="mb-2 text-sm text-ink">{d.proj.members}</legend>
        <div className="grid max-h-64 gap-x-4 gap-y-2 overflow-y-auto rounded-xs bg-bg p-3 sm:grid-cols-2 lg:grid-cols-3">
          {staff.map((s) => <Checkbox key={s.id} name="members" value={s.id} label={s.name} defaultChecked={project?.members.includes(s.id)} />)}
        </div>
        <span className="text-xs leading-relaxed text-muted">{d.proj.membersHint}</span>
      </fieldset>
      <div className="sm:col-span-2"><SubmitButton pending={pending} variant="accent" icon="check">{project ? d.save : d.create}</SubmitButton></div>
      {state?.error && <div className="sm:col-span-2"><Alert>{state.error}</Alert></div>}
    </form>
  );
}

/** Add a label, or change one (with `label`). */
export function LabelForm({ d, locale, label }: { d: TasksDict; locale: string; label?: LabelOpt }) {
  const [state, action, pending] = useFormAction<TaskState>(labelSaveAction, null);
  const name = useRef<HTMLInputElement>(null);
  useEffect(() => { if (state?.ok && !label && name.current) name.current.value = ''; }, [state, label]);
  return (
    <form onSubmit={action} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="locale" value={locale} />
      {label && <input type="hidden" name="id" value={label.id} />}
      <label className="flex min-w-40 flex-1 flex-col gap-1.5"><span className={label ? 'sr-only' : 'text-xs text-muted'}>{d.lab.name}</span><Input ref={name} name="name" defaultValue={label?.name} maxLength={40} required className="h-10" /></label>
      <label className="flex flex-col gap-1.5"><span className={label ? 'sr-only' : 'text-xs text-muted'}>{d.lab.color}</span><input type="color" name="color" defaultValue={label?.color ?? '#6b21a8'} className="h-10 w-14 cursor-pointer rounded-xs border border-line bg-white p-1" /></label>
      <SubmitButton pending={pending} variant="outline" size="sm" icon={label ? 'check' : 'plus'}>{label ? d.save : d.lab.add}</SubmitButton>
    </form>
  );
}
