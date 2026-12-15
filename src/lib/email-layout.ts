// One layout for every email the portal sends (sign-in codes and notifications). Arabic only, right to left.
// It follows the FXL design system (FigCraft file "FXL Website", page "Design System"):
//   colours   bg #F5F3F8, surface #FFFFFF, line #E5E1EC, muted #6E687C, body #4A4458, ink #1B1530,
//             primary #452874, primary-deep #2A1748, tint #ECE7F3, accent #F14624
//   type      29LT Bukra, headings weight 500, sizes 12 / 14 / 16 / 24
//   shape     2px corners everywhere, section label = small orange square + caption,
//             split button = label block + separate square arrow block, dark footer on primary-deep
// Inline styles and tables only, so it holds up in Gmail, Outlook and Apple Mail. Mail apps that block web
// fonts (Gmail, Outlook) fall back to Tahoma. Images live in public/brand/email (scripts/make-email-assets.mjs).

const WEBSITE = (process.env.WEBSITE_URL || 'https://flexlogistics.pro').replace(/\/+$/, '');
const PORTAL = (process.env.PORTAL_URL || 'https://client.flexlogistics.pro').replace(/\/+$/, '');
const ASSETS = (process.env.EMAIL_ASSETS_URL || `${PORTAL}/brand/email`).replace(/\/+$/, '');

export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const FONT = "'Bukra',Tahoma,'Segoe UI',Arial,sans-serif";
const C = { bg: '#F5F3F8', surface: '#FFFFFF', line: '#E5E1EC', muted: '#6E687C', body: '#4A4458', ink: '#1B1530', primary: '#452874', deep: '#2A1748', tint: '#ECE7F3', accent: '#F14624' };

const OFFICES = [
  ['مكتب الصين', 'الغرفة 1003B، مبنى داشين، 538 طريق ديتشنغ الشمالي، حي يوشيو، قوانغتشو، الصين'],
  ['مكتب السودان', 'بورتسودان، حي امتداد الخليج، مربع 23، عمارة مجمع الوحدات الاستثماري، الطابق الثاني، مكتب رقم 2'],
];
const LINKS = [
  ['الموقع الإلكتروني', `${WEBSITE}/`],
  ['بوابة العملاء', `${PORTAL}/ar`],
  ['تواصل معنا', `${WEBSITE}/contact.html`],
  ['سياسة الخصوصية', `${WEBSITE}/privacy-policy.html`],
];
const SOCIAL = [
  ['فيسبوك', 'facebook', 'https://www.facebook.com/share/19SdfPKUnB/'],
  ['إنستغرام', 'instagram', 'https://www.instagram.com/fxllogistic/'],
  ['تيك توك', 'tiktok', 'https://www.tiktok.com/@flexlogistic0'],
];

/** Design-system split button: purple label block, 2px gap, separate square arrow block. */
export function emailButton(label: string, url: string) {
  const u = esc(url);
  return `<table role="presentation" cellspacing="0" cellpadding="0" align="center" dir="rtl" style="margin:0 auto"><tr>
<td style="background:${C.primary};border-radius:2px"><a href="${u}" style="display:block;padding:0 28px;height:48px;line-height:48px;font-family:${FONT};font-size:14px;font-weight:500;color:#ffffff;text-decoration:none">${esc(label)}</a></td>
<td width="2" style="width:2px;font-size:0;line-height:0">&nbsp;</td>
<td width="48" align="center" style="width:48px;background:${C.primary};border-radius:2px"><a href="${u}" style="display:block;width:48px;height:48px;line-height:48px;font-family:Arial,sans-serif;font-size:18px;color:#ffffff;text-decoration:none">&#8598;</a></td>
</tr></table>`;
}

/** The sign-in code, styled like a filled form field. */
export function emailCode(code: string) {
  return `<table role="presentation" cellspacing="0" cellpadding="0" align="center" style="margin:0 auto"><tr><td dir="ltr" style="background:${C.bg};border:1px solid ${C.line};border-radius:2px;padding:14px 30px 14px 40px;font-family:${FONT};font-size:32px;font-weight:500;letter-spacing:10px;color:${C.primary}">${esc(code)}</td></tr></table>`;
}

/**
 * The whole email. `label` is the small caption beside the orange square, `title` the heading, `intro` the
 * sentence under it (already escaped HTML), `main` the centrepiece (code or button), `note` the small print.
 */
export function emailShell(o: { label: string; title: string; intro: string; main: string; note?: string; preheader?: string }) {
  const offices = OFFICES.map(([n, a]) => `<p style="margin:0 0 10px;font-size:12px;line-height:1.8;color:#C9C0DB"><span style="color:#ffffff">${n}:</span> ${a}</p>`).join('');
  const links = LINKS.map(([n, u]) => `<a href="${u}" style="color:#ffffff;text-decoration:underline">${n}</a>`).join('<span style="color:#6B5A8E">&nbsp;&nbsp;|&nbsp;&nbsp;</span>');
  const social = SOCIAL.map(([n, f, u]) => `<td style="padding:0 3px"><a href="${u}"><img src="${ASSETS}/${f}.png" width="40" height="40" alt="${n}" style="display:block;border:0;width:40px;height:40px;border-radius:2px"></a></td>`).join('');
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><title>${esc(o.title)}</title>
<style>
@font-face{font-family:'Bukra';src:url('${PORTAL}/fonts/29ltbukraregular.ttf') format('truetype');font-weight:400 500}
@font-face{font-family:'Bukra';src:url('${PORTAL}/fonts/29ltbukrabold.ttf') format('truetype');font-weight:600 800}
</style></head>
<body style="margin:0;padding:0;background:${C.bg}">
${o.preheader ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(o.preheader)}</div>` : ''}
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:${C.bg}"><tr><td align="center" style="padding:32px 12px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" dir="rtl" style="max-width:620px;background:${C.surface};border-radius:2px;overflow:hidden;font-family:${FONT}">
<tr><td style="background:${C.deep};padding:0;line-height:0;font-size:0"><a href="${WEBSITE}/"><img src="${ASSETS}/header.jpg" width="620" alt="فليكس للشحن FXL" style="display:block;width:100%;max-width:620px;height:auto;border:0;color:#ffffff;font-family:${FONT};font-size:22px;line-height:120px;text-align:center"></a></td></tr>
<tr><td align="center" style="padding:36px 40px 8px;text-align:center">
<p style="margin:0 0 12px;font-size:12px;line-height:1.2;color:${C.body}"><span style="display:inline-block;width:8px;height:8px;background:${C.accent};vertical-align:middle">&nbsp;</span>&nbsp;&nbsp;${esc(o.label)}</p>
<h1 style="margin:0 0 14px;font-size:24px;line-height:1.4;font-weight:500;color:${C.ink}">${esc(o.title)}</h1>
<p style="margin:0 auto 28px;max-width:440px;font-size:16px;line-height:1.8;color:${C.body}">${o.intro}</p>
${o.main}
</td></tr>
<tr><td style="padding:32px 40px 0"><div style="border-top:1px solid ${C.line};font-size:0;line-height:0">&nbsp;</div></td></tr>
<tr><td align="center" style="padding:20px 40px 32px;text-align:center"><p style="margin:0;font-size:12px;line-height:1.8;color:${C.muted}">${o.note ?? ''}</p></td></tr>
<tr><td align="center" style="background:${C.deep};padding:32px 32px 28px;text-align:center">
${offices}
<p style="margin:16px 0 20px;font-size:12px;line-height:1.8">${links}</p>
<table role="presentation" cellspacing="0" cellpadding="0" align="center" style="margin:0 auto"><tr>${social}</tr></table>
<p style="margin:20px 0 0;font-size:12px;color:#9C8FB8">© ${new Date().getFullYear()} فليكس للتجارة والاستيراد</p>
</td></tr>
</table></td></tr></table></body></html>`;
}
