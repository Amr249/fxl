// Turns the supplier catalogue list (covers.json) and the cover review (review-*.json) into catalogs.json,
// the second half of the store seed. A cover is published only when the review found nothing on it that
// names the supplier (class "clean"); every other cover is moved out of public/ so it is never served.
// The supplier's file is recorded in the product's internal note, which customers never see.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const pub = path.join(here, '../../public');
const kept = path.join(here, 'covers-held');
const covers = JSON.parse(fs.readFileSync(path.join(here, 'covers.json'), 'utf8'));
const review = new Map(fs.readdirSync(here).filter((f) => /^review-\d+\.json$/.test(f))
  .flatMap((f) => JSON.parse(fs.readFileSync(path.join(here, f), 'utf8'))).map((r) => [r.n, r]));
const SHOW = new Set((process.env.STORE_SHOW_COVERS ?? 'clean,brand').split(','));
// Covers the review found to show a different product than the catalogue holds (one generic chandelier cover is
// reused on thirteen lighting files; a wardrobe on the shower doors; kitchen appliances on the central AC).
const WRONG = new Set([35, 36, 37, 38, 39, 40, 42, 43, 44, 53, 54, 55, 113, 150]);

const categories = [
  ['doors-windows', 'الأبواب والنوافذ', 'Doors and windows', '门窗'],
  ['kitchens-wardrobes', 'المطابخ والخزائن', 'Kitchens and wardrobes', '橱柜衣柜'],
  ['flooring-stairs', 'الأرضيات الخشبية والسلالم', 'Wooden flooring and staircases', '木地板与楼梯'],
  ['lighting', 'الإضاءة', 'Lighting', '灯饰照明'],
  ['stone', 'الرخام والحجر', 'Stone', '石材'],
  ['furniture', 'الأثاث', 'Furniture', '家具'],
  ['ceramic-tiles', 'السيراميك والبلاط', 'Ceramic tiles', '瓷砖'],
  ['sanitary-ware', 'الأدوات الصحية', 'Sanitary ware', '卫浴洁具'],
  ['furnishings', 'المفروشات والديكور', 'Furnishings and decor', '软装饰材'],
  ['appliances', 'الأجهزة والتجهيزات', 'Appliances and equipment', '电器与设备'],
  ['metal-glass', 'المعادن والزجاج', 'Metal and glass', '金属与玻璃'],
].map(([slug, ar, en, zh], i) => ({ slug, sort: 30 + i * 10, name: { ar, en, zh } }));

fs.mkdirSync(kept, { recursive: true });
const missing = [], tally = {};
const products = covers.map((c) => {
  const r = review.get(c.n);
  if (!r) { missing.push(c.n); return null; }
  tally[r.cover] = (tally[r.cover] ?? 0) + 1;
  const show = c.image && SHOW.has(r.cover) && !WRONG.has(c.n);
  const file = c.image && path.join(pub, c.image), held = path.join(kept, `${c.slug}.jpg`);
  if (c.image && !show && fs.existsSync(file)) fs.renameSync(file, held);
  if (show && !fs.existsSync(file) && fs.existsSync(held)) fs.renameSync(held, file);
  return {
    slug: c.slug, category: c.category, name: r.name, summary: r.summary, brand: null, model: null, features: null, specs: null,
    images: show ? [c.image] : [], catalogUrl: null, sort: r.overview ? 5 : 10 + c.n, hidden: false,
    internalNote: `المصدر: كتالوج المورد «${c.title}»${c.path ? ` (${c.path})` : ''}\nhttps://drive.google.com/file/d/${c.id}/view\nالغلاف: ${r.cover}${r.why ? ` (${r.why})` : ''}`,
  };
}).filter(Boolean);
if (missing.length) throw new Error(`no review for ${missing.length} catalogues: ${missing.slice(0, 20)}`);
fs.writeFileSync(path.join(here, 'catalogs.json'), JSON.stringify({ categories, products }, null, 1));
console.log('catalogues', products.length, tally, 'with a picture:', products.filter((p) => p.images.length).length);
