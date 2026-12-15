'use client';

import { useRef, useState } from 'react';
import { Button, Checkbox, Field, FormSection, Icon, IconButton, Input, Select, Textarea } from '@/ui';
import { SubmitButton, useFormAction } from '@/ui/client';
import { ActionForm, toast } from '@/ui/toast';
import { categoryDeleteAction, categorySaveAction, productCommandAction, productSaveAction, requestUpdateAction, type StoreState } from './admin-actions';
import type { StoreAdminDict } from './admin-i18n';
import { REQUEST_STATUSES, slugify, STORE_IMAGE_RULES } from './admin-schema';

type T = StoreAdminDict;
const invalid = (state: StoreState, field: string) => (state?.field === field ? true : undefined);

// ---------------------------------------------------------------- Categories
export type CategoryForm = { id: string; slug: string; nameAr: string; nameEn: string; nameZh: string; sort: number; hidden: boolean };

/** One category: a new one (no `category`) or an existing one. An empty slug is made from the English name. */
export function CategoryFormRow({ t, locale, category, nextSort = 0 }: { t: T; locale: string; category?: CategoryForm; nextSort?: number }) {
  const [state, onSubmit, pending] = useFormAction<StoreState>(categorySaveAction, null);
  const c = t.categories;
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-5" noValidate>
      <input type="hidden" name="locale" value={locale} />
      {category && <input type="hidden" name="id" value={category.id} />}
      <div className="grid items-start gap-5 sm:grid-cols-3">
        <Field label={c.nameAr}><Input name="nameAr" defaultValue={category?.nameAr} maxLength={120} dir="rtl" required aria-invalid={invalid(state, 'nameAr')} /></Field>
        <Field label={c.nameEn}><Input name="nameEn" defaultValue={category?.nameEn} maxLength={120} dir="ltr" /></Field>
        <Field label={c.nameZh}><Input name="nameZh" defaultValue={category?.nameZh} maxLength={120} dir="ltr" lang="zh" /></Field>
        <Field label={c.slug} className="sm:col-span-2"><Input name="slug" defaultValue={category?.slug} maxLength={80} dir="ltr" placeholder="heavy-equipment" aria-invalid={invalid(state, 'slug')} /></Field>
        <Field label={c.sort}><Input name="sort" defaultValue={category?.sort ?? nextSort} inputMode="numeric" maxLength={4} dir="ltr" aria-invalid={invalid(state, 'sort')} /></Field>
      </div>
      <Checkbox name="hidden" defaultChecked={category?.hidden} label={c.hidden} />
      <div><SubmitButton pending={pending} variant="accent" icon={category ? 'check' : 'plus'}>{category ? c.save : c.add}</SubmitButton></div>
    </form>
  );
}

export function CategoryDelete({ t, locale, id }: { t: T; locale: string; id: string }) {
  return (
    <ActionForm action={categoryDeleteAction} onSubmit={(e) => { if (!window.confirm(t.categories.deleteConfirm)) e.preventDefault(); }}>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="id" value={id} />
      <Button type="submit" variant="danger" size="sm" icon="close">{t.categories.delete}</Button>
    </ActionForm>
  );
}

// ---------------------------------------------------------------- Product
export type ProductFormValues = {
  id?: string; categoryId: string; slug: string; nameAr: string; nameEn: string; nameZh: string; summaryAr: string; summaryEn: string;
  brand: string; model: string; featuresAr: string; featuresEn: string; specsAr: string; specsEn: string; catalogUrl: string; internalNote: string;
  sort: number; hidden: boolean; images: string[];
};

/** Upload, order (first = cover) and remove pictures. The list is sent with the form as repeated `images` fields. */
function ImagesEditor({ t, images, setImages }: { t: T; images: string[]; setImages: (fn: (list: string[]) => string[]) => void }) {
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const p = t.product;

  async function upload(files: File[]) {
    let room = STORE_IMAGE_RULES.maxCount - images.length;
    if (files.length > room) toast('error', t.errors.tooManyImages);
    setBusy(true);
    for (const file of files) {
      if (room <= 0) break;
      if (file.size > STORE_IMAGE_RULES.maxBytes) { toast('error', `${file.name}: ${t.errors.imageSize}`); continue; }
      const fd = new FormData();
      fd.append('file', file);
      try {
        const res = await fetch('/api/staff/store/image', { method: 'POST', body: fd });
        const j = (await res.json().catch(() => null)) as { url?: string; error?: string } | null;
        if (res.ok && j?.url) { const url = j.url; setImages((list) => (list.length < STORE_IMAGE_RULES.maxCount ? [...list, url] : list)); room--; }
        else toast('error', `${file.name}: ${j?.error === 'type' ? t.errors.imageType : j?.error === 'size' ? t.errors.imageSize : t.errors.imageUpload}`);
      } catch {
        toast('error', `${file.name}: ${t.errors.imageUpload}`);
      }
    }
    setBusy(false);
    if (input.current) input.current.value = '';
  }
  const move = (i: number, by: number) => setImages((list) => {
    const j = i + by;
    if (j < 0 || j >= list.length) return list;
    const next = [...list];
    [next[i], next[j]] = [next[j], next[i]];
    return next;
  });

  return (
    <div className="flex flex-col gap-4">
      {images.map((u) => <input key={u} type="hidden" name="images" value={u} />)}
      {images.length > 0 && (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {images.map((u, i) => (
            <li key={u} className="flex flex-col gap-2 rounded-xs bg-bg p-2">
              <div className="relative aspect-[4/3] overflow-hidden rounded-xs bg-white">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={u} alt="" className="size-full object-contain" loading="lazy" />
                {i === 0 && <span className="absolute start-2 top-2 rounded-xs bg-primary px-2 py-0.5 text-xs text-white">{p.cover}</span>}
              </div>
              <div className="flex items-center justify-between gap-1">
                <div className="flex gap-1">
                  <IconButton name="chevron-up" label={p.moveFirst} tone="plain" className="size-9" disabled={i === 0} onClick={() => move(i, -1)} />
                  <IconButton name="chevron-down" label={p.moveLast} tone="plain" className="size-9" disabled={i === images.length - 1} onClick={() => move(i, 1)} />
                </div>
                <IconButton name="close" label={p.remove} tone="plain" className="size-9" onClick={() => setImages((list) => list.filter((x) => x !== u))} />
              </div>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <input ref={input} type="file" accept={STORE_IMAGE_RULES.accept} multiple hidden onChange={(e) => { const f = [...(e.target.files ?? [])]; if (f.length) void upload(f); }} />
        <Button type="button" variant="outline" size="sm" icon="upload" disabled={busy || images.length >= STORE_IMAGE_RULES.maxCount} onClick={() => input.current?.click()}>
          {busy ? p.uploading : p.upload}
        </Button>
        <span className="text-xs text-muted" dir="ltr">{images.length} / {STORE_IMAGE_RULES.maxCount}</span>
      </div>
      <p className="text-xs leading-relaxed text-muted">{p.imagesHint} {p.unsavedImages}</p>
    </div>
  );
}

/** The whole product in one form. A new product's slug follows the English name (or brand and model) until it is typed by hand. */
export function ProductForm({ t, locale, categories, product }: { t: T; locale: string; categories: { id: string; name: string; hidden: boolean }[]; product: ProductFormValues }) {
  const [state, onSubmit, pending] = useFormAction<StoreState>(productSaveAction, null);
  const [images, setImages] = useState(product.images);
  const [slug, setSlug] = useState(product.slug);
  const [note, setNote] = useState(product.internalNote);
  const noteLinks = [...new Set(note.match(/https?:\/\/[^\s<>"']+/gi) ?? [])].map((u) => u.replace(/[.,;:!?)\]،؛]+$/, ''));
  const auto = useRef(!product.id && !product.slug);
  const src = useRef({ nameEn: product.nameEn, brand: product.brand, model: product.model });
  const suggest = (k: 'nameEn' | 'brand' | 'model', v: string) => {
    src.current[k] = v;
    if (auto.current) setSlug(slugify(src.current.nameEn || `${src.current.brand} ${src.current.model}`));
  };
  const p = t.product;
  const opt = p.optional;
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-8" noValidate>
      <input type="hidden" name="locale" value={locale} />
      {product.id && <input type="hidden" name="id" value={product.id} />}

      <FormSection title={p.basics}>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label={p.nameAr}><Input name="nameAr" defaultValue={product.nameAr} maxLength={160} dir="rtl" required aria-invalid={invalid(state, 'nameAr')} /></Field>
          <Field label={p.nameEn} optional={opt}><Input name="nameEn" defaultValue={product.nameEn} maxLength={160} dir="ltr" onChange={(e) => suggest('nameEn', e.target.value)} /></Field>
          <Field label={p.nameZh} optional={opt}><Input name="nameZh" defaultValue={product.nameZh} maxLength={160} dir="ltr" lang="zh" /></Field>
          <Field label={p.category}>
            <Select name="categoryId" defaultValue={product.categoryId} required aria-invalid={invalid(state, 'categoryId')}>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}{c.hidden ? ` (${t.hidden})` : ''}</option>)}
            </Select>
          </Field>
          <Field label={p.brand} optional={opt}><Input name="brand" defaultValue={product.brand} maxLength={80} dir="ltr" onChange={(e) => suggest('brand', e.target.value)} /></Field>
          <Field label={p.model} optional={opt}><Input name="model" defaultValue={product.model} maxLength={80} dir="ltr" onChange={(e) => suggest('model', e.target.value)} /></Field>
          <Field label={p.slug} hint={p.slugHint} className="sm:col-span-2">
            <Input name="slug" value={slug} maxLength={80} dir="ltr" placeholder="shantui-se220lc" aria-invalid={invalid(state, 'slug')}
              onChange={(e) => { auto.current = false; setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]+/g, '-')); }} />
          </Field>
          <Field label={p.summaryAr} optional={opt}><Textarea name="summaryAr" defaultValue={product.summaryAr} maxLength={600} dir="rtl" className="min-h-24" /></Field>
          <Field label={p.summaryEn} optional={opt}><Textarea name="summaryEn" defaultValue={product.summaryEn} maxLength={600} dir="ltr" className="min-h-24" /></Field>
        </div>
      </FormSection>

      <FormSection title={p.images}>
        <ImagesEditor t={t} images={images} setImages={setImages} />
      </FormSection>

      <FormSection title={p.details}>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label={p.featuresAr} hint={p.featuresHint} optional={opt}><Textarea name="featuresAr" defaultValue={product.featuresAr} dir="rtl" rows={6} /></Field>
          <Field label={p.featuresEn} hint={p.featuresHint} optional={opt}><Textarea name="featuresEn" defaultValue={product.featuresEn} dir="ltr" rows={6} /></Field>
          <Field label={p.specsAr} hint={p.specsHint} optional={opt}><Textarea name="specsAr" defaultValue={product.specsAr} dir="rtl" rows={10} className="font-mono text-sm" aria-invalid={invalid(state, 'specsAr')} /></Field>
          <Field label={p.specsEn} hint={p.specsHint} optional={opt}><Textarea name="specsEn" defaultValue={product.specsEn} dir="ltr" rows={10} className="font-mono text-sm" aria-invalid={invalid(state, 'specsEn')} /></Field>
          <Field label={p.catalogUrl} hint={p.catalogHint} optional={opt}><Input name="catalogUrl" type="url" defaultValue={product.catalogUrl} maxLength={500} dir="ltr" placeholder="https://" aria-invalid={invalid(state, 'catalogUrl')} /></Field>
          <Field label={p.sort} hint={p.sortHint}><Input name="sort" defaultValue={product.sort} inputMode="numeric" maxLength={4} dir="ltr" aria-invalid={invalid(state, 'sort')} /></Field>
        </div>
        <div className="flex flex-col gap-2">
          <Field label={p.internalNote} hint={p.internalNoteHint}>
            <Textarea name="internalNote" value={note} onChange={(e) => setNote(e.target.value)} maxLength={4000} rows={5} aria-invalid={invalid(state, 'internalNote')} />
          </Field>
          {noteLinks.length > 0 && (
            <ul className="flex flex-col gap-1 text-sm" dir="ltr">
              {noteLinks.map((u) => <li key={u}><a href={u} target="_blank" rel="noopener noreferrer nofollow" className="break-all text-primary underline hover:text-accent-text">{u}</a></li>)}
            </ul>
          )}
        </div>
        <Checkbox name="hidden" defaultChecked={product.hidden} label={p.hidden} />
      </FormSection>

      <div><SubmitButton pending={pending} variant="accent" icon="check">{product.id ? p.save : p.create}</SubmitButton></div>
    </form>
  );
}

/** Hide / show and delete, under the product form. Delete is not offered for a product that has quote requests. */
export function ProductCommands({ t, locale, id, hidden, requests }: { t: T; locale: string; id: string; hidden: boolean; requests: number }) {
  const p = t.product;
  return (
    <div className="flex flex-wrap items-center gap-3">
      <ActionForm action={productCommandAction}>
        <input type="hidden" name="locale" value={locale} />
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="cmd" value={hidden ? 'show' : 'hide'} />
        <Button type="submit" variant="outline" size="sm" icon="eye">{hidden ? p.show : p.hide}</Button>
      </ActionForm>
      {requests === 0 && (
        <ActionForm action={productCommandAction} onSubmit={(e) => { if (!window.confirm(p.deleteConfirm)) e.preventDefault(); }}>
          <input type="hidden" name="locale" value={locale} />
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="cmd" value="delete" />
          <Button type="submit" variant="danger" size="sm" icon="close">{p.delete}</Button>
        </ActionForm>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Quote requests
export function RequestForm({ t, locale, request }: { t: T; locale: string; request: { id: string; status: string; staffNote: string } }) {
  const [state, onSubmit, pending] = useFormAction<StoreState>(requestUpdateAction, null);
  const r = t.requests;
  return (
    <form onSubmit={onSubmit} className="grid gap-3 sm:grid-cols-[12rem_1fr_auto] sm:items-end" noValidate>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="id" value={request.id} />
      <Field label={r.statusLabel}>
        <Select name="status" defaultValue={request.status} aria-invalid={invalid(state, 'status')}>
          {REQUEST_STATUSES.map((s) => <option key={s} value={s}>{r.status[s]}</option>)}
        </Select>
      </Field>
      <Field label={r.staffNote}><Input name="staffNote" defaultValue={request.staffNote} maxLength={2000} aria-invalid={invalid(state, 'staffNote')} /></Field>
      <SubmitButton pending={pending} variant="outline" size="sm" icon="check" className="sm:mb-1">{r.save}</SubmitButton>
    </form>
  );
}

/** Small cover picture for lists. */
export function Thumb({ src, label }: { src?: string; label: string }) {
  return (
    <span className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-xs bg-bg text-muted" title={src ? undefined : label}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {src ? <img src={src} alt="" className="size-full object-cover" loading="lazy" /> : <Icon name="package" size={20} />}
    </span>
  );
}
