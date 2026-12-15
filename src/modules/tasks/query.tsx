import 'server-only';
import { isLead } from '@/modules/crm/access';
import { Input, LiveFilter, Select } from '@/ui';
import { TASK_PRIORITIES, TASK_SORTS, TASK_STATUSES, type TasksDict, type TaskSort } from './i18n';
import { tasksRepo, type TaskQuery } from './repo';
import { DAY, FilterField, UUID, type LabelInfo } from './ui';

type Me = { id: string; name: string; role: string; teamLead: boolean };
export type TaskSearch = Record<string, string | undefined>;
type Opt = { id: string; name: string };
export type FilterKey = 'who' | 'project' | 'status' | 'priority' | 'label' | 'from' | 'to' | 'q' | 'sort';

/**
 * Reads the task filters from the address (?who=&project=&status=&priority=&label=&from=&to=&q=&sort=) and checks every
 * value. `who` is "me", "all" or an employee id; left out, it is the view's own default. The filters only narrow
 * what the employee may already see (`visibleTo` is always applied by the repo), so a typed id shows nothing extra.
 */
export async function readTaskQuery(me: Me, sp: TaskSearch, o: { defaultWho: 'me' | 'all' }) {
  const [people, projects, labels] = await Promise.all([
    me.role === 'admin' ? tasksRepo.assignees(true) : isLead(me) ? tasksRepo.assignees(false) : Promise.resolve([] as Opt[]),
    tasksRepo.projectOptionsAll(me),
    tasksRepo.labels(),
  ]);
  const who = sp.who === 'me' || sp.who === 'all' || UUID.test(sp.who ?? '') ? sp.who! : '';
  const eff = who || o.defaultWho;
  const status = [...TASK_STATUSES, 'open', 'late'].find((s) => s === sp.status) ?? '';
  const raw = {
    who, project: sp.project === 'none' || UUID.test(sp.project ?? '') ? sp.project! : '', status,
    priority: TASK_PRIORITIES.find((p) => p === sp.priority) ?? '', label: UUID.test(sp.label ?? '') ? sp.label! : '',
    from: DAY.test(sp.from ?? '') ? sp.from! : '', to: DAY.test(sp.to ?? '') ? sp.to! : '', q: (sp.q ?? '').trim().slice(0, 80),
    sort: (TASK_SORTS.find((s) => s === sp.sort) ?? '') as TaskSort | '', batch: UUID.test(sp.batch ?? '') ? sp.batch! : '',
  };
  const f: TaskQuery = {
    who: eff === 'me' ? me.id : eff === 'all' ? undefined : eff,
    projectId: raw.project && raw.project !== 'none' ? raw.project : undefined, noProject: raw.project === 'none',
    status: status && status !== 'open' && status !== 'late' ? status : undefined, open: status === 'open', late: status === 'late',
    priority: raw.priority || undefined, labelId: raw.label || undefined, from: raw.from || undefined, to: raw.to || undefined, q: raw.q || undefined, batchId: raw.batch || undefined,
  };
  return { f, raw, people: people.filter((p) => p.id !== me.id), projects, labels: labels as LabelInfo[] };
}

/** The filter bar of the board, the list and the calendar: it updates the address as soon as a value changes. */
export function TaskFilters({ d, action, q, fields, defaultWho, hidden }: {
  d: TasksDict; action: string; q: Awaited<ReturnType<typeof readTaskQuery>>; fields: FilterKey[]; defaultWho: 'me' | 'all'; hidden?: Record<string, string>;
}) {
  const has = (k: FilterKey) => fields.includes(k);
  const { raw } = q;
  const F = d.filters;
  return (
    <LiveFilter action={action} className="grid grid-cols-2 gap-3 border-b border-line p-5 sm:grid-cols-3 sm:p-6 lg:grid-cols-5" clear={{ label: F.clear, className: 'h-12 self-end rounded-xs bg-bg px-4 text-sm text-ink hover:bg-tint hover:text-primary' }}>
      {Object.entries(hidden ?? {}).map(([k, v]) => v && <input key={k} type="hidden" name={k} value={v} />)}
      {has('q') && <FilterField label={F.search} className="col-span-2"><Input name="q" type="search" defaultValue={raw.q} placeholder={F.searchPh} maxLength={80} /></FilterField>}
      {has('who') && (
        <FilterField label={F.person}>
          <Select name="who" defaultValue={raw.who}>
            <option value="">{defaultWho === 'me' ? d.me : d.everyone}</option>
            <option value={defaultWho === 'me' ? 'all' : 'me'}>{defaultWho === 'me' ? d.everyone : d.me}</option>
            {q.people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
        </FilterField>
      )}
      {has('project') && (
        <FilterField label={F.project}>
          <Select name="project" defaultValue={raw.project}>
            <option value="">{d.all}</option>
            <option value="none">{F.noProject}</option>
            {q.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
        </FilterField>
      )}
      {has('status') && (
        <FilterField label={F.status}>
          <Select name="status" defaultValue={raw.status}>
            <option value="">{d.all}</option>
            <option value="open">{F.open}</option>
            <option value="late">{F.late}</option>
            {TASK_STATUSES.map((s) => <option key={s} value={s}>{d.statuses[s]}</option>)}
          </Select>
        </FilterField>
      )}
      {has('priority') && (
        <FilterField label={F.priority}>
          <Select name="priority" defaultValue={raw.priority}>
            <option value="">{d.all}</option>
            {TASK_PRIORITIES.map((s) => <option key={s} value={s}>{d.priorities[s]}</option>)}
          </Select>
        </FilterField>
      )}
      {has('label') && (
        <FilterField label={F.label}>
          <Select name="label" defaultValue={raw.label}>
            <option value="">{d.all}</option>
            {q.labels.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </Select>
        </FilterField>
      )}
      {has('from') && <FilterField label={F.from}><Input name="from" type="date" defaultValue={raw.from} /></FilterField>}
      {has('to') && <FilterField label={F.to}><Input name="to" type="date" defaultValue={raw.to} /></FilterField>}
      {has('sort') && (
        <FilterField label={F.sort}>
          <Select name="sort" defaultValue={raw.sort}>
            {TASK_SORTS.map((s) => <option key={s} value={s === 'due' ? '' : s}>{d.sorts[s]}</option>)}
          </Select>
        </FilterField>
      )}
    </LiveFilter>
  );
}
