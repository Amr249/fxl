// Builds the images used by the emails (public/brand/email): header banner and social icons. Run: node scripts/make-email-assets.mjs
import sharp from 'sharp';
const W = 1240, H = 500; // shown at 620 x 250
const photo = await sharp('public/brand/fxl-containers-cta.webp').resize(W, H, { fit: 'cover', position: 'bottom' }).toBuffer();
const overlay = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
<defs>
<linearGradient id="p" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1c0f33" stop-opacity="1"/><stop offset=".45" stop-color="#2a1748" stop-opacity=".94"/><stop offset=".8" stop-color="#452874" stop-opacity=".55"/><stop offset="1" stop-color="#452874" stop-opacity=".25"/></linearGradient>
<linearGradient id="w" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff" stop-opacity="1"/></linearGradient>
</defs>
<rect width="${W}" height="${H}" fill="url(#p)"/>
<rect y="${H - 150}" width="${W}" height="150" fill="url(#w)"/>
</svg>`);
const logo = await sharp('../Brand Identity/Logos/PNG/fxl-logo-white.png').resize({ width: 300 }).toBuffer();
const lm = await sharp(logo).metadata();
await sharp(photo).composite([{ input: overlay }, { input: logo, left: Math.round((W - lm.width) / 2), top: 110 }]).jpeg({ quality: 86, mozjpeg: true }).toFile('public/brand/email/header.jpg');

const icons = {
  facebook: '<path d="M13.5 20v-7h2.4l.4-3h-2.8V8.3c0-.9.3-1.4 1.5-1.4h1.4V4.2c-.3 0-1.1-.1-2.1-.1-2.1 0-3.6 1.3-3.6 3.7V10H8.3v3h2.4v7"/>',
  instagram: '<rect x="4" y="4" width="16" height="16" rx="4.5"/><circle cx="12" cy="12" r="3.6"/><circle cx="16.9" cy="7.1" r=".6" fill="#fff"/>',
  tiktok: '<path d="M13.6 4v10.6a3.1 3.1 0 1 1-3.1-3.1"/><path d="M13.6 4c.3 2.4 1.8 3.9 4.1 4.2"/>',
};
for (const [name, body] of Object.entries(icons)) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="88" height="88" viewBox="0 0 44 44"><rect width="44" height="44" rx="2.2" fill="#452874"/><g transform="translate(10 10)" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${body}</g></svg>`;
  await sharp(Buffer.from(svg)).png().toFile(`public/brand/email/${name}.png`);
}
console.log('ok');
