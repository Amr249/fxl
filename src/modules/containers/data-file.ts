import 'server-only';
import { cityName, fmtDate } from '@/lib/format';
import { stageLabels } from '@/modules/shipments/statuses';
import { containersDict } from './i18n';
import type { ContainerRow, LoadRow } from './repo';
import { capacityOf, shares, spaceLeft } from './rules';
import { fmtDay, loadTotals } from './ui';

// The container's data file (printed page and Excel): its details, the room left and the loading list. No money in it.

const n = (v: number | null, digits = 3) => (v == null ? '' : v.toLocaleString('en-US', { maximumFractionDigits: digits }));

/** Label / value pairs of the container; empty values are left out. */
export async function containerFacts(c: ContainerRow, rows: LoadRow[], locale: string): Promise<[string, string][]> {
  const d = containersDict(locale);
  const stages = await stageLabels(locale);
  const t = loadTotals(rows, c.type);
  const left = spaceLeft(c.type, t.cbm ?? 0);
  const facts: [string, string | null][] = [
    [d.type, d.types[c.type] ?? c.type], [d.status, stages[c.status] ?? c.status], [d.carrier, c.carrier], [d.voyage, c.voyage],
    [d.loadingPort, c.loadingPortId ? cityName({ nameAr: c.loadingAr, nameEn: c.loadingEn }, locale) : null],
    [d.arrivalPort, c.arrivalPortId ? cityName({ nameAr: c.arrivalAr, nameEn: c.arrivalEn }, locale) : null],
    [d.prepDeadline, c.prepDeadlineOn ? fmtDay(c.prepDeadlineOn, locale) : null],
    [d.departure, c.departureOn ? fmtDay(c.departureOn, locale) : null],
    [d.eta, c.etaOn ? fmtDay(c.etaOn, locale) : null],
    [d.shipments, String(rows.length)],
    [d.capacity, `${capacityOf(c.type)} ${d.cbm}`], [d.loaded, `${n(t.cbm ?? 0)} ${d.cbm}`],
    [left < 0 ? d.over : d.left, `${n(Math.abs(left))} ${d.cbm}`],
    [d.issued, fmtDate(new Date(), locale)],
  ];
  return facts.filter((f): f is [string, string] => !!f[1]);
}

/** A cell for Excel: quoted, and text that looks like a formula is kept as text. */
const cell = (v: string | number | null) => {
  if (typeof v === 'number') return String(v);
  const s = v ?? '';
  return `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
};

/** The file as CSV; the leading BOM makes Excel read the Arabic text correctly. */
export async function containerCsv(c: ContainerRow, rows: LoadRow[], locale: string) {
  const d = containersDict(locale);
  const t = loadTotals(rows, c.type);
  const share = shares(rows.map((r) => r.cbm));
  const lines: (string | number | null)[][] = [
    [d.dataFile, c.number], ...(await containerFacts(c, rows, locale)), ...(c.note ? [[d.note, c.note]] : []), [],
    [d.customer, d.account, d.tracking, d.order, d.cartons, `${d.weight} (${d.kg})`, `${d.volume} (${d.cbm})`, `${d.share} %`],
    ...rows.map((r, i) => [r.customer, r.accountCode, r.trackingNo, r.orderNo, r.cartons, r.weightKg, r.cbm, share[i]]),
    [d.total, '', '', '', t.cartons, t.weightKg, t.cbm, t.cbm ? 100 : null],
  ];
  return '\uFEFF' + lines.map((l) => l.map(cell).join(',')).join('\r\n');
}
