'use client';

import { useState } from 'react';
import { fill } from '@/lib/i18n';
import { Alert, Button, Card, Field, FormSection, IconButton, Input, cx } from '@/ui';
import { SubmitButton, useFormAction } from '@/ui/client';
import { FileUpload, type Uploaded } from '@/ui/upload';
import { savePackingAction, type FormState } from './actions';
import { dict } from './i18n';
import { AIR_MAX_SIDE_CM, chargeableCbm, chargeableKg, hsChapters, rowCbm, type PackingRules } from './schema';

export type PackingItemRow = { key: string; name: string; hsCode: string; qty: string; unitPriceCny: string; image?: Uploaded };
export type PackingCartonRow = { key: string; cartons: string; grossKg: string; lCm: string; wCm: string; hCm: string; items: PackingItemRow[] };
export type PackingHeader = { invoiceNo: string; invoiceDate: string; shipper: string; consignee: string; consigneeVat: string };

const uid = () => crypto.randomUUID();
const newItem = (): PackingItemRow => ({ key: uid(), name: '', hsCode: '', qty: '1', unitPriceCny: '' });
const newCarton = (): PackingCartonRow => ({ key: uid(), cartons: '1', grossKg: '', lCm: '', wCm: '', hCm: '', items: [newItem()] });
const n3 = (v: number) => v.toLocaleString('en-US', { maximumFractionDigits: 3 });

/**
 * Packing list editor: carton rows (identical cartons) with the items inside; live CBM, totals and FXL's shipping terms
 * for the order's mode (air: sides ≤ 120 cm, ≥ 45 kg chargeable; sea LCL: ≥ 1 CBM; one customs category per CBM, warned only).
 * The same rules are enforced on save (schema.packingProblem).
 */
/** `action`: the staff console passes its own save action (an order entered by staff); the portal's is the default. */
export function PackingEditor({ orderId, locale, header, initial, editable, rules, action }: { orderId: string; locale: string; header: PackingHeader; initial: PackingCartonRow[]; editable: boolean; rules: PackingRules; action?: typeof savePackingAction }) {
  const t = dict(locale).packing;
  const [state, onSubmit, pending] = useFormAction<FormState>(action ?? savePackingAction, null);
  const [rows, setRows] = useState<PackingCartonRow[]>(() => (initial.length ? initial : [newCarton()]));
  const err = (f: string) => state?.fields?.[f];

  const setRow = (k: string, patch: Partial<PackingCartonRow>) => setRows((rs) => rs.map((r) => (r.key === k ? { ...r, ...patch } : r)));
  const setItem = (rk: string, ik: string, patch: Partial<PackingItemRow>) =>
    setRows((rs) => rs.map((r) => (r.key === rk ? { ...r, items: r.items.map((i) => (i.key === ik ? { ...i, ...patch } : i)) } : r)));

  const totals = rows.reduce((a, r) => ({
    cartons: a.cartons + (Number(r.cartons) || 0), cbm: a.cbm + rowCbm(r), kg: a.kg + (Number(r.cartons) || 0) * (Number(r.grossKg) || 0),
  }), { cartons: 0, cbm: 0, kg: 0 });
  const air = rules.mode === 'air';
  const lcl = rules.mode === 'sea' && rules.seaMethod === 'lcl';
  const chapters = hsChapters(rows);
  const over = (v: string) => air && Number(v) > AIR_MAX_SIDE_CM;
  const charge = air ? chargeableKg(totals.kg, totals.cbm) : chargeableCbm(totals.kg, totals.cbm);
  const stats: [string, string][] = [
    [t.totalCartons, totals.cartons.toLocaleString('en-US')], [t.totalCbm, n3(totals.cbm)], [t.totalKg, totals.kg.toLocaleString('en-US', { maximumFractionDigits: 2 })],
    ...(air || lcl ? [[air ? t.chargeableKg : t.chargeableCbm, air ? charge.toLocaleString('en-US', { maximumFractionDigits: 2 }) : n3(charge)] as [string, string]] : []),
  ];
  const payload = rows.map((r) => ({
    cartons: r.cartons || '0', grossKg: r.grossKg, lCm: r.lCm, wCm: r.wCm, hCm: r.hCm,
    items: r.items.map((i) => ({ name: i.name, hsCode: i.hsCode, qty: i.qty || '0', unitPriceCny: i.unitPriceCny, imageFileId: i.image?.id ?? '' })),
  }));
  const num = 'bg-white text-start tabular-nums';

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="orderId" value={orderId} />
      <input type="hidden" name="cartons" value={JSON.stringify(payload)} />
      {state?.error && <Alert>{state.error}</Alert>}
      {state?.ok && <Alert tone="info">{state.ok}</Alert>}
      {(air || lcl) && <Alert tone="info">{air ? t.rulesAir : t.rulesSea}</Alert>}
      {chapters.length > 1 && <Alert tone="warning">{fill(t.mixedHs, { list: chapters.join(', ') })}</Alert>}

      <fieldset disabled={!editable} className="flex flex-col gap-5">
        <Card>
          <FormSection title={t.header}>
            <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
              <Field label={t.invoiceNo}><Input name="invoiceNo" defaultValue={header.invoiceNo} dir="ltr" className="text-start" maxLength={60} /></Field>
              <Field label={t.invoiceDate}><Input name="invoiceDate" type="date" defaultValue={header.invoiceDate} dir="ltr" className="text-start" /></Field>
              <Field label={t.consigneeVat}><Input name="consigneeVat" defaultValue={header.consigneeVat} inputMode="numeric" dir="ltr" className="text-start" maxLength={30} /></Field>
              <Field label={t.shipper} className="lg:col-span-1"><Input name="shipper" defaultValue={header.shipper} maxLength={300} /></Field>
              <Field label={t.consignee} className="lg:col-span-2"><Input name="consignee" defaultValue={header.consignee} maxLength={300} /></Field>
            </div>
          </FormSection>
        </Card>

        <Card>
          <FormSection title={t.cartons}>
            <ol className="flex flex-col gap-3">
              {rows.map((r, i) => (
                <li key={r.key} className="flex flex-col gap-4 rounded-xs bg-bg p-4 sm:p-5">
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-[15px] text-ink">{fill(t.row, { n: i + 1 })}</p>
                    <div className="flex items-center gap-3">
                      <span className="rounded-xs bg-white px-2.5 py-1 text-xs text-body">{t.rowCbm}: <bdi dir="ltr" className="text-ink tabular-nums">{n3(rowCbm(r))} m³</bdi></span>
                      {editable && rows.length > 1 && <IconButton name="close" label={t.removeRow} tone="plain" onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))} />}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
                    <Field label={t.count} error={err(`cartons.${i}.cartons`)}>
                      <Input value={r.cartons} onChange={(e) => setRow(r.key, { cartons: e.target.value })} type="number" inputMode="numeric" min={1} dir="ltr" className={num} />
                    </Field>
                    <Field label={t.grossKg}>
                      <Input value={r.grossKg} onChange={(e) => setRow(r.key, { grossKg: e.target.value })} type="number" inputMode="decimal" min={0} step="0.01" dir="ltr" className={num} />
                    </Field>
                    {(['lCm', 'wCm', 'hCm'] as const).map((d) => (
                      <Field key={d} label={`${t[d[0] as 'l' | 'w' | 'h']} (cm)`} error={err(`cartons.${i}.${d}`) ?? (over(r[d]) ? t.sideOver : undefined)}>
                        <Input value={r[d]} onChange={(e) => setRow(r.key, { [d]: e.target.value })} type="number" inputMode="decimal" min={0} step="0.1" dir="ltr" className={num}
                          max={air ? AIR_MAX_SIDE_CM : undefined} aria-invalid={over(r[d]) || !!err(`cartons.${i}.${d}`)} />
                      </Field>
                    ))}
                  </div>

                  <div className="flex flex-col gap-2">
                    <p className="text-xs text-muted">{t.items}</p>
                    <ul className="flex flex-col gap-2">
                      {r.items.map((it, k) => (
                        <li key={it.key} className="grid grid-cols-2 items-start gap-3 rounded-xs bg-white p-3 md:grid-cols-[2fr_1fr_1fr_1fr_1.4fr_auto]">
                          <Field label={t.item} error={err(`cartons.${i}.items.${k}.name`)} className="col-span-2 md:col-span-1">
                            <Input value={it.name} onChange={(e) => setItem(r.key, it.key, { name: e.target.value })} maxLength={200} aria-invalid={!!err(`cartons.${i}.items.${k}.name`)} />
                          </Field>
                          <Field label={t.hs}>
                            <Input value={it.hsCode} onChange={(e) => setItem(r.key, it.key, { hsCode: e.target.value })} dir="ltr" className="text-start" maxLength={20} />
                          </Field>
                          <Field label={t.qtyPer}>
                            <Input value={it.qty} onChange={(e) => setItem(r.key, it.key, { qty: e.target.value })} type="number" inputMode="numeric" min={0} dir="ltr" className="text-start tabular-nums" />
                          </Field>
                          <Field label={t.price}>
                            <Input value={it.unitPriceCny} onChange={(e) => setItem(r.key, it.key, { unitPriceCny: e.target.value })} type="number" inputMode="decimal" min={0} step="0.01" dir="ltr" className="text-start tabular-nums" />
                          </Field>
                          <div className="flex flex-col gap-2">
                            <span className="text-sm text-ink">{t.image}</span>
                            {editable
                              ? <FileUpload name="_itemImage" kind="packing" orderId={orderId} locale={locale} multiple={false} compact accept=".jpg,.jpeg,.png,.webp,.heic"
                                  initial={it.image ? [it.image] : []} onChange={(f) => setItem(r.key, it.key, { image: f[0] })} />
                              : it.image ? <a href={`/api/files/${it.image.id}`} target="_blank" rel="noopener" className="truncate text-sm text-primary"><bdi>{it.image.name}</bdi></a> : <span className="text-sm text-muted">—</span>}
                          </div>
                          {editable && (
                            <IconButton name="close" label={t.removeItem} tone="plain" className="col-span-2 justify-self-end md:col-span-1 md:mt-7"
                              onClick={() => setRow(r.key, { items: r.items.filter((x) => x.key !== it.key) })} />
                          )}
                        </li>
                      ))}
                    </ul>
                    {editable && r.items.length < 50 && (
                      <button type="button" onClick={() => setRow(r.key, { items: [...r.items, newItem()] })} className="inline-flex items-center gap-1.5 self-start py-1 text-sm text-primary hover:text-accent-text">
                        + {t.addItem}
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ol>
            {editable && rows.length < 300 && (
              <div><Button type="button" variant="outline" size="sm" icon="plus" onClick={() => setRows((rs) => [...rs, newCarton()])}>{t.addRow}</Button></div>
            )}
          </FormSection>
        </Card>
      </fieldset>

      <div className={cx('grid grid-cols-1 gap-[5px] rounded-xs bg-white p-[5px]', stats.length === 4 ? 'sm:grid-cols-2 xl:grid-cols-4' : 'sm:grid-cols-3')}>
        {stats.map(([label, v], i) => (
          <div key={label} className={cx('flex flex-col gap-4 rounded-xs p-5', i === 0 ? 'bg-primary text-white' : 'bg-bg text-ink')}>
            <p className={cx('text-sm', i === 0 ? 'text-white/85' : 'text-body')}>{label}</p>
            <p className="text-[32px] leading-none tabular-nums" dir="ltr">{v}</p>
          </div>
        ))}
      </div>

      {editable && (
        <div className="flex justify-end">
          <SubmitButton variant="accent" icon="check" pending={pending}>{t.save}</SubmitButton>
        </div>
      )}
    </form>
  );
}
