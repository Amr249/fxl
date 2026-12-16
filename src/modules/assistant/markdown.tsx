// Small safe markdown renderer for assistant answers. It builds React elements only (no raw HTML is ever
// injected), so whatever the model writes cannot run in the page. Supported: paragraphs, headings, bold,
// italic, strikethrough, inline code, code blocks, ordered / unordered lists (nested), quotes, rules,
// http(s) links, links to pages of the staff system (/staff/…) and GFM tables. Code is always LTR; prose and tables follow `dir`.
import { memo, useMemo, type ReactNode } from 'react';
import Link from '@/ui/link';

/** Arabic-heavy text reads RTL, Latin-heavy text LTR (counts letters of each script). */
export function inferTextDirection(text: string): 'rtl' | 'ltr' {
  let arabic = 0;
  let latin = 0;
  for (const c of text) {
    const cp = c.codePointAt(0);
    if (cp == null) continue;
    if ((cp >= 0x0600 && cp <= 0x06ff) || (cp >= 0x0750 && cp <= 0x077f) || (cp >= 0x08a0 && cp <= 0x08ff) || (cp >= 0xfb50 && cp <= 0xfdff) || (cp >= 0xfe70 && cp <= 0xfeff)) {
      arabic++;
    } else if ((cp >= 0x41 && cp <= 0x5a) || (cp >= 0x61 && cp <= 0x7a) || (cp >= 0xc0 && cp <= 0x24f)) {
      latin++;
    }
  }
  if (arabic === 0 && latin === 0) return 'ltr';
  return arabic >= latin ? 'rtl' : 'ltr';
}

// ---------------------------------------------------------------- blocks
type Align = 'left' | 'center' | 'right' | null;
type Block =
  | { t: 'h'; level: number; text: string }
  | { t: 'p'; text: string }
  | { t: 'code'; text: string }
  | { t: 'hr' }
  | { t: 'quote'; blocks: Block[] }
  | { t: 'list'; ordered: boolean; start: number; items: Block[][] }
  | { t: 'table'; head: string[]; align: Align[]; rows: string[][] };

const FENCE = /^\s{0,3}(`{3,}|~{3,})/;
const HEADING = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
const RULE = /^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/;
const QUOTE = /^\s{0,3}>\s?/;
const ITEM = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/;
const TABLE_SEP = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/;

const indentOf = (line: string) => line.length - line.trimStart().length;

function splitRow(line: string): string[] {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
  const cells: string[] = [];
  let cur = '';
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '\\' && s[i + 1] === '|') { cur += '|'; i++; }
    else if (s[i] === '|') { cells.push(cur.trim()); cur = ''; }
    else cur += s[i];
  }
  cells.push(cur.trim());
  return cells;
}

const isTableStart = (lines: string[], i: number) =>
  lines[i].includes('|') && i + 1 < lines.length && lines[i + 1].includes('-') && TABLE_SEP.test(lines[i + 1])
  && splitRow(lines[i]).length === splitRow(lines[i + 1]).length;

function startsBlock(lines: string[], i: number): boolean {
  const l = lines[i];
  return FENCE.test(l) || HEADING.test(l) || RULE.test(l) || QUOTE.test(l) || ITEM.test(l) || isTableStart(lines, i);
}

function parseBlocks(lines: string[], depth = 0): Block[] {
  const out: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }

    const fence = FENCE.exec(line);
    if (fence) {
      const mark = fence[1];
      const body: string[] = [];
      i++;
      // An unclosed fence (still streaming) takes the rest of the text.
      while (i < lines.length && !(lines[i].trim().startsWith(mark[0].repeat(3)) && /^[`~]+$/.test(lines[i].trim()))) body.push(lines[i++]);
      i++;
      out.push({ t: 'code', text: body.join('\n') });
      continue;
    }

    const h = HEADING.exec(line);
    if (h) { out.push({ t: 'h', level: h[1].length, text: h[2] }); i++; continue; }

    if (RULE.test(line)) { out.push({ t: 'hr' }); i++; continue; }

    if (isTableStart(lines, i)) {
      const head = splitRow(line);
      const align = splitRow(lines[i + 1]).map<Align>((c) => (c.startsWith(':') && c.endsWith(':') ? 'center' : c.endsWith(':') ? 'right' : c.startsWith(':') ? 'left' : null));
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
        const cells = splitRow(lines[i++]);
        rows.push(head.map((_, c) => cells[c] ?? ''));
      }
      out.push({ t: 'table', head, align, rows });
      continue;
    }

    if (QUOTE.test(line)) {
      const body: string[] = [];
      while (i < lines.length && QUOTE.test(lines[i])) body.push(lines[i++].replace(QUOTE, ''));
      out.push({ t: 'quote', blocks: depth < 6 ? parseBlocks(body, depth + 1) : [{ t: 'p', text: body.join('\n') }] });
      continue;
    }

    const first = ITEM.exec(line);
    if (first) {
      const base = first[1].length;
      const ordered = /\d/.test(first[2]);
      const items: string[][] = [];
      while (i < lines.length) {
        const l = lines[i];
        const m = ITEM.exec(l);
        if (m && m[1].length <= base + 1 && m[1].length >= base && /\d/.test(m[2]) === ordered) {
          items.push([m[3]]);
          i++;
        } else if (!l.trim()) {
          // A blank line stays in the list only when the list goes on after it.
          let j = i + 1;
          while (j < lines.length && !lines[j].trim()) j++;
          if (j >= lines.length) break;
          const n = ITEM.exec(lines[j]);
          const goesOn = indentOf(lines[j]) > base || (n !== null && n[1].length >= base && /\d/.test(n[2]) === ordered);
          if (!goesOn) break;
          items[items.length - 1].push('');
          i++;
        } else if (indentOf(l) > base) {
          // Continuation text or a nested list: drop the item's own indent and keep the rest.
          items[items.length - 1].push(l.slice(Math.min(indentOf(l), base + 2)));
          i++;
        } else break;
      }
      out.push({
        t: 'list', ordered, start: ordered ? parseInt(first[2], 10) || 1 : 1,
        items: items.map((it) => (depth < 6 ? parseBlocks(it, depth + 1) : [{ t: 'p', text: it.join('\n') }])),
      });
      continue;
    }

    const para: string[] = [line.trim()];
    i++;
    while (i < lines.length && lines[i].trim() && !startsBlock(lines, i)) para.push(lines[i++].trim());
    out.push({ t: 'p', text: para.join('\n') });
  }
  return out;
}

// ---------------------------------------------------------------- inline
// 1 ticks, 2 code | 3 **bold** | 4 __bold__ | 5 ~~strike~~ | 6 *em* | 7 _em_ | 8 link text, 9 link url | 10 bare url | 11 escaped char | 12 line break
const INLINE = /(`+)(.+?)\1|\*\*(?=\S)([\s\S]+?)\*\*|__(?=\S)([\s\S]+?)__|~~(?=\S)([\s\S]+?)~~|\*(?=[^\s*])([^*\n]*?[^\s*])\*|_(?=[^\s_])([^_\n]*?[^\s_])_|\[([^\]\n]+)\]\(\s*<?((?:[^()\s<>]|\([^()\s]*\))+)>?(?:\s+"[^"]*")?\s*\)|(https?:\/\/[^\s<>"'`]+)|\\([\\`*_{}[\]()#+\-.!|~>])|(\n)/g;
const WORD = /[\p{L}\p{N}]/u;

/** A page of the staff system, with or without its language or host: "/staff/invoices?new=1". Null for anything else. */
function staffPath(raw: string): string | null {
  const m = /^(?:https?:\/\/(?:[\w.-]+\.)?(?:flexlogistics\.pro|localhost)(?::\d+)?)?(?:\/(?:ar|en))?\/?(staff(?:\/[\w-]+)*(?:\?[\w=&%-]*)?(?:#[\w-]*)?)$/i.exec(raw);
  return m ? `/${m[1]}` : null;
}
/** A page of the customer portal with its language: "/ar/orders/…" (the customer agent's links). Null for anything else. */
function portalPath(raw: string): string | null {
  return /^\/(ar|en|zh)(\/[\w-]+)+\/?(\?[\w=&%-]*)?$/.test(raw) ? raw : null;
}
/** Only plain web links are allowed; anything else (javascript:, data:, relative…) is shown as text. */
function safeHref(raw: string): string | null {
  if (!/^https?:\/\//i.test(raw)) return null;
  try {
    const u = new URL(raw);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null;
  } catch {
    return null;
  }
}

/** Opens in the same tab and keeps the panel open. The language is the one of the current page. */
function StaffLink({ path, children }: { path: string; children: ReactNode }) {
  const lang = typeof window !== 'undefined' && window.location.pathname.startsWith('/en') ? 'en' : 'ar';
  return <Link href={`/${lang}${path}`} className={LINK}>{children}</Link>;
}

const LINK = 'text-primary underline underline-offset-2 hover:text-accent-text';

function inline(text: string, depth = 0): ReactNode[] {
  const out: ReactNode[] = [];
  const re = new RegExp(INLINE.source, 'g');
  let last = 0;
  let k = 0;
  let m: RegExpExecArray | null;
  const nest = (s: string) => (depth < 6 ? inline(s, depth + 1) : [s]);
  while ((m = re.exec(text))) {
    const end = m.index + m[0].length;
    // snake_case and similar: underscores inside a word are not emphasis.
    if ((m[4] !== undefined || m[7] !== undefined) && (WORD.test(text[m.index - 1] ?? '') || WORD.test(text[end] ?? ''))) {
      re.lastIndex = m.index + 1;
      continue;
    }
    if (m.index > last) out.push(text.slice(last, m.index));
    last = end;
    const key = k++;
    if (m[2] !== undefined) {
      out.push(<code key={key} dir="ltr" className="rounded-xs bg-tint px-1 py-0.5 font-mono text-[0.85em] text-ink">{m[2].trim() || m[2]}</code>);
    } else if (m[3] !== undefined || m[4] !== undefined) {
      out.push(<strong key={key} className="font-semibold text-ink">{nest(m[3] ?? m[4])}</strong>);
    } else if (m[5] !== undefined) {
      out.push(<del key={key}>{nest(m[5])}</del>);
    } else if (m[6] !== undefined || m[7] !== undefined) {
      out.push(<em key={key} className="italic">{nest(m[6] ?? m[7])}</em>);
    } else if (m[8] !== undefined) {
      const inside = staffPath(m[9]);
      const portal = inside ? null : portalPath(m[9]);
      const href = inside ?? portal ?? safeHref(m[9]);
      out.push(inside
        ? <StaffLink key={key} path={inside}>{nest(m[8])}</StaffLink>
        : portal
        ? <Link key={key} href={portal} className={LINK}>{nest(m[8])}</Link>
        : href
        ? <a key={key} href={href} target="_blank" rel="noopener noreferrer" className={LINK}>{nest(m[8])}</a>
        : <span key={key}>{nest(m[8])}</span>);
    } else if (m[10] !== undefined) {
      const url = m[10].replace(/[.,;:!?)\]}،؛؟]+$/, '');
      const href = safeHref(url);
      if (href) out.push(<a key={key} href={href} target="_blank" rel="noopener noreferrer" dir="ltr" className={`${LINK} break-all`}>{url}</a>);
      else out.push(url);
      last = m.index + url.length;
      re.lastIndex = last;
    } else if (m[11] !== undefined) {
      out.push(m[11]);
    } else {
      out.push(<br key={key} />);
    }
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

// ---------------------------------------------------------------- render
const ALIGN = { left: 'text-left', center: 'text-center', right: 'text-right' } as const;

function renderBlock(b: Block, key: number): ReactNode {
  switch (b.t) {
    case 'h':
      return b.level <= 2
        ? <h3 key={key} className="mb-1.5 mt-3 text-base font-medium text-ink first:mt-0">{inline(b.text)}</h3>
        : <h4 key={key} className="mb-1 mt-3 text-[15px] font-medium text-ink first:mt-0">{inline(b.text)}</h4>;
    case 'p':
      return <p key={key} className="mb-2 leading-relaxed last:mb-0">{inline(b.text)}</p>;
    case 'code':
      return (
        <pre key={key} dir="ltr" lang="en" className="mb-2 max-h-80 overflow-auto rounded-xs border border-line bg-white p-3 text-start font-mono text-xs leading-relaxed text-ink last:mb-0">
          <code>{b.text}</code>
        </pre>
      );
    case 'hr':
      return <hr key={key} className="my-3 border-line" />;
    case 'quote':
      return <blockquote key={key} className="mb-2 border-s-2 border-line ps-3 text-muted last:mb-0">{b.blocks.map(renderBlock)}</blockquote>;
    case 'list': {
      const items = b.items.map((it, i) => <li key={i} className="leading-relaxed [&>ol]:mt-1 [&>p]:mb-0 [&>ul]:mt-1">{it.map(renderBlock)}</li>);
      return b.ordered
        ? <ol key={key} start={b.start} className="mb-2 list-decimal space-y-1 ps-5 last:mb-0">{items}</ol>
        : <ul key={key} className="mb-2 list-disc space-y-1 ps-5 last:mb-0">{items}</ul>;
    }
    case 'table':
      return (
        <div key={key} className="mb-2 max-w-full overflow-x-auto last:mb-0">
          <table className="w-full min-w-48 border-collapse border border-line bg-white text-xs">
            <thead className="bg-tint">
              <tr>
                {b.head.map((c, i) => (
                  <th key={i} className={`whitespace-nowrap border border-line px-2 py-1.5 font-medium text-ink ${b.align[i] ? ALIGN[b.align[i]] : 'text-start'}`}><bdi>{inline(c)}</bdi></th>
                ))}
              </tr>
            </thead>
            <tbody>
              {b.rows.map((r, ri) => (
                <tr key={ri}>
                  {r.map((c, i) => (
                    <td key={i} className={`border border-line px-2 py-1.5 align-top leading-relaxed ${b.align[i] ? ALIGN[b.align[i]] : 'text-start'}`}><bdi>{inline(c)}</bdi></td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
  }
}

export const Markdown = memo(function Markdown({ content, dir }: { content: string; dir?: 'rtl' | 'ltr' }) {
  const blocks = useMemo(() => parseBlocks(content.replace(/\r\n?/g, '\n').replace(/\t/g, '    ').split('\n')), [content]);
  const d = dir ?? inferTextDirection(content);
  return (
    <div dir={d} lang={d === 'rtl' ? 'ar' : 'en'} className="break-words text-sm text-body [unicode-bidi:isolate]">
      {blocks.map(renderBlock)}
    </div>
  );
});
