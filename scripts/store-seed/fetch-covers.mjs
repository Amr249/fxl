// Downloads the first page of every supplier catalogue (Drive's own preview image) as a small JPEG,
// and writes covers.json: one entry per catalogue with its slug and image path. Safe to run again.
import fs from 'node:fs';
import sharp from 'sharp';
const here = new URL('.', import.meta.url);
const list = JSON.parse(fs.readFileSync(new URL('drive-catalogs.json', here), 'utf8'));
const CAT = { 1: 'doors-windows', 2: 'kitchens-wardrobes', 3: 'flooring-stairs', 4: 'lighting', 5: 'stone', 6: 'furniture', 7: 'ceramic-tiles', 8: 'sanitary-ware', 9: 'furnishings', 10: 'appliances', 11: 'metal-glass' };
const out = [], used = new Set();
for (const [i, f] of list.entries()) {
  let base = f.title.replace(/\.pdf$/i, '').normalize('NFKD').replace(/[^\x20-\x7e]/g, ' ').toLowerCase()
    .replace(/george|catalog(ue)?|group|\b20\d\d\b|\bnew\b|\(\d+\)/g, ' ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');
  let slug = `${CAT[f.category]}-${base || 'catalogue'}`;
  for (let n = 2; used.has(slug); n++) slug = `${CAT[f.category]}-${base || 'catalogue'}-${n}`;
  used.add(slug);
  const file = new URL(`../../public/brand/store/cat/${slug}.jpg`, here);
  let ok = fs.existsSync(file);
  for (let t = 0; !ok && t < 3; t++) {
    try {
      const res = await fetch(`https://drive.google.com/thumbnail?id=${f.id}&sz=w1000`);
      if (!res.ok || !(res.headers.get('content-type') ?? '').startsWith('image/')) throw new Error(String(res.status));
      await sharp(Buffer.from(await res.arrayBuffer())).resize({ width: 900, withoutEnlargement: true }).flatten({ background: '#fff' }).jpeg({ quality: 78 }).toFile(file.pathname.replace(/^\/(\w:)/, '$1').replace(/%20/g, ' ') && decodeURIComponent(file.pathname).replace(/^\/(\w:)/, '$1'));
      ok = true;
    } catch (e) { await new Promise((r) => setTimeout(r, 1500)); if (t === 2) console.log('failed', i, f.title, e.message); }
  }
  out.push({ n: i, category: CAT[f.category], path: f.path, title: f.title, id: f.id, slug, image: ok ? `/brand/store/cat/${slug}.jpg` : null });
  await new Promise((r) => setTimeout(r, 250));
}
fs.writeFileSync(new URL('covers.json', here), JSON.stringify(out, null, 1));
console.log('covers', out.filter((o) => o.image).length, 'of', out.length);
