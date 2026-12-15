// Reading the price sheet: amounts, dates, the .xlsx / .csv file itself and its rows.
// Pure (no server imports, no dependency): the import preview runs it in the browser, the server checks the result again.
import type { CURRENCIES } from '@/modules/orders/schema';
import { portValue } from './ports';

export type Cur = (typeof CURRENCIES)[number];
/** The most trips one import may publish. */
export const IMPORT_MAX = 300;
export type Money = { amount: string; cur: Cur };

/** One trip as the forms and the import send it. Amounts are "1234.00" or null, days are "YYYY-MM-DD". */
export type TripInput = {
  destPort: string; loadPort: string; carrier: string; departOn: string; arriveOn: string | null;
  price20: string | null; price20Cur: Cur; price40: string | null; price40Cur: Cur;
  acdFee: string | null; acdCur: Cur; truckingFee: string | null; truckingCur: Cur; portFee: string | null; portCur: Cur;
  note: string | null;
};
export const EMPTY_TRIP: TripInput = {
  destPort: '', loadPort: '', carrier: '', departOn: '', arriveOn: null, price20: null, price20Cur: 'USD', price40: null, price40Cur: 'USD',
  acdFee: null, acdCur: 'CNY', truckingFee: null, truckingCur: 'CNY', portFee: null, portCur: 'CNY', note: null,
};
export const MONEY_FIELDS = [['price20', 'price20Cur', 'USD'], ['price40', 'price40Cur', 'USD'], ['acdFee', 'acdCur', 'CNY'], ['truckingFee', 'truckingCur', 'CNY'], ['portFee', 'portCur', 'CNY']] as const;
export type MoneyField = (typeof MONEY_FIELDS)[number][0];
export type Problem = 'dest' | 'load' | 'carrier' | 'depart' | 'arrive' | 'arriveBefore' | 'price' | MoneyField;

const latin = (v: string) => v.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0)).replace(/٫/g, '.').replace(/[٬،]/g, ',');

const CUR_WORDS: [RegExp, Cur][] = [
  [/^(RMB|CNY|CNH|YUAN|¥|￥|元|人民币|يوان)$/, 'CNY'],
  [/^(USD|US\$|\$|US|美元|美金|دولار)$/, 'USD'],
  [/^(SAR|SR|ريال|ر\.?س\.?|里亚尔)$/, 'SAR'],
  [/^(SDG|جنيه|ج\.?س\.?|苏丹镑)$/, 'SDG'],
];

/** "1400RMB" → { amount: '1400.00', cur: 'CNY' }. A bare number takes `fallback`. Unreadable or empty → null. */
export function parseMoney(text: string | null | undefined, fallback: Cur = 'USD'): Money | null {
  const t = latin(String(text ?? '')).normalize('NFKC').toUpperCase().replace(/[\s,]/g, '');
  const m = /^(\D*?)(\d+(?:\.\d+)?)(\D*)$/.exec(t);
  if (!m || (m[1] && m[3])) return null;
  const word = m[1] || m[3];
  const cur = word ? CUR_WORDS.find(([re]) => re.test(word))?.[1] : fallback;
  const n = Number(m[2]);
  if (!cur || !Number.isFinite(n) || n >= 1e10) return null;
  return { amount: n.toFixed(2), cur };
}

// ---------------------------------------------------------------- dates
const pad = (n: number) => String(n).padStart(2, '0');
/** "YYYY-MM-DD" when the day exists (no 31 February), else null. */
function iso(y: number, m: number, d: number): string | null {
  const t = new Date(Date.UTC(y, m - 1, d));
  return y >= 2000 && y <= 2100 && t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? `${y}-${pad(m)}-${pad(d)}` : null;
}
/** A day moved by whole months (the 31st falls back to the month's last day). */
export function addMonths(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return `${first.getUTCFullYear()}-${pad(first.getUTCMonth() + 1)}-${pad(Math.min(d, last))}`;
}
export const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/**
 * A date of the sheet as "YYYY-MM-DD": "11月20号", "11月20日", "11/20", "2026-11-20", "2026年11月20日", "20/11/2026" or an Excel serial number.
 * A date written without a year takes the year that puts it between 3 months before `today` and 9 months after it.
 * With `notBefore` (the departure, for an arrival) a year-less date is the first such day on or after it: 12月30号 → 1月3号 is next year.
 */
export function parseDate(text: string | null | undefined, today: string, notBefore?: string | null): string | null {
  const t = latin(String(text ?? '')).normalize('NFKC').trim();
  if (!t) return null;
  let m: RegExpExecArray | null;
  if ((m = /^(\d{4})\s*[-/.年]\s*(\d{1,2})\s*[-/.月]\s*(\d{1,2})\s*[日号號]?(?:[T\s].*)?$/.exec(t))) return iso(+m[1], +m[2], +m[3]);
  if ((m = /^(\d{1,2})\s*[-/.]\s*(\d{1,2})\s*[-/.]\s*(\d{4})$/.exec(t))) return +m[1] > 12 ? iso(+m[3], +m[2], +m[1]) : iso(+m[3], +m[1], +m[2]); // day first only when it cannot be a month
  if (/^\d{5}(\.\d+)?$/.test(t)) { // Excel serial: days since 1899-12-30
    const n = Math.floor(Number(t));
    return n >= 36526 && n <= 73415 ? new Date(Date.UTC(1899, 11, 30) + n * 86_400_000).toISOString().slice(0, 10) : null;
  }
  m = /^(\d{1,2})\s*月\s*(\d{1,2})\s*[日号號]?$/.exec(t) ?? /^(\d{1,2})\s*[-/.]\s*(\d{1,2})$/.exec(t);
  if (!m) return null;
  const mo = +m[1], d = +m[2];
  if (notBefore) {
    const y = +notBefore.slice(0, 4);
    return [y, y + 1].map((x) => iso(x, mo, d)).find((x) => x && x >= notBefore) ?? null;
  }
  const from = addMonths(today, -3), to = addMonths(today, 9), y = +today.slice(0, 4);
  return [y - 1, y, y + 1].map((x) => iso(x, mo, d)).find((x) => x && x >= from && x < to) ?? null;
}

/** Days at sea, or null. */
export function transitDays(depart: string | null | undefined, arrive: string | null | undefined): number | null {
  if (!depart || !arrive) return null;
  const n = Math.round((Date.parse(`${arrive}T00:00:00Z`) - Date.parse(`${depart}T00:00:00Z`)) / 86_400_000);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export type TripStatus = 'hidden' | 'expired' | 'available';
/** `today` is the Saudi calendar day. A trip that sails today is still available. */
export const tripStatus = (t: { hidden: boolean; departOn: string }, today: string): TripStatus => (t.hidden ? 'hidden' : t.departOn < today ? 'expired' : 'available');

/** What is wrong with a trip before it can be saved. The server repeats this check with zod. */
export function checkTrip(t: TripInput): Problem[] {
  const p: Problem[] = [];
  if (!t.destPort.trim()) p.push('dest');
  if (!t.loadPort.trim()) p.push('load');
  if (!t.carrier.trim()) p.push('carrier');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t.departOn)) p.push('depart');
  if (t.arriveOn && !/^\d{4}-\d{2}-\d{2}$/.test(t.arriveOn)) p.push('arrive');
  else if (t.arriveOn && t.departOn && t.arriveOn < t.departOn) p.push('arriveBefore');
  if (!(Number(t.price20) > 0) && !(Number(t.price40) > 0)) p.push('price');
  return p;
}

/** A trip from a form (the row editor, the add row, a fixed import row). Money fields accept "6700" or "6700USD". */
export function tripFromForm(fd: FormData): { trip: TripInput; problems: Problem[] } {
  const s = (k: string) => { const v = fd.get(k); return typeof v === 'string' ? latin(v).trim() : ''; };
  const trip: TripInput = {
    destPort: portValue(s('destPort')), loadPort: portValue(s('loadPort')), carrier: s('carrier').toUpperCase(), departOn: s('departOn'), arriveOn: s('arriveOn') || null,
    price20: null, price20Cur: 'USD', price40: null, price40Cur: 'USD', acdFee: null, acdCur: 'CNY', truckingFee: null, truckingCur: 'CNY', portFee: null, portCur: 'CNY',
    note: s('note') || null,
  };
  const bad: Problem[] = [];
  for (const [f, c, def] of MONEY_FIELDS) {
    const cur = CUR_WORDS.find(([re]) => re.test(s(c)))?.[1] ?? def;
    trip[c] = cur;
    if (!s(f)) continue;
    const m = parseMoney(s(f), cur);
    if (!m) bad.push(f); else { trip[f] = m.amount; trip[c] = m.cur; }
  }
  return { trip, problems: [...checkTrip(trip), ...bad] };
}

// ---------------------------------------------------------------- the file
const u16 = (b: Uint8Array, o: number) => b[o] | (b[o + 1] << 8);
const u32 = (b: Uint8Array, o: number) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** The entries of a zip, read from its central directory. Stored entries pass through, deflated ones are inflated on demand. */
function zipEntries(b: Uint8Array): Map<string, () => Promise<Uint8Array>> {
  let end = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 22 - 65535); i--) if (u32(b, i) === 0x06054b50) { end = i; break; }
  if (end < 0) throw new Error('zip');
  const out = new Map<string, () => Promise<Uint8Array>>();
  const dec = new TextDecoder();
  let o = u32(b, end + 16);
  for (let n = u16(b, end + 10); n > 0 && o + 46 <= b.length && u32(b, o) === 0x02014b50; n--) {
    const method = u16(b, o + 10), size = u32(b, o + 20), nameLen = u16(b, o + 28), local = u32(b, o + 42);
    const name = dec.decode(b.subarray(o + 46, o + 46 + nameLen));
    out.set(name, async () => {
      if (u32(b, local) !== 0x04034b50) throw new Error('zip');
      const start = local + 30 + u16(b, local + 26) + u16(b, local + 28);
      const raw = b.subarray(start, start + size);
      if (method === 0) return raw;
      if (method !== 8) throw new Error('zip');
      return inflateRaw(raw);
    });
    o += 46 + nameLen + u16(b, o + 30) + u16(b, o + 32);
  }
  return out;
}

const xmlText = (v: string) => v.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
/** The text of a string item: every <t> run joined, phonetic hints (<rPh>) left out. */
const runs = (xml: string) => [...xml.replace(/<(?:\w+:)?rPh\b[\s\S]*?<\/(?:\w+:)?rPh>/g, '').matchAll(/<(?:\w+:)?t\b[^>]*>([\s\S]*?)<\/(?:\w+:)?t>/g)].map((m) => xmlText(m[1])).join('');
const attr = (tag: string, name: string) => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
const colIndex = (ref: string) => [...ref.replace(/[^A-Z]/gi, '').toUpperCase()].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

function csvRows(text: string): string[][] {
  const t = text.replace(/^﻿/, '');
  const head = t.slice(0, t.search(/\r?\n/) < 0 ? t.length : t.search(/\r?\n/));
  const sep = [',', ';', '\t'].map((c) => [c, head.split(c).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (quoted) { if (c === '"' && t[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') quoted = false; else cell += c; }
    else if (c === '"' && !cell) quoted = true;
    else if (c === sep) { row.push(cell.trim()); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; row.push(cell.trim()); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell.trim()); rows.push(row); }
  return rows;
}

/**
 * The first worksheet of an .xlsx file as rows of cell text (shared strings, inline strings and numbers; an empty cell keeps
 * its column, an empty row keeps its place). A file that is not a zip is read as .csv (UTF-8, else GB18030).
 */
export async function readXlsx(file: ArrayBuffer): Promise<string[][]> {
  const b = new Uint8Array(file);
  if (!(b[0] === 0x50 && b[1] === 0x4b)) {
    let text: string;
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { text = new TextDecoder('gb18030').decode(b); }
    return csvRows(text);
  }
  const zip = zipEntries(b);
  const read = async (name: string) => { const f = zip.get(name); return f ? new TextDecoder().decode(await f()) : null; };

  // first sheet of the workbook, by its relationship; else the lowest sheetN.xml
  let path: string | null = null;
  const wb = await read('xl/workbook.xml'), rels = await read('xl/_rels/workbook.xml.rels');
  const first = wb && /<(?:\w+:)?sheet\b[^>]*>/.exec(wb)?.[0];
  const rid = first ? attr(first, 'r:id') ?? attr(first, 'id') : undefined;
  if (rid && rels) {
    const rel = [...rels.matchAll(/<Relationship\b[^>]*>/g)].map((m) => m[0]).find((r) => attr(r, 'Id') === rid);
    const target = rel && attr(rel, 'Target');
    if (target) path = target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`;
  }
  if (!path || !zip.has(path)) path = [...zip.keys()].filter((k) => /^xl\/worksheets\/[^/]+\.xml$/.test(k)).sort((a, c) => a.length - c.length || a.localeCompare(c))[0] ?? null;
  const sheet = path && (await read(path));
  if (!sheet) throw new Error('sheet');

  const sst = await read('xl/sharedStrings.xml');
  const shared = sst ? [...sst.matchAll(/<(?:\w+:)?si\b[^>]*?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?si>)/g)].map((m) => runs(m[1] ?? '')) : [];

  const rows: string[][] = [];
  let r = 0;
  for (const rm of sheet.matchAll(/<(?:\w+:)?row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?row>)/g)) {
    const at = Number(attr(` ${rm[1]}`, 'r'));
    r = at > 0 ? at : r + 1;
    const cells: string[] = [];
    let c = -1;
    for (const cm of (rm[2] ?? '').matchAll(/<(?:\w+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
      const ref = attr(` ${cm[1]}`, 'r'), type = attr(` ${cm[1]}`, 't'), body = cm[2] ?? '';
      c = ref ? colIndex(ref) : c + 1;
      const v = /<(?:\w+:)?v\b[^>]*>([\s\S]*?)<\/(?:\w+:)?v>/.exec(body)?.[1];
      const text = type === 's' ? shared[Number(v)] ?? '' : type === 'inlineStr' ? runs(body) : v == null ? '' : xmlText(v);
      if (c >= 0 && c < 200) cells[c] = text.trim();
    }
    if (r <= 5000) rows[r - 1] = Array.from(cells, (x) => x ?? '');
  }
  return Array.from(rows, (x) => x ?? []);
}

// ---------------------------------------------------------------- rows → trips
type Col = 'dest' | 'acd' | 'depart' | 'arrive' | 'carrier' | 'trucking' | 'portFee' | 'p20' | 'p40' | 'load';
/** The sheet's own order, columns A to J: used when the header is missing or a column has no known title. */
const POSITIONS: Col[] = ['dest', 'acd', 'depart', 'arrive', 'carrier', 'trucking', 'portFee', 'p20', 'p40', 'load'];
/** Header keywords in Arabic, Chinese and English. The first match wins, so the specific titles come before the general ones. */
const HEADERS: [Col, RegExp][] = [
  ['acd', /acd/],
  ['p20', /20/],
  ['p40', /40/],
  ['arrive', /تاريخ الوصول|موعد الوصول|到港|抵港|到达|\beta\b|arriv\w*\s*(date|time|on)|^arrival$/],
  ['depart', /مغادر|الإبحار|الابحار|开船|开航|离港|\betd\b|depart|sailing/],
  ['trucking', /شاحن|النقل|拖车|陆运|truck|haulage|drayage/],
  ['portFee', /رسوم المينا|رسوم الموانئ|港杂|港口|码头|port\s*(fee|charge)|local\s*charge|\bthc\b/],
  ['carrier', /شركة الشحن|شركة الملاحة|الخط الملاحي|الناقل|船公司|船东|承运|carrier|shipping\s*(line|company)|\bline\b/],
  ['dest', /ميناء الوصول|الوجهة|وجهة|目的|卸货|destination|discharg|\bpod\b|arriv/],
  ['load', /ميناء الشحن|ميناء التحميل|التحميل|起运|起始|始发|装货|装运|loading|\bpol\b|origin/],
];
const headerOf = (cell: string): Col | null => { const t = cell.toLowerCase().normalize('NFKC').replace(/\s+/g, ' ').trim(); return t ? HEADERS.find(([, re]) => re.test(t))?.[0] ?? null : null; };

export type MappedRow = { line: number; trip: TripInput; problems: Problem[]; raw: string[] };

/**
 * Sheet rows → trips, each with what is wrong with it (missing price, unreadable date...). Columns are found by their
 * header titles; a column whose title is not recognised falls back to its place in the original sheet (A to J).
 * Prices without a currency are US dollars, fees without one are yuan.
 */
export function mapRows(rows: string[][], today: string): { rows: MappedRow[]; headerLine: number | null } {
  let headerAt = -1;
  let cols = new Map<Col, number>();
  for (let i = 0; i < Math.min(rows.length, 20); i++) {
    const found = new Map<Col, number>();
    (rows[i] ?? []).forEach((cell, c) => { const h = headerOf(cell); if (h && !found.has(h)) found.set(h, c); });
    if (found.size >= 3 && found.size > cols.size) { headerAt = i; cols = found; }
  }
  const taken = new Set(cols.values());
  POSITIONS.forEach((col, c) => { if (!cols.has(col) && !taken.has(c)) cols.set(col, c); });

  const out: MappedRow[] = [];
  for (let i = headerAt + 1; i < rows.length; i++) {
    const raw = rows[i] ?? [];
    const cell = (col: Col) => { const c = cols.get(col); return c == null ? '' : (raw[c] ?? '').trim(); };
    if (!raw.some((x) => x && x.trim())) continue;
    const problems: Problem[] = [];
    const departOn = parseDate(cell('depart'), today);
    const arriveOn = parseDate(cell('arrive'), today, departOn);
    const money = (col: Col, f: MoneyField, def: Cur) => { const m = parseMoney(cell(col), def); if (!m && cell(col)) problems.push(f); return m; };
    const p20 = money('p20', 'price20', 'USD'), p40 = money('p40', 'price40', 'USD');
    const acd = money('acd', 'acdFee', 'CNY'), truck = money('trucking', 'truckingFee', 'CNY'), port = money('portFee', 'portFee', 'CNY');
    // a title or a note line above or below the table, not a trip
    if (!departOn && !p20 && !p40 && !problems.length) continue;
    const trip: TripInput = {
      destPort: portValue(cell('dest')), loadPort: portValue(cell('load')), carrier: cell('carrier').toUpperCase(),
      departOn: departOn ?? '', arriveOn,
      price20: p20?.amount ?? null, price20Cur: p20?.cur ?? 'USD', price40: p40?.amount ?? null, price40Cur: p40?.cur ?? 'USD',
      acdFee: acd?.amount ?? null, acdCur: acd?.cur ?? 'CNY', truckingFee: truck?.amount ?? null, truckingCur: truck?.cur ?? 'CNY', portFee: port?.amount ?? null, portCur: port?.cur ?? 'CNY',
      note: null,
    };
    if (!arriveOn && cell('arrive')) problems.push('arrive');
    out.push({ line: i + 1, trip, problems: [...new Set([...checkTrip(trip), ...problems])], raw });
  }
  return { rows: out, headerLine: headerAt >= 0 ? headerAt + 1 : null };
}
