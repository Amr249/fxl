// Who may create, see, close and change staff tasks and projects. Every action and route checks these on the server.
import { isLead } from '@/modules/crm/access';

type Me = { id: string; role: string; teamLead: boolean };
type T = { assigneeId: string; createdBy: string | null; kind: string };

export const isTasksAdmin = (me: Me) => me.role === 'admin';
/** Every employee creates projects and owns the ones they create. Changing one: its owner or management. */
export const canEditProject = (me: Me, p: { ownerId: string }) => me.role === 'admin' || p.ownerId === me.id;
/** Every employee creates tasks for themself. Who else they may give a task to is decided by `tasksRepo.assignable`. */
export const canCreateTask = (me: Me) => !!me.id;
/** Management gives tasks to anyone (several people, or everyone); the sales manager to the sales team. */
export const canAssignOthers = (me: Me) => me.role === 'admin' || isLead(me);
/** Management sees every task, the sales manager those of the sales team. */
export const canSeeAllTasks = canAssignOthers;
/**
 * See a task: its assignee, its creator, a member of its project, management; the sales manager for the sales team.
 * `member` = the viewer is a member of the task's project; `assigneeRole` = the role of the task's assignee.
 */
export const canSeeTask = (me: Me, t: T & { assigneeRole?: string | null }, member: boolean) =>
  me.role === 'admin' || t.assigneeId === me.id || t.createdBy === me.id || member || (isLead(me) && t.assigneeRole === 'support');
/** Change the status: the assignee, the creator, or management. An ACD task follows its certificate (closed when it is approved or rejected), never by hand. */
export const canToggleTask = (me: Me, t: T) => t.kind !== 'acd' && (me.role === 'admin' || t.assigneeId === me.id || t.createdBy === me.id);
/** Checklist and attachments: the people who work on the task. */
export const canWorkTask = (me: Me, t: T) => me.role === 'admin' || t.assigneeId === me.id || t.createdBy === me.id;
/** Edit / delete: the creator or management. System tasks (follow-up, ACD, container, warehouse) follow their record and are not edited by hand. */
export const canEditTask = (me: Me, t: T) => t.kind === 'manual' && (me.role === 'admin' || t.createdBy === me.id);
