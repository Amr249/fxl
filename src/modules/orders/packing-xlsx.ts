import 'server-only';
import template from './packing-xlsx-template.json';

// The packing list of an order (typed in the portal's tool by the customer or staff) written into FXL's own Excel
// template (public/templates/fxl-packing-list-v2.xlsx), so staff can download it, check it and send it on.
// packing-xlsx-template.json holds that template's parts unzipped; regenerate it if the template changes.
// One sheet row per item; a carton row with several items shows its carton numbers on its first item only.
// Product pictures are not embedded (column O stays empty).

export type PackingForXlsx = {
  invoiceNo: string | null; invoiceDate: Date | null; shipper: string | null; consignee: string | null; consigneeVat: string | null;
  cartons: { cartons: number; grossKg: string | null; lCm: string | null; wCm: string | null; hCm: string | null;
    items: { name: string; hsCode: string | null; qty: number; unitPriceCny: string | null }[] }[];
};
export type ConsigneeForXlsx = { name: string; company: string | null; phone: string; destination: string };

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const num = (v: string | number | null | undefined) => (v == null || v === '' ? null : Number(v));
const r3 = (n: number) => Math.round(n * 1000) / 1000;
const r2 = (n: number) => Math.round(n * 100) / 100;

/** A cell with the template's style: text (inline string), number, or empty. */
function cell(ref: string, style: string, v: string | number | null | undefined) {
  if (v == null || v === '') return `<c r="${ref}" s="${style}"/>`;
  if (typeof v === 'number') return `<c r="${ref}" s="${style}"><v>${v}</v></c>`;
  return `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
}

/** Sets the value of one existing cell of the template, keeping its style. */
function setCell(xml: string, ref: string, v: string | number | null) {
  return xml.replace(new RegExp(`<c r="${ref}" s="(\\d+)"[^>]*?(?:/>|>[\\s\\S]*?</c>)`), (_m, s: string) => cell(ref, s, v));
}

const shiftRow = (ref: string, by: number, from: number) => ref.replace(/([A-Z]+)(\d+)/g, (_m, c: string, r: string) => `${c}${Number(r) >= from ? Number(r) + by : Number(r)}`);

function sheet(p: PackingForXlsx, to: ConsigneeForXlsx): string {
  let x = (template as Record<string, string>)['xl/worksheets/sheet1.xml'];
  x = setCell(x, 'B5', p.invoiceNo);
  x = setCell(x, 'I5', p.invoiceDate ? p.invoiceDate.toISOString().slice(0, 10) : null);
  x = setCell(x, 'B7', p.consignee || to.company || to.name);
  x = setCell(x, 'B8', to.destination);
  x = setCell(x, 'B9', p.consigneeVat);
  x = setCell(x, 'B10', to.phone);
  x = setCell(x, 'I7', p.shipper);
  x = setCell(x, 'I9', 'China / الصين / 中国');

  // the data rows replace the template's one empty row 12; the rows below move down
  const styles = Object.fromEntries([...x.match(/<row r="12"[^>]*>([\s\S]*?)<\/row>/)![1].matchAll(/<c r="([A-Z]+)12" s="(\d+)"/g)].map((m) => [m[1], m[2]]));
  const rowOpen = x.match(/<row r="12"([^>]*)>/)![1];
  const rows: string[] = [];
  let pcs = 0, ctns = 0, cbm = 0, gw = 0, amount = 0, line = 0;
  p.cartons.forEach((c, ci) => {
    const lineCbm = r3(((num(c.lCm) ?? 0) * (num(c.wCm) ?? 0) * (num(c.hCm) ?? 0) / 1_000_000) * c.cartons);
    const lineKg = r2((num(c.grossKg) ?? 0) * c.cartons);
    ctns += c.cartons; cbm += lineCbm; gw += lineKg;
    const items = c.items.length ? c.items : [{ name: '', hsCode: null, qty: 0, unitPriceCny: null }];
    items.forEach((it, ii) => {
      const r = 12 + line++;
      const q = it.qty * c.cartons, price = num(it.unitPriceCny), total = price == null ? null : r2(price * q);
      pcs += q; amount += total ?? 0;
      const first = ii === 0;
      const v: Record<string, string | number | null> = {
        A: first ? ci + 1 : null, B: it.hsCode, C: it.name, D: q || null, E: first ? c.cartons : null,
        F: first ? num(c.lCm) : null, G: first ? num(c.wCm) : null, H: first ? num(c.hCm) : null, I: first ? lineCbm : null,
        J: null, K: first ? lineKg : null, L: price, M: total, N: null, O: null,
      };
      rows.push(`<row r="${r}"${rowOpen.replace(/ r="12"/, '')}>${'ABCDEFGHIJKLMNO'.split('').map((k) => cell(`${k}${r}`, styles[k] ?? '0', v[k])).join('')}</row>`);
    });
  });
  const by = Math.max(rows.length, 1) - 1;
  if (!rows.length) rows.push(x.match(/<row r="12"[\s\S]*?<\/row>/)![0]);

  const head = x.slice(0, x.indexOf('<row r="12"'));
  const tail = x.slice(x.indexOf('</row>', x.indexOf('<row r="12"')) + 6)
    .replace(/<row r="(\d+)"/g, (_m, r: string) => `<row r="${Number(r) + by}"`)
    .replace(/<c r="([A-Z]+)(\d+)"/g, (_m, c: string, r: string) => `<c r="${c}${Number(r) + by}"`);
  x = head + rows.join('') + tail;
  // totals row (13 in the template)
  const t = 13 + by;
  x = setCell(x, `D${t}`, pcs);
  x = setCell(x, `E${t}`, ctns);
  x = setCell(x, `F${t}`, r3(cbm));
  x = setCell(x, `J${t}`, null);
  x = setCell(x, `K${t}`, r2(gw));
  x = setCell(x, `M${t}`, r2(amount));
  x = x.replace(/<mergeCell ref="([^"]+)"\/>/g, (_m, ref: string) => `<mergeCell ref="${shiftRow(ref, by, 13)}"/>`)
    .replace(/<conditionalFormatting sqref="([^"]+)"/, (_m, ref: string) => `<conditionalFormatting sqref="L12:M${12 + by} ${shiftRow(ref.split(' ').slice(1).join(' '), by, 13)}"`)
    .replace(/<dimension ref="A1:AC(\d+)"\/>/, (_m, r: string) => `<dimension ref="A1:AC${Number(r) + by}"/>`);
  return x;
}

// ---- a minimal zip writer (stored, no compression): enough for an .xlsx of a few dozen KB ----
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(b: Uint8Array) { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

function zip(files: [string, Uint8Array][]): Uint8Array {
  const enc = new TextEncoder();
  const local: Uint8Array[] = [], central: Uint8Array[] = [];
  let offset = 0;
  for (const [name, data] of files) {
    const n = enc.encode(name), crc = crc32(data);
    const h = new Uint8Array(30 + n.length), v = new DataView(h.buffer);
    v.setUint32(0, 0x04034b50, true); v.setUint16(4, 20, true); v.setUint16(6, 0x0800, true); v.setUint16(8, 0, true);
    v.setUint32(14, crc, true); v.setUint32(18, data.length, true); v.setUint32(22, data.length, true); v.setUint16(26, n.length, true);
    h.set(n, 30);
    const cd = new Uint8Array(46 + n.length), w = new DataView(cd.buffer);
    w.setUint32(0, 0x02014b50, true); w.setUint16(4, 20, true); w.setUint16(6, 20, true); w.setUint16(8, 0x0800, true);
    w.setUint32(16, crc, true); w.setUint32(20, data.length, true); w.setUint32(24, data.length, true); w.setUint16(28, n.length, true);
    w.setUint32(42, offset, true); cd.set(n, 46);
    local.push(h, data); central.push(cd);
    offset += h.length + data.length;
  }
  const size = central.reduce((a, b) => a + b.length, 0);
  const end = new Uint8Array(22), e = new DataView(end.buffer);
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true);
  e.setUint32(12, size, true); e.setUint32(16, offset, true);
  const out = new Uint8Array(offset + size + 22);
  let p = 0;
  for (const part of [...local, ...central, end]) { out.set(part, p); p += part.length; }
  return out;
}

/** The .xlsx file's bytes. */
export function packingXlsx(p: PackingForXlsx, to: ConsigneeForXlsx): Uint8Array {
  const enc = new TextEncoder();
  const parts = template as Record<string, string>;
  // [Content_Types].xml first, as Excel writes it
  const names = ['[Content_Types].xml', ...Object.keys(parts).filter((n) => n !== '[Content_Types].xml')];
  return zip(names.map((n) => [n, enc.encode(n === 'xl/worksheets/sheet1.xml' ? sheet(p, to) : parts[n])]));
}
