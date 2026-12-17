// The text of an Excel (.xlsx) or Word (.docx) file, for a model to read. Both are zip archives of XML; this reads the
// zip's central directory and inflates only the parts needed, with the platform's DecompressionStream (Workers and Node).
// Old binary .xls and .doc files are not read (null).

type Entry = { name: string; method: number; size: number; offset: number };

function entries(b: Uint8Array): Entry[] | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  // end of central directory: signature 0x06054b50, within the last 64 KiB
  let eocd = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65_557); i--) if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) return null;
  const count = v.getUint16(eocd + 10, true);
  let p = v.getUint32(eocd + 16, true);
  const out: Entry[] = [];
  const dec = new TextDecoder();
  for (let n = 0; n < count && p + 46 <= b.length; n++) {
    if (v.getUint32(p, true) !== 0x02014b50) return null;
    const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true);
    const nameLen = v.getUint16(p + 28, true), extraLen = v.getUint16(p + 30, true), commentLen = v.getUint16(p + 32, true);
    const offset = v.getUint32(p + 42, true);
    out.push({ name: dec.decode(b.subarray(p + 46, p + 46 + nameLen)), method, size, offset });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

async function read(b: Uint8Array, e: Entry): Promise<string> {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const start = e.offset + 30 + v.getUint16(e.offset + 26, true) + v.getUint16(e.offset + 28, true);
  const raw = b.subarray(start, start + e.size);
  if (e.method === 0) return new TextDecoder().decode(raw);
  if (e.method !== 8) return '';
  const stream = new Blob([raw.slice()]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new TextDecoder().decode(await new Response(stream).arrayBuffer());
}

const unescape = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&amp;/g, '&');
const textOf = (xml: string) => unescape([...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => m[1]).join(''));

/** Column letters of a cell reference ("C12" → 2). */
const col = (ref: string) => [...(ref.match(/^[A-Z]+/)?.[0] ?? 'A')].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;

async function xlsx(b: Uint8Array, list: Entry[], max: number): Promise<string> {
  const get = (name: string) => list.find((e) => e.name === name);
  const shared: string[] = [];
  const ss = get('xl/sharedStrings.xml');
  if (ss) for (const m of (await read(b, ss)).matchAll(/<si>([\s\S]*?)<\/si>/g)) shared.push(textOf(m[1]));
  const wb = get('xl/workbook.xml') ? await read(b, get('xl/workbook.xml')!) : '';
  const names = [...wb.matchAll(/<sheet\b[^>]*\bname="([^"]*)"/g)].map((m) => unescape(m[1]));
  const sheets = list.filter((e) => /^xl\/worksheets\/sheet\d+\.xml$/.test(e.name)).sort((p, q) => Number(p.name.match(/\d+/)![0]) - Number(q.name.match(/\d+/)![0]));
  let out = '';
  for (const [i, sh] of sheets.entries()) {
    out += `## Sheet: ${names[i] ?? `Sheet${i + 1}`}\n`;
    const xml = await read(b, sh);
    for (const row of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
      const cells: string[] = [];
      for (const c of row[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const attrs = c[1], body = c[2] ?? '';
        const ref = attrs.match(/\br="([A-Z]+)\d+"/)?.[1] ?? '';
        const type = attrs.match(/\bt="(\w+)"/)?.[1];
        const val = body.match(/<v>([\s\S]*?)<\/v>/)?.[1];
        const text = type === 's' ? shared[Number(val)] ?? '' : type === 'inlineStr' ? textOf(body) : val !== undefined ? unescape(val) : '';
        const at = ref ? col(ref) : cells.length;
        while (cells.length < at) cells.push('');
        cells[at] = text.replace(/\s+/g, ' ').trim();
      }
      while (cells.length && !cells[cells.length - 1]) cells.pop();
      if (cells.length) out += `${cells.join('\t')}\n`;
      if (out.length > max) return `${out.slice(0, max)}\n[…cut]`;
    }
    out += '\n';
  }
  return out;
}

async function docx(b: Uint8Array, list: Entry[], max: number): Promise<string> {
  const doc = list.find((e) => e.name === 'word/document.xml');
  if (!doc) return '';
  const xml = await read(b, doc);
  const paras = [...xml.matchAll(/<w:p\b[\s\S]*?<\/w:p>/g)].map((p) => {
    // a table cell ends with a tab, so rows keep their columns
    const t = p[0].replace(/<w:tab\/>/g, '<w:t>\t</w:t>');
    return unescape([...t.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g)].map((m) => m[1]).join(''));
  });
  const out = paras.filter((p) => p.trim()).join('\n');
  return out.length > max ? `${out.slice(0, max)}\n[…cut]` : out;
}

/** The text of an .xlsx or .docx file, or null if it is not one or cannot be read. */
export async function officeText(bytes: Uint8Array, kind: 'xlsx' | 'docx', max = 60_000): Promise<string | null> {
  try {
    const list = entries(bytes);
    if (!list) return null;
    const t = kind === 'xlsx' ? await xlsx(bytes, list, max) : await docx(bytes, list, max);
    return t.trim() ? t : null;
  } catch {
    return null;
  }
}
