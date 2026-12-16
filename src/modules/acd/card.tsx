import 'server-only';
import { ActionForm } from '@/ui/toast';
import { fmtDate } from '@/lib/format';
import { lclOrder, missingDocs } from '@/modules/orders/docs-repo';
import { dict as ordersDict } from '@/modules/orders/i18n';
import { acdDocsFor, DOC_FIELD, type RequiredDoc } from '@/modules/orders/required-docs';
import { Alert, Badge, Card, Icon, InfoGrid, Money, type BadgeTone } from '@/ui';
import { FileList } from '@/ui/upload';
import { acdByEditable, acdTargets, canAssignAcd, canManageAcd, canSeeAcdFiles, canSeeAcdValues, canSetAcdBy, canUnlockAcd } from './access';
import { acdCustomerFileRemoveAction, acdFileRemoveAction } from './actions';
import { AcdByForm, AcdCustomerFilesForm, AcdFilesForm, AcdMoveForm, AcdSaveForm, AcdUnlockForm } from './forms';
import { acdDict } from './i18n';
import { ACD_FILE_CERTIFICATE, acdRepo } from './repo';

/** The documents the certificate still waits for; they are uploaded in the order's required documents card. */
const lackingText = (locale: string, docs: RequiredDoc[]) => { const m = ordersDict(locale); return `${m.docs.forAcd} ${docs.map((k) => m.customs[DOC_FIELD[k]]).join(m.docs.sep)}`; };

const TONE: Record<string, BadgeTone> = { undecided: 'accent', pending: 'warning', documents: 'primary', submitted: 'deep', approved: 'success', rejected: 'accent' };
export function AcdStatusBadge({ status, locale }: { status: string; locale: string }) {
  return <Badge tone={TONE[status] ?? 'muted'}>{acdDict(locale).statuses[status] ?? status}</Badge>;
}

/**
 * ACD card in the side column of the staff order page; renders nothing unless the order goes to Sudan.
 * Everyone sees who obtains it, the status and the assignee. The declared values show only to management, the accountant and the
 * operations employee handling the certificate; the files and the forms only to those who may use them (other operations staff
 * can only take a certificate nobody handles). Sales sees another employee's customer nowhere
 * (the page itself already refuses the order).
 */
export async function AcdStaffCard(props: Parameters<typeof StaffCard>[0]) {
  const card = await StaffCard(props);
  return card && <div id="acd" className="scroll-mt-24">{card}</div>; // the ACD list links here
}

async function StaffCard({ locale, orderId, me }: { locale: string; orderId: string; me: { id: string; role: string } }) {
  const o = await acdRepo.order(orderId);
  if (!o?.sudan) return null;
  const d = acdDict(locale);
  const c = await acdRepo.byOrder(orderId);
  const closedOrder = ['cancelled', 'rejected'].includes(o.status);
  if (!c) {
    if (closedOrder) return null;
    return (
      <Card label={d.label} title={d.card}>
        {canSetAcdBy(me) ? <AcdByForm locale={locale} orderId={orderId} /> : <p className="text-sm text-muted">{d.notSet}</p>}
      </Card>
    );
  }
  const lacking = c.lockedAt || closedOrder ? [] : await missingDocs(orderId, acdDocsFor(await lclOrder(orderId)));
  const manage = canManageAcd(me, c);
  const values = canSeeAcdValues(me, c);
  const locked = !!c.lockedAt;
  const seeFiles = canSeeAcdFiles(me, c);
  const [files, ops] = await Promise.all([seeFiles ? acdRepo.files(c.id) : Promise.resolve([]), canAssignAcd(me, c) && !locked ? acdRepo.opsStaff() : Promise.resolve(null)]);
  // operations may take it or hand it back; management names anyone in operations
  const assignees = ops && (me.role === 'admin' ? ops : ops.filter((s) => s.id === me.id));
  const cert = files.filter((f) => f.refType === ACD_FILE_CERTIFICATE);
  const support = files.filter((f) => f.refType !== ACD_FILE_CERTIFICATE);
  const fileBlock = (title: string, list: typeof files) => (
    <div className="flex flex-col gap-2">
      <p className="text-xs text-muted">{title}</p>
      {list.length ? (
        <ul className="flex flex-col gap-1.5">
          {list.map((f) => (
            <li key={f.id} className="flex items-center gap-2 rounded-xs bg-bg px-3 py-2">
              <a href={`/api/files/${f.id}`} target="_blank" rel="noopener" className="min-w-0 flex-1 truncate text-sm text-ink hover:text-primary"><bdi>{f.name}</bdi></a>
              {manage && !locked && (
                <ActionForm action={acdFileRemoveAction}>
                  <input type="hidden" name="locale" value={locale} />
                  <input type="hidden" name="id" value={c.id} />
                  <input type="hidden" name="fileId" value={f.id} />
                  <button aria-label={d.remove} title={d.remove} className="grid size-8 place-items-center rounded-xs text-muted hover:bg-white hover:text-accent-text"><Icon name="close" size={16} /></button>
                </ActionForm>
              )}
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-muted">{d.noFiles}</p>}
    </div>
  );

  return (
    <Card label={d.label} title={d.card} action={<AcdStatusBadge status={c.status} locale={locale} />}>
      <div className="flex flex-col gap-5">
        <InfoGrid cols={2} items={[
          { label: d.byLabel, value: d.by[c.by] ?? c.by },
          { label: d.assignee, value: c.assignee ?? d.nobody },
          ...(c.certificateNo ? [{ label: d.certificateNo, value: <bdi dir="ltr">{c.certificateNo}</bdi> }] : []),
          ...(values ? [
            { label: d.goodsValue, value: c.goodsValue ? <Money amount={c.goodsValue} currency={c.currency} /> : null },
            { label: d.freightValue, value: c.freightValue ? <Money amount={c.freightValue} currency={c.currency} /> : null },
          ] : []),
          ...(c.approvedAt ? [{ label: d.approvedAt, value: fmtDate(c.approvedAt, locale) }] : []),
          ...(manage && c.note ? [{ label: d.note, value: <span className="whitespace-pre-wrap">{c.note}</span> }] : []),
        ]} />

        {locked && <Alert tone="info">{d.locked}</Alert>}
        {lacking.length > 0 && <Alert tone="warning">{lackingText(locale, lacking)}</Alert>}
        {locked && canUnlockAcd(me) && <AcdUnlockForm locale={locale} id={c.id} />}

        {!locked && !closedOrder && canSetAcdBy(me) && acdByEditable(c.status) && (
          <details className="rounded-xs border border-line">
            <summary className="cursor-pointer list-none px-4 py-3 text-sm text-primary">{d.question}</summary>
            <div className="px-4 pb-4"><AcdByForm key={c.by} locale={locale} orderId={orderId} current={c.by} /></div>
          </details>
        )}

        {!locked && (manage || values || assignees) && (
          <AcdSaveForm key={`${c.updatedAt.getTime()}`} locale={locale} manage={manage} values={values} assignees={assignees}
            cert={{ id: c.id, certificateNo: c.certificateNo, note: c.note, assigneeId: c.assigneeId, goodsValue: c.goodsValue, freightValue: c.freightValue, currency: c.currency }} />
        )}

        {seeFiles && (
          <div className="flex flex-col gap-4 border-t border-line pt-5">
            {fileBlock(d.certificateFiles, cert)}
            {fileBlock(d.supportFiles, support)}
            {manage && !locked && <AcdFilesForm locale={locale} id={c.id} orderId={orderId} />}
          </div>
        )}

        {!locked && manage && (
          <div className="border-t border-line pt-5"><AcdMoveForm key={c.status} locale={locale} id={c.id} targets={acdTargets(c.status)} /></div>
        )}
      </div>
    </Card>
  );
}

/**
 * ACD card on the customer's order page (orders going to Sudan): the question until work starts, then who obtains it and the status,
 * and the approved certificate to download. A customer who obtains it themself uploads the certificate here (until it is approved)
 * and sees their own upload. No internal notes, no declared values.
 */
export async function AcdCustomerCard({ locale, orderId }: { locale: string; orderId: string }) {
  const o = await acdRepo.order(orderId);
  if (!o?.sudan) return null;
  const d = acdDict(locale);
  const c = await acdRepo.byOrder(orderId);
  const closedOrder = ['cancelled', 'rejected'].includes(o.status);
  if (!c && closedOrder) return null;
  const own = c?.by === 'customer';
  const files = c && (own || c.status === 'approved') ? await acdRepo.files(c.id, { customerView: true }) : [];
  const canUpload = !!c && own && !c.lockedAt && !closedOrder;
  const canChoose = !closedOrder && (!c || (c.status === 'pending' && !c.lockedAt));
  return (
    <Card label={d.label} title={d.card} action={c ? <AcdStatusBadge status={c.status} locale={locale} /> : undefined}>
      <div className="flex flex-col gap-5">
        {c && (
          <InfoGrid cols={2} items={[
            { label: d.byLabel, value: d.byCustomer[c.by] ?? c.by },
            ...(c.status === 'approved' && c.certificateNo ? [{ label: d.certificateNo, value: <bdi dir="ltr">{c.certificateNo}</bdi> }] : []),
          ]} />
        )}
        {canChoose && <AcdByForm key={c?.by ?? ''} locale={locale} orderId={orderId} current={c?.by} customer />}
        {files.length > 0 && !canUpload && <FileList locale={locale} files={files} />}
        {canUpload && files.length > 0 && (
          <ul className="flex flex-col gap-1.5">
            {files.map((f) => (
              <li key={f.id} className="flex items-center gap-2 rounded-xs bg-bg px-3 py-2">
                <a href={`/api/files/${f.id}`} target="_blank" rel="noopener" className="min-w-0 flex-1 truncate text-sm text-ink hover:text-primary"><bdi>{f.name}</bdi></a>
                <ActionForm action={acdCustomerFileRemoveAction}>
                  <input type="hidden" name="locale" value={locale} />
                  <input type="hidden" name="orderId" value={orderId} />
                  <input type="hidden" name="fileId" value={f.id} />
                  <button aria-label={d.remove} title={d.remove} className="grid size-8 place-items-center rounded-xs text-muted hover:bg-white hover:text-accent-text"><Icon name="close" size={16} /></button>
                </ActionForm>
              </li>
            ))}
          </ul>
        )}
        {canUpload && <AcdCustomerFilesForm locale={locale} orderId={orderId} />}
      </div>
    </Card>
  );
}
