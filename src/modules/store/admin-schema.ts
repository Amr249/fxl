import { z } from 'zod';
import type { StoreSpec } from '@/db/schema/store';

// What management types into the store forms, checked before it is saved. No server code here: the product form
// (browser) uses the same slug and specification helpers.

export const STORE_IMAGE_RULES = { maxBytes: 5 * 1024 * 1024, maxCount: 12, accept: '.jpg,.jpeg,.png,.webp' };
/** The file id of an uploaded store picture: a UUID and the extension found from the file's first bytes. */
export const STORE_IMAGE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/;
export const STORE_IMAGE_BASE = '/api/public/store/image/';
/** A picture address a product may carry: shipped with the app, or uploaded by management. Nothing else. */
export const isStoreImage = (u: string) =>
  /^\/brand\/store\/[A-Za-z0-9][A-Za-z0-9._-]{0,120}\.(jpg|jpeg|png|webp)$/.test(u) || (u.startsWith(STORE_IMAGE_BASE) && STORE_IMAGE_ID.test(u.slice(STORE_IMAGE_BASE.length)));

export const REQUEST_STATUSES = ['new', 'answered', 'closed'] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

/** "Shantui SE220LC" → "shantui-se220lc". Latin letters, digits and dashes only. */
export const slugify = (v: string) => v.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80).replace(/-+$/, '');

const slug = z.string().trim().min(2).max(80).regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
const text = (max: number) => z.string().trim().max(max);
const sort = z.coerce.number().int().min(0).max(9999);
const spec = z.object({ group: text(80).optional(), label: text(120).min(1), value: text(300).min(1) });

export const categorySchema = z.object({
  slug, nameAr: text(120).min(1), nameEn: text(120), nameZh: text(120), sort, hidden: z.boolean(),
});
export type CategoryValues = z.infer<typeof categorySchema>;

export const productSchema = z.object({
  categoryId: z.string().uuid(),
  slug,
  nameAr: text(160).min(1), nameEn: text(160), nameZh: text(160),
  summaryAr: text(600), summaryEn: text(600),
  brand: text(80), model: text(80),
  featuresAr: z.array(text(240).min(1)).max(30), featuresEn: z.array(text(240).min(1)).max(30),
  specsAr: z.array(spec).max(100), specsEn: z.array(spec).max(100),
  catalogUrl: z.union([z.literal(''), z.string().trim().max(500).regex(/^https?:\/\/[^\s]+$/i)]),
  internalNote: text(4000),
  sort, hidden: z.boolean(),
  images: z.array(z.string().refine(isStoreImage)).max(STORE_IMAGE_RULES.maxCount),
});
export type ProductValues = z.infer<typeof productSchema>;

export const requestSchema = z.object({ id: z.string().uuid(), status: z.enum(REQUEST_STATUSES), staffNote: text(2000) });

/** One per line, empty lines dropped. */
export const linesOf = (v: unknown) => String(v ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

/**
 * The specification table is typed one row per line: `group | label | value`, or `label | value` for a row with no group.
 * Returns the rows, or the first line that has no `|` at all.
 */
export function parseSpecs(v: unknown): { specs: StoreSpec[]; badLine?: string } {
  const specs: StoreSpec[] = [];
  for (const line of linesOf(v)) {
    const parts = line.split('|').map((p) => p.trim());
    if (parts.length < 2) return { specs, badLine: line };
    const [group, label, value] = parts.length === 2 ? ['', parts[0], parts[1]] : [parts[0], parts[1], parts.slice(2).join(' | ')];
    if (!label || !value) return { specs, badLine: line };
    specs.push(group ? { group, label, value } : { label, value });
  }
  return { specs };
}
export const specsToText = (rows: StoreSpec[] | null | undefined) => (rows ?? []).map((r) => (r.group ? `${r.group} | ${r.label} | ${r.value}` : `${r.label} | ${r.value}`)).join('\n');
