/**
 * Search shared by every list. The words typed (?q=) are looked for in the whole data set, never only in the page shown.
 * This file has no database code, so client components can use it too; the SQL side is in ./search-sql.
 */

/** The search text from the address: trimmed, at most 80 characters; undefined when empty. */
export function searchQ(v: string | string[] | undefined) {
  return (Array.isArray(v) ? v[0] : v)?.trim().slice(0, 80) || undefined;
}

/**
 * Text as it is compared: lower case, Arabic without tashkeel or tatweel, and with the letters people type
 * interchangeably made one (أ إ آ ٱ → ا, ى → ي, ة → ه, ؤ → و, ئ → ي).
 */
export function fold(v: unknown) {
  return String(v ?? '').toLowerCase()
    .replace(/[ً-ٰٟـ]/g, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي');
}

/**
 * True when every word of `q` is found in the fields (any field, any order). A run of 4 or more digits also matches
 * a phone number written with spaces, a plus sign or a leading zero. An empty `q` matches everything.
 */
export function matches(q: string | undefined, ...fields: unknown[]) {
  const words = fold(q).split(/\s+/).filter(Boolean).slice(0, 8);
  if (!words.length) return true;
  const hay = fold(fields.flat(3).filter((x) => x !== null && x !== undefined && x !== '').join(' \n '));
  const hayDigits = hay.replace(/\D/g, '');
  return words.every((w) => {
    if (hay.includes(w)) return true;
    const d = w.replace(/\D/g, '').replace(/^0+/, '');
    return d.length >= 4 && /^[\d+\-()\s]+$/.test(w) && hayDigits.includes(d);
  });
}

/** Keeps the rows that match `q`; `fields(row)` lists what is searched. An in-memory list is filtered with this BEFORE it is cut into pages. */
export function searchRows<T>(rows: readonly T[], q: string | undefined, fields: (row: T) => unknown[]): T[] {
  return q ? rows.filter((r) => matches(q, ...fields(r))) : [...rows];
}
