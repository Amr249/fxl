import Link from '@/ui/link';
import { redirect } from 'next/navigation';
import { fmtDate } from '@/lib/format';
import { aiScoreDict, aiTone } from '@/modules/ai-score/i18n';
import { canAssign } from '@/modules/crm/access';
import { dueState } from '@/modules/crm/dates';
import { STAGES } from '@/modules/crm/i18n';
import { crmRepo, type CrmView } from '@/modules/crm/repo';
import { crmDictWithStages } from '@/modules/crm/stages';
import { dict } from '@/modules/customers/i18n';
import { dict as staffDict } from '@/modules/staff/i18n';
import { requireStaff } from '@/modules/staff/session';
import { Pager } from '@/modules/staff/ui';
import { leadsDict } from '@/modules/leads/i18n';
import { Badge, ButtonLink, Card, EmptyState, LiveFilter, PageHead, SearchInput, Select, Table } from '@/ui';
import { Bulk, InlineSelect, RowActions, RowCheck, SelectAll, type BulkAction } from '@/ui/table-kit';
import { customerAssignAction, customerStageAction } from '@/modules/crm/actions';
import { bulkText } from '@/modules/staff/bulk-i18n';

const SIZE = 20;
const VIEWS = ['due', 'quotes', 'unassigned'] as const;

export default async function StaffCustomersPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ q?: string; stage?: string; view?: string; owner?: string; page?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  const me = await requireStaff(locale, ['support', 'ops', 'finance']);
  const admin = me.role === 'admin';
  const d = dict(locale).staff;
  const c = await crmDictWithStages(locale);
  const assign = canAssign(me); // management and the sales manager see the customers nobody owns
  const sd = staffDict(locale);
  const q = (sp.q ?? '').trim().slice(0, 80);
  const stage = (STAGES as readonly string[]).includes(sp.stage ?? '') ? sp.stage : undefined;
  const view = (VIEWS as readonly string[]).includes(sp.view ?? '') && (assign || sp.view !== 'unassigned') ? (sp.view as CrmView) : undefined;
  const owner = admin && /^[0-9a-f-]{36}$/i.test(sp.owner ?? '') ? sp.owner : undefined;
  const page = Math.min(100_000, Math.max(1, Number.parseInt(sp.page ?? '1', 10) || 1));
  if (me.role === 'ops' || me.role === 'finance') {
    const { rows, total } = await crmRepo.distribution(me.id, { page, size: SIZE });
    const base = `/${locale}/staff/customers`;
    return <Card title={d.title}>
      {rows.map((r) => <Link key={r.id} className="block py-2 text-primary" href={`${base}/${r.id}`}>
        {r.fullName} · <bdi>{r.accountCode}</bdi>
      </Link>)}
      <Pager d={sd} page={page} total={total} size={SIZE} href={(p) => `${base}?page=${p}`} />
    </Card>;
  }
  const scope = admin ? undefined : me.id; // sales staff only ever see their own customers
  const [{ rows, total }, counts, owners] = await Promise.all([
    crmRepo.list({ q: q || undefined, stage, view, ownerId: owner, scope, page, size: SIZE }),
    crmRepo.counts(scope, assign),
    admin ? crmRepo.owners() : [],
  ]);
  const base = `/${locale}/staff/customers`;
  const href = (p: number) => {
    const u = new URLSearchParams();
    if (q) u.set('q', q);
    if (stage) u.set('stage', stage);
    if (view) u.set('view', view);
    if (owner) u.set('owner', owner);
    if (p > 1) u.set('page', String(p));
    const s = u.toString();
    return s ? `${base}?${s}` : base;
  };
  // a page past the end (the list shrank, or a typed number) goes to the last page
  if (!rows.length && total > 0 && page > 1) redirect(href(Math.ceil(total / SIZE)));
  const follow = (at: Date | null) => {
    if (!at) return <span className="text-muted">—</span>;
    const due = dueState(at);
    const late = due === 'overdue';
    const now = due === 'today';
    return <span className={late ? 'text-accent-text' : now ? 'text-primary' : 'text-body'}>{late ? `${c.overdue} · ` : now ? `${c.today} · ` : ''}{fmtDate(at, locale)}</span>;
  };
  const serious = (s: string | null) => (s ? <Badge tone={s === 'serious' ? 'success' : 'muted'}>{c.serious[s]}</Badge> : <span className="text-muted">—</span>);
  const ai = aiScoreDict(locale);
  // the model's score, next to the employee's own rating
  const aiBadge = (score: number | null) => score != null && <span title={ai.title}><Badge tone={aiTone(score)}><bdi dir="ltr">{ai.badge} {score}</bdi></Badge></span>;
  const b = bulkText(locale);
  const stageOptions = STAGES.map((s) => ({ value: s, label: c.stages[s] ?? s }));
  const bulk: BulkAction[] = [
    { key: 'stage', label: b.stage, action: customerStageAction, field: { name: 'stage', placeholder: b.pickStage, options: stageOptions } },
    ...(admin ? [{ key: 'assign', label: b.assign, action: customerAssignAction, field: { name: 'toId', placeholder: b.pickOwner, options: owners.map((o) => ({ value: o.id, label: o.name })) } }] : []),
  ];
  const n = (k: (typeof VIEWS)[number]) => (counts[k] ? ` (${counts[k]})` : '');

  return (
    <>
      <PageHead title={d.title} action={<ButtonLink href={`${base}/new`} variant="accent" icon="plus">{leadsDict(locale).addCustomer}</ButtonLink>} />
      <Card pad={false}>
        <LiveFilter action={base} className="grid grid-cols-2 gap-3 border-b border-line p-5 sm:p-6 lg:flex lg:items-end"
          clear={!!(q || stage || view || owner) && { label: c.clear, className: 'col-span-2 justify-self-start text-sm text-primary underline hover:text-accent-text lg:mb-3' }}>
          <label className="col-span-2 flex flex-1 flex-col gap-2">
            <span className="text-xs text-muted">{c.search}</span>
            <SearchInput q={q} placeholder={d.placeholder} clearLabel={sd.search.clear} />
          </label>
          <label className="flex min-w-0 flex-col gap-2 lg:w-52">
            <span className="text-xs text-muted">{c.view}</span>
            <Select name="view" defaultValue={view ?? ''}>
              <option value="">{c.views.all}</option>
              {VIEWS.filter((v) => assign || v !== 'unassigned').map((v) => <option key={v} value={v}>{c.views[v]}{n(v)}</option>)}
            </Select>
          </label>
          <label className="flex min-w-0 flex-col gap-2 lg:w-48">
            <span className="text-xs text-muted">{c.stage}</span>
            <Select name="stage" defaultValue={stage ?? ''}>
              <option value="">{c.allStages}</option>
              {STAGES.map((s) => <option key={s} value={s}>{c.stages[s]}</option>)}
            </Select>
          </label>
          {admin && (
            <label className="col-span-2 flex min-w-0 flex-col gap-2 lg:w-52">
              <span className="text-xs text-muted">{c.owner}</span>
              <Select name="owner" defaultValue={owner ?? ''}>
                <option value="">{c.allOwners}</option>
                {owners.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              </Select>
            </label>
          )}
        </LiveFilter>

        {rows.length ? (
          <>
            {/* phones: cards */}
            <ul className="flex flex-col md:hidden">
              {rows.map((r) => (
                <li key={r.id} className="border-b border-line last:border-0">
                  <Link href={`${base}/${r.id}`} className="flex flex-col gap-1.5 px-5 py-4 hover:bg-bg">
                    <span className="flex items-center justify-between gap-3">
                      <span className="truncate text-[15px] text-ink">{r.fullName}</span>
                      <Badge tone="primary">{c.stages[r.stage] ?? r.stage}</Badge>
                    </span>
                    <span className="text-xs text-muted"><bdi dir="ltr" className="text-accent-text">{r.accountCode}</bdi> · <bdi dir="ltr">{r.phone}</bdi></span>
                    <span className="text-xs">{follow(r.followUpAt)}</span>
                  </Link>
                </li>
              ))}
            </ul>
            <div className="hidden md:block">
            <Bulk ids={rows.map((r) => r.id)} locale={locale} actions={bulk}>
            <Table head={[<SelectAll key="all" />, d.colCustomer, c.stage, c.seriousness, c.followUp, ...(admin ? [c.owner] : []), d.colOrders, '']}>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="w-10"><RowCheck id={r.id} label={r.fullName} /></td>
                  <td>
                    <Link href={`${base}/${r.id}`} className="flex flex-col gap-0.5 hover:text-primary">
                      <span className="text-ink">{r.fullName}{r.status === 'blocked' && <> <Badge tone="accent">{d.blocked}</Badge></>}</span>
                      <span className="text-xs text-muted"><bdi dir="ltr" className="text-accent-text">{r.accountCode}</bdi> · <bdi dir="ltr">{r.phone}</bdi>{r.companyName && ` · ${r.companyName}`}</span>
                    </Link>
                  </td>
                  <td><InlineSelect action={customerStageAction} id={r.id} name="stage" value={r.stage} locale={locale} label={c.stage} options={stageOptions} /></td>
                  <td><span className="flex flex-wrap items-center gap-1.5">{(r.seriousness || r.aiScore == null) && serious(r.seriousness)}{aiBadge(r.aiScore)}</span></td>
                  <td className="whitespace-nowrap">{follow(r.followUpAt)}</td>
                  {admin && <td className="whitespace-nowrap">{r.owner ?? <span className="text-accent-text">{c.unassigned}</span>}</td>}
                  <td className="tabular-nums">{r.orders}</td>
                  <td><RowActions locale={locale} view={`${base}/${r.id}`} /></td>
                </tr>
              ))}
            </Table>
            </Bulk>
            </div>
            <Pager d={sd} page={page} total={total} size={SIZE} href={href} />
          </>
        ) : <div className="p-5 sm:p-6"><EmptyState title={q || stage || view || owner ? sd.search.none : d.empty} icon={q ? 'search' : 'user'} /></div>}
      </Card>
    </>
  );
}
