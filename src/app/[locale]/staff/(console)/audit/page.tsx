import Link from 'next/link';
import { fmtDate } from '@/lib/format';
import { dict } from '@/modules/staff/i18n';
import { staffRepo } from '@/modules/staff/repo';
import { requireStaff } from '@/modules/staff/session';
import { Pager } from '@/modules/staff/ui';
import { Button, Card, EmptyState, Field, PageHead, Select, Table, Tag } from '@/ui';

const SIZE = 30;

/** Link to the record in the console when there is a page for it. */
function recordHref(locale: string, entity: string, id: string) {
  const base = `/${locale}/staff`;
  const map: Record<string, string> = { order: 'orders', customer: 'customers', ticket: 'tickets', invoice: 'invoices', shipment: 'shipments' };
  return map[entity] ? `${base}/${map[entity]}/${id}` : null;
}

function short(diff: unknown) {
  if (diff == null) return '';
  const s = JSON.stringify(diff);
  return s.length > 160 ? s.slice(0, 157) + '…' : s;
}

export default async function StaffAuditPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ entity?: string; actor?: string; page?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  await requireStaff(locale, ['admin']);
  const d = dict(locale);
  const a = d.audit;
  const page = Math.max(1, Number.parseInt(sp.page ?? '1', 10) || 1);
  const [entities, staff] = await Promise.all([staffRepo.auditEntities(), staffRepo.list()]);
  const entity = sp.entity && entities.includes(sp.entity) ? sp.entity : undefined;
  const actor = sp.actor === 'system' || sp.actor === 'customer' || staff.some((u) => u.id === sp.actor) ? sp.actor : undefined;
  const { rows, total } = await staffRepo.audit({ entity, actor, page, size: SIZE });
  const base = `/${locale}/staff/audit`;
  const href = (p: number) => {
    const u = new URLSearchParams();
    if (entity) u.set('entity', entity);
    if (actor) u.set('actor', actor);
    if (p > 1) u.set('page', String(p));
    const s = u.toString();
    return s ? `${base}?${s}` : base;
  };
  const who = (r: (typeof rows)[number]) =>
    r.actorType === 'staff' ? (r.staffName ?? '—') : r.actorType === 'customer' ? `${a.customer}: ${r.customerName ?? '—'}` : a.system;

  return (
    <>
      <PageHead label={a.label} title={a.title} sub={a.sub} />

      <form action={base} className="mb-5 grid gap-3 rounded-xs bg-white p-5 sm:grid-cols-[1fr_1fr_auto] sm:items-end sm:p-6">
        <Field label={a.entity}>
          <Select name="entity" defaultValue={entity ?? ''}>
            <option value="">{a.allEntities}</option>
            {entities.map((e) => <option key={e} value={e}>{e}</option>)}
          </Select>
        </Field>
        <Field label={a.actor}>
          <Select name="actor" defaultValue={actor ?? ''}>
            <option value="">{a.allActors}</option>
            <option value="system">{a.system}</option>
            <option value="customer">{a.customer}</option>
            {staff.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </Select>
        </Field>
        <div className="flex gap-2">
          <Button icon="filter">{a.filter}</Button>
          {(entity || actor) && <Link href={base} className="inline-flex h-12 items-center rounded-xs px-4 text-sm text-muted hover:bg-bg hover:text-primary">{a.reset}</Link>}
        </div>
      </form>

      <Card pad={false}>
        {rows.length ? (
          <>
            <Table head={[a.when, a.actor, a.action, a.record, a.details]}>
              {rows.map((r) => {
                const link = recordHref(locale, r.entity, r.entityId);
                return (
                  <tr key={r.id}>
                    <td className="whitespace-nowrap text-muted">{fmtDate(r.createdAt, locale, true)}</td>
                    <td className="whitespace-nowrap text-ink">{who(r)}</td>
                    <td><Tag><bdi dir="ltr">{r.action}</bdi></Tag></td>
                    <td className="whitespace-nowrap">
                      <span className="text-xs text-muted">{r.entity} </span>
                      {link ? <Link href={link} className="text-primary hover:text-accent-text"><bdi dir="ltr">{r.entityId.slice(0, 8)}</bdi></Link> : <bdi dir="ltr">{r.entityId.slice(0, 8)}</bdi>}
                    </td>
                    <td className="min-w-64"><code dir="ltr" className="block max-w-md break-all text-xs text-body">{short(r.diff)}</code></td>
                  </tr>
                );
              })}
            </Table>
            <Pager d={d} page={page} total={total} size={SIZE} href={href} />
          </>
        ) : <div className="p-5 sm:p-6"><EmptyState title={a.empty} icon="document" /></div>}
      </Card>
    </>
  );
}
