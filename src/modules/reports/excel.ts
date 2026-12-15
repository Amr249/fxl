// Excel files without a library: SpreadsheetML 2003 (one XML document that Excel, LibreOffice and Numbers open).
// Serve the text as `application/vnd.ms-excel` with a `.xls` name.

export type Sheet = { name: string; rows: (string | number | null)[][]; rtl?: boolean };

// Characters XML 1.0 does not allow (control characters other than tab, line feed and carriage return).
const BAD = new RegExp('[\\u0000-\\u0008\\u000B\\u000C\\u000E-\\u001F\\uFFFE\\uFFFF]', 'g');
const esc = (v: string) => v.replace(BAD, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/\r?\n/g, '&#10;');

/** Sheet names: at most 31 characters, none of : \ / ? * [ ], and no two alike. */
function sheetNames(names: string[]) {
  const used = new Set<string>();
  return names.map((raw, i) => {
    const base = raw.replace(/[:\\/?*[\]]/g, ' ').trim().slice(0, 31) || `Sheet${i + 1}`;
    let name = base;
    for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base.slice(0, 31 - String(n).length - 1)} ${n}`;
    used.add(name.toLowerCase());
    return name;
  });
}

function cell(v: string | number | null, head: boolean) {
  if (v === null || v === '') return '<Cell/>';
  if (typeof v === 'number' && Number.isFinite(v)) return `<Cell${Number.isInteger(v) ? '' : ' ss:StyleID="money"'}><Data ss:Type="Number">${v}</Data></Cell>`;
  return `<Cell${head ? ' ss:StyleID="head"' : ''}><Data ss:Type="String">${esc(String(v))}</Data></Cell>`;
}

/**
 * Builds a workbook with one worksheet per item. The first row of each sheet is its heading row (bold).
 * Numbers are written as Number cells (two decimals when not whole); `rtl` lays the sheet out right to left.
 */
export function workbook(sheets: Sheet[]): string {
  const names = sheetNames(sheets.map((s) => s.name));
  const body = sheets.map((s, i) => {
    const cols = s.rows.reduce((m, r) => Math.max(m, r.length), 0);
    return [
      `<Worksheet ss:Name="${esc(names[i])}"${s.rtl ? ' ss:RightToLeft="1"' : ''}>`,
      '<Table>',
      '<Column ss:Width="130"/>'.repeat(cols),
      ...s.rows.map((r, n) => `<Row>${r.map((v) => cell(v, n === 0)).join('')}</Row>`),
      '</Table>',
      `<WorksheetOptions xmlns="urn:schemas-microsoft-com:office:excel">${s.rtl ? '<DisplayRightToLeft/>' : ''}<FreezePanes/><FrozenNoSplit/><SplitHorizontal>1</SplitHorizontal><TopRowBottomPane>1</TopRowBottomPane><ActivePane>2</ActivePane></WorksheetOptions>`,
      '</Worksheet>',
    ].join('\n');
  });
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<?mso-application progid="Excel.Sheet"?>',
    '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">',
    '<Styles>',
    '<Style ss:ID="Default" ss:Name="Normal"><Alignment ss:Vertical="Center"/></Style>',
    '<Style ss:ID="head"><Font ss:Bold="1"/></Style>',
    '<Style ss:ID="money"><NumberFormat ss:Format="#,##0.00"/></Style>',
    '</Styles>',
    ...body,
    '</Workbook>',
  ].join('\n');
}
