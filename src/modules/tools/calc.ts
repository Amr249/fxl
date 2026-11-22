// Price estimate maths, a straight port of the website calculator (fxl-site/calculator.js). Pure, no React.
import { RATES, type DestinationKey, type OriginKey, type Range } from './rates';

export const CALC_MODES = ['fcl20', 'fcl40', 'lcl', 'air'] as const;
export type CalcMode = (typeof CALC_MODES)[number];

export type CalcInput = {
  mode: CalcMode; origin: OriginKey; dest: DestinationKey;
  containers: number; weightKg: number; cbm: number; goodsUsd: number;
  clearance: boolean; delivery: boolean; duties: boolean;
};

export type LineKey = 'sea' | 'lcl' | 'air' | 'clearance' | 'delivery' | 'duty' | 'vat' | 'dutyTariff';
export type CalcResult = {
  total: Range; // USD
  lines: { key: LineKey; range: Range | null }[]; // null = depends on the tariff line (Sudan)
  chargeable: { kind: 'containers'; n: number; size: '20' | '40' } | { kind: 'cbm'; value: number } | { kind: 'kg'; value: number };
  transit: { ar: string; en: string };
  tax: { labelAr: string; labelEn: string } | 'tariff' | null;
};

const add = (a: Range, b: Range): Range => [a[0] + b[0], a[1] + b[1]];
const mul = (r: Range, k: number): Range => [r[0] * k, r[1] * k];

/** Accepts Western or Arabic-Indic digits, and Arabic or Latin decimal / thousands marks. Negative or bad → 0. */
export function toNumber(t: string) {
  const s = t.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٫]/g, '.').replace(/[,٬\s]/g, '');
  return Math.max(0, parseFloat(s) || 0);
}

export function estimate(i: CalcInput): CalcResult {
  const origin = RATES.origins[i.origin];
  const dest = RATES.destinations[i.dest];
  const lines: CalcResult['lines'] = [];
  let freight: Range;
  let chargeable: CalcResult['chargeable'];

  if (i.mode === 'fcl20' || i.mode === 'fcl40') {
    const n = Math.max(1, Math.round(i.containers));
    freight = mul(dest[i.mode], n * origin.factor);
    chargeable = { kind: 'containers', n, size: i.mode === 'fcl20' ? '20' : '40' };
    lines.push({ key: 'sea', range: freight });
  } else if (i.mode === 'lcl') {
    const cbm = Math.max(RATES.minimums.lclCbm, i.cbm, i.weightKg / RATES.lclKgPerCbm);
    freight = mul(dest.lclPerCbm, cbm * origin.factor);
    chargeable = { kind: 'cbm', value: cbm };
    lines.push({ key: 'lcl', range: freight });
  } else {
    const kg = Math.max(RATES.minimums.airKg, i.weightKg, i.cbm * RATES.airVolumetricKgPerCbm);
    freight = mul(dest.airPerKg, kg * origin.factor);
    chargeable = { kind: 'kg', value: kg };
    lines.push({ key: 'air', range: freight });
  }
  let total = freight;

  if (i.clearance) { lines.push({ key: 'clearance', range: dest.clearance }); total = add(total, dest.clearance); }
  if (i.delivery) { lines.push({ key: 'delivery', range: dest.delivery }); total = add(total, dest.delivery); }

  let tax: CalcResult['tax'] = null;
  if (i.duties) {
    const rate = RATES.taxes[dest.country];
    if (rate) {
      const duty: Range = [i.goodsUsd * rate.duty[0], i.goodsUsd * rate.duty[1]];
      const vat: Range = [(i.goodsUsd + freight[0] + duty[0]) * rate.vat, (i.goodsUsd + freight[1] + duty[1]) * rate.vat];
      lines.push({ key: 'duty', range: duty }, { key: 'vat', range: vat });
      total = add(total, add(duty, vat));
      tax = { labelAr: rate.labelAr, labelEn: rate.labelEn };
    } else {
      lines.push({ key: 'dutyTariff', range: null });
      tax = 'tariff';
    }
  }

  return { total, lines, chargeable, transit: i.mode === 'air' ? dest.transit.air : dest.transit.sea, tax };
}

/** Same rounding as the website: to the nearest 10 from 1,000 up, else to the unit. */
export function roundMoney(usd: number, currency: 'USD' | 'SAR') {
  const v = usd * (currency === 'SAR' ? RATES.usdToSar : 1);
  return v >= 1000 ? Math.round(v / 10) * 10 : Math.round(v);
}
export function fmtRange([lo, hi]: Range, currency: 'USD' | 'SAR') {
  const f = (n: number) => new Intl.NumberFormat('en-US').format(roundMoney(n, currency));
  return Math.abs(hi - lo) < 1 ? f(lo) : `${f(lo)} – ${f(hi)}`;
}
