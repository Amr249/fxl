/** Paging shared by every table and list: 20 rows a page, the page number in the address (?page=). */
export const PAGE_SIZE = 20;

/** The page number from the address: a whole number from 1 up; anything else is page 1. */
export function pageNo(v: string | string[] | undefined) {
  return Math.min(100_000, Math.max(1, Number.parseInt((Array.isArray(v) ? v[0] : v) ?? '1', 10) || 1));
}

/** Last page for a total (at least 1). */
export const lastPage = (total: number, size = PAGE_SIZE) => Math.max(1, Math.ceil(total / size));

/**
 * One page of a list that is already in memory (a small computed list). A page past the end becomes the last page.
 * `before` are the rows of the earlier pages, for a running balance carried from page to page.
 */
export function pageSlice<T>(all: readonly T[], page: number, size = PAGE_SIZE) {
  const total = all.length;
  const p = Math.min(Math.max(1, page), lastPage(total, size));
  const start = (p - 1) * size;
  return { rows: all.slice(start, start + size), before: all.slice(0, start), total, page: p, start };
}

/**
 * Builds the link of page p: keeps the given filters, leaves out empty ones and page 1.
 * `key` is the address parameter ("page", or another name for a second list on the same page).
 */
export function pageHref(base: string, params: Record<string, string | number | null | undefined | false> = {}, key = 'page') {
  return (p: number) => {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (k !== key && v !== undefined && v !== null && v !== false && v !== '') u.set(k, String(v));
    if (p > 1) u.set(key, String(p));
    const s = u.toString();
    return s ? `${base}?${s}` : base;
  };
}
