import { ilike, or, sql, type AnyColumn, type SQL } from 'drizzle-orm';
import { fold } from './search';

type Col = AnyColumn | SQL;

/** `%text%` for LIKE / ILIKE with the wildcard characters of the text escaped. */
export const likeOf = (q: string) => `%${q.replace(/[%_\\]/g, (m) => '\\' + m)}%`;

/** A text column compared without caring which alef / ya / ta-marbuta was typed (the same folding as ./search, minus tashkeel). */
const folded = (c: Col) => sql`translate(lower(${c}::text), 'أإآٱىةؤئ', 'اااايهوي')`;

/**
 * WHERE part for a search box: `q` found in any of the columns (case ignored, Arabic letter variants treated as one).
 * `phone`: columns holding phone numbers; 4 or more typed digits match them without the leading zero or the spaces.
 * Returns undefined when there is nothing to search, so it can go straight into and(...). Use the same condition
 * for the rows and for the count.
 */
export function qWhere(q: string | undefined, cols: Col[], opts: { phone?: Col[] } = {}): SQL | undefined {
  if (!q) return undefined;
  const like = likeOf(q);
  const flike = likeOf(fold(q));
  const digits = q.replace(/\D/g, '').replace(/^0+/, '');
  const phones = /^[\d+\-()\s]+$/.test(q) && digits.length >= 4 ? (opts.phone ?? []).map((c) => sql`regexp_replace(${c}::text, '\\D', '', 'g') like ${`%${digits}%`}`) : [];
  return or(...cols.flatMap((c) => (flike === like.toLowerCase() ? [ilike(c as AnyColumn, like)] : [ilike(c as AnyColumn, like), sql`${folded(c)} like ${flike}`])), ...phones);
}
