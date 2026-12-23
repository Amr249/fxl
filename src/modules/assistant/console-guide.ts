import pages from './console-index.json';
import { labelId } from './screen';

type Lang = 'ar' | 'en';
type Page = typeof pages[number];
const byRoute = new Map(pages.map(p => [p.route, p]));
export const hasPage = (href: string, role: string) => !!byRoute.get(href.split('?')[0])?.access.includes(role);
const aliases: Record<string,string> = {
  جوال:'phone', موبايل:'phone', هاتف:'phone', تلفون:'phone', mobile:'phone', ايميل:'email', بريد:'email',
  تغيير:'edit', اغير:'edit', اعدل:'edit', تعديل:'edit', update:'edit', change:'edit',
  عملاء:'customer', عميل:'customer', customers:'customer', client:'customer',
  فاتوره:'invoice', فاتورة:'invoice', فواتير:'invoice', invoices:'invoice', تنزيل:'download', تحميل:'download',
  شحنات:'shipment', شحنة:'shipment', شحنه:'shipment', shipments:'shipment', مستودع:'warehouse', مخزن:'warehouse',
  طلب:'order', طلبات:'order', orders:'order', مهام:'task', مهمة:'task', tasks:'task', اسناد:'assign', تكليف:'assign',
  حجم:'cbm', مكعب:'cbm', فرق:'difference', نقص:'shortfall', زيادة:'excess', تسعير:'pricing',
};
const stop = new Set(['كيف','فين','وين','هل','اين','ممكن','ابغي','ابغى','عايز','اللي','عندي','موجود','ميزة','النظام','نظام','لوحة','تحكم','how','the','can','where','with','from','and','for','staff']);
export const terms = (s: string) => s.toLowerCase().replace(/[أإآ]/g,'ا').replace(/[ً-ْ]/g,'')
  .split(/[^\p{L}]+/u).map(t => t.replace(/^(?:وال|ال)/,'')).filter(t=>t.length>2 && !stop.has(t)).map(t=>Object.hasOwn(aliases,t)?aliases[t]:t);

function visible(p: Page, lang: Lang, controls: unknown) {
  if (!Array.isArray(controls)) return [];
  // Browser input can only select labels already present on this route in this build.
  const known = new Map(p[lang].map(s=>[labelId(s),s]));
  const result = new Set<string>();
  for (const pair of controls.slice(0,80)) {
    if (!Array.isArray(pair)) continue;
    const label = known.get(pair[0]), section = known.get(pair[1]);
    if (label) result.add(section && section!==label ? section+' → '+label : label);
  }
  return [...result];
}

function matches(route: string, path: string) {
  const parts = path.split('/'), pattern = route.split('/');
  return parts.length===pattern.length && pattern.every((s,i)=>s===parts[i] || (s.startsWith('[') && !!parts[i]));
}

export function consoleGuide(role: string, lang: Lang, page: string | null, question: string, controls?: unknown) {
  const available = pages.filter(p=>p.access.includes(role));
  const current = page && (byRoute.get(page) ?? available.find(p=>matches(p.route,page)));
  const words = new Set(terms(question));
  const score = (s:string) => terms(s).filter(t=>words.has(t)).length;
  const rows: string[] = [];
  const related: {line:string; rank:number}[] = [];
  for (const p of available) {
    const parent = p.route.split('/[')[0];
    if (!hasPage(parent,role)) continue;
    const link = p.route===parent ? parent : parent+' (record detail)';
    // The customer file has a separate compact view; warehouse finance access is read-only.
    const limited = (p.route==='/staff/customers/[id]' && ['ops','finance'].includes(role)) ||
      (parent==='/staff/warehouse' && role==='finance');
    const ranked = (limited ? [] : p[lang]).map(s=>({s,n:score(s)})).sort((a,b)=>b.n-a.n);
    if (p===current) {
      const seen = visible(p,lang,controls);
      if (seen.length) rows.push('On screen (section → action): '+seen.join(' | '));
      if (ranked.length) rows.push('Current page '+link+' — '+ranked.slice(0,32).map(x=>x.s).join(' | '));
    } else {
      const rank = score(p.route)+(ranked[0]?.n ?? 0);
      if (rank) related.push({rank,line:link+' — '+ranked.slice(0,12).map(x=>x.s).join(' | ')});
    }
  }
  rows.push(...related.sort((a,b)=>b.rank-a.rank).slice(0,5).map(r=>r.line));
  return rows.join('\n').slice(0,3000);
}
