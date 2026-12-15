import 'server-only';
import type { ReceiptMethod } from './kinds';

// FXL company details for invoices and bank transfers, from the environment. Multi-line values may use real
// new lines or "\n". Until FXL sends the real account, a clearly marked sample account is shown.

const lines = (v: string | undefined) => (v ? v.replace(/\\n/g, '\n').trim() : '');

const SAMPLE_BANK = [
  'البنك: بنك النيل للتجارة والتنمية (عيّنة)',
  'اسم الحساب: فليكس للتجارة والاستيراد',
  'رقم الحساب: 0012 3456 7890',
  'الفرع: الخرطوم — شارع الجمهورية',
  'العملة: جنيه سوداني / دولار أمريكي',
].join('\n');

/** FXL's bank account for transfers (FXL_BANK_DETAILS); a sample account while it is not set. */
export function bankDetails(): { text: string; sample: boolean } {
  const v = lines(process.env.FXL_BANK_DETAILS);
  return v ? { text: v, sample: false } : { text: SAMPLE_BANK, sample: true };
}

/**
 * FXL's wallet payment codes shown next to the bank account: the image is FXL's own receive code (public/brand/pay).
 * Alipay: add its image and one line here when FXL sends it; the customer page, the printed invoice and the review follow.
 */
export const WALLETS: { method: Exclude<ReceiptMethod, 'bank_transfer'>; name: string; qr: string }[] = [
  { method: 'wechat', name: 'WeChat Pay', qr: '/brand/pay/fxl-wechat.png' },
];

/** Seller block on the printed invoice: address and FXL's toll-free number (FXL_TOLL_FREE). */
export function sellerInfo() {
  return { address: lines(process.env.FXL_SELLER_ADDRESS), tollFree: (process.env.FXL_TOLL_FREE ?? '').trim() };
}
