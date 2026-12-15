// Known ports of the price board. A trip stores the code when the typed name matches one of these in any language,
// otherwise the text as typed (shown as is). Pure: used on the server and in the browser.
export type PriceLang = 'ar' | 'zh';
export type PortKind = 'load' | 'dest';
type Port = { code: string; kind: PortKind; ar: string; zh: string; en: string; alt?: string[] };

export const PRICE_PORTS: Port[] = [
  { code: 'nansha', kind: 'load', ar: 'نانشا', zh: '南沙', en: 'Nansha' },
  { code: 'shanghai', kind: 'load', ar: 'شنغهاي', zh: '上海', en: 'Shanghai', alt: ['شانغهاي', 'شنقهاي'] },
  { code: 'tianjin', kind: 'load', ar: 'تيانجين', zh: '天津', en: 'Tianjin', alt: ['تيانجن', 'xingang', '新港'] },
  { code: 'ningbo', kind: 'load', ar: 'نينغبو', zh: '宁波', en: 'Ningbo', alt: ['نينجبو', 'نينقبو'] },
  { code: 'qingdao', kind: 'load', ar: 'تشينغداو', zh: '青岛', en: 'Qingdao', alt: ['تشينجداو', 'كينغداو', 'تشنغداو'] },
  { code: 'shenzhen', kind: 'load', ar: 'شنتشن', zh: '深圳', en: 'Shenzhen', alt: ['شينزين', 'شنزن', 'yantian', 'shekou'] },
  { code: 'guangzhou', kind: 'load', ar: 'قوانغتشو', zh: '广州', en: 'Guangzhou', alt: ['غوانزو', 'جوانزو', 'قوانزو', 'غوانغتشو', 'كوانزو'] },
  { code: 'xiamen', kind: 'load', ar: 'شيامن', zh: '厦门', en: 'Xiamen' },
  { code: 'yiwu', kind: 'load', ar: 'إيوو', zh: '义乌', en: 'Yiwu', alt: ['ايو', 'ييوو'] },
  { code: 'sudan', kind: 'dest', ar: 'السودان', zh: '苏丹', en: 'Port Sudan', alt: ['بورتسودان', 'بورت سودان', 'سودان', 'sudan', '苏丹港'] },
  { code: 'jeddah', kind: 'dest', ar: 'جدة', zh: '吉达', en: 'Jeddah', alt: ['جده', 'jidda', 'jiddah'] },
  { code: 'dammam', kind: 'dest', ar: 'الدمام', zh: '达曼', en: 'Dammam', alt: ['دمام'] },
  { code: 'riyadh', kind: 'dest', ar: 'الرياض', zh: '利雅得', en: 'Riyadh', alt: ['رياض'] },
  { code: 'jebelali', kind: 'dest', ar: 'جبل علي (دبي)', zh: '杰贝阿里（迪拜）', en: 'Jebel Ali (Dubai)', alt: ['جبل علي', 'دبي', 'dubai', 'jebel ali', '迪拜', '杰贝阿里'] },
];

/** Same spelling for comparing: no spaces, case, Arabic marks, tatweel, or hamza / ta-marbuta / alef-maqsura variants. */
const norm = (v: string) => v.toLowerCase().normalize('NFKC').replace(/[ً-ْـ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
  .replace(/港$/, '').replace(/^(ميناء|port of)\s*/, '').replace(/[\s\-_.'’]/g, '');

const INDEX = new Map<string, string>();
for (const p of PRICE_PORTS) for (const n of [p.code, p.ar, p.zh, p.en, ...(p.alt ?? [])]) INDEX.set(norm(n), p.code);
const BY_CODE = new Map(PRICE_PORTS.map((p) => [p.code, p]));

/** The code of a known port typed in any language, or null. */
export const portCode = (text: string): string | null => INDEX.get(norm(text)) ?? null;
/** What a trip stores: the code when known, else the trimmed text. */
export const portValue = (text: string) => portCode(text) ?? text.trim().replace(/\s+/g, ' ');
/** The name to show for a stored value. */
export function portLabel(value: string | null | undefined, lang: PriceLang | 'en'): string {
  if (!value) return '—';
  const p = BY_CODE.get(value);
  return p ? p[lang] : value;
}
/** Names offered while typing. */
export const portNames = (kind: PortKind, lang: PriceLang) => PRICE_PORTS.filter((p) => p.kind === kind).map((p) => p[lang]);
