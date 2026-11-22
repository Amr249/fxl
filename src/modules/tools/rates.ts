// FXL price calculator rates — copied from the website (fxl-site/calculator-rates.js).
//
// ⚠ PLACEHOLDER NUMBERS, same as the website: replace every value below with FXL's real rate sheet before launch
// (BUSINESS-LOGIC.md §6, open question "the real rate sheet"). Keep this file and the website file in step.
//
// All money in USD. Each rate is a [low, high] range so the page shows an honest estimate band.

export type Range = [number, number];

export type Destination = {
  nameAr: string; nameEn: string; country: 'sa' | 'sd' | 'ae';
  fcl20: Range; fcl40: Range; lclPerCbm: Range; airPerKg: Range;
  transit: { sea: { ar: string; en: string }; air: { ar: string; en: string } };
  clearance: Range; delivery: Range;
};

export const RATES = {
  updated: 'placeholder', // set to the rate sheet's date, e.g. '2026-12-01'
  usdToSar: 3.75,

  /** Multiplier on freight, by Chinese loading point. */
  origins: {
    guangzhou: { nameAr: 'قوانغتشو / شنتشن', nameEn: 'Guangzhou / Shenzhen', factor: 1.0 },
    yiwu: { nameAr: 'ييوو / نينغبو', nameEn: 'Yiwu / Ningbo', factor: 1.05 },
    shanghai: { nameAr: 'شنغهاي', nameEn: 'Shanghai', factor: 1.05 },
    qingdao: { nameAr: 'تشينغداو', nameEn: 'Qingdao', factor: 1.08 },
  },

  destinations: {
    jeddah: {
      nameAr: 'جدة', nameEn: 'Jeddah', country: 'sa',
      fcl20: [1800, 2400], fcl40: [2900, 3800], lclPerCbm: [70, 95], airPerKg: [5.5, 7.5],
      transit: { sea: { ar: '25–35 يوماً', en: '25–35 days' }, air: { ar: '5–8 أيام', en: '5–8 days' } },
      clearance: [250, 400], delivery: [150, 300],
    },
    dammam: {
      nameAr: 'الدمام', nameEn: 'Dammam', country: 'sa',
      fcl20: [2000, 2600], fcl40: [3200, 4100], lclPerCbm: [75, 100], airPerKg: [6, 8],
      transit: { sea: { ar: '30–40 يوماً', en: '30–40 days' }, air: { ar: '5–8 أيام', en: '5–8 days' } },
      clearance: [250, 400], delivery: [150, 300],
    },
    riyadh: {
      nameAr: 'الرياض', nameEn: 'Riyadh', country: 'sa',
      fcl20: [2600, 3300], fcl40: [3900, 4900], lclPerCbm: [95, 130], airPerKg: [5.5, 7.5],
      transit: { sea: { ar: '35–45 يوماً', en: '35–45 days' }, air: { ar: '5–8 أيام', en: '5–8 days' } },
      clearance: [250, 400], delivery: [200, 400],
    },
    portsudan: {
      nameAr: 'بورتسودان', nameEn: 'Port Sudan', country: 'sd',
      fcl20: [2400, 3200], fcl40: [3800, 5000], lclPerCbm: [110, 150], airPerKg: [8, 11],
      transit: { sea: { ar: '30–45 يوماً', en: '30–45 days' }, air: { ar: '7–12 يوماً', en: '7–12 days' } },
      clearance: [350, 600], delivery: [200, 450],
    },
    jebelali: {
      nameAr: 'دبي (جبل علي)', nameEn: 'Dubai (Jebel Ali)', country: 'ae',
      fcl20: [1400, 1900], fcl40: [2300, 3000], lclPerCbm: [55, 80], airPerKg: [4.5, 6.5],
      transit: { sea: { ar: '18–25 يوماً', en: '18–25 days' }, air: { ar: '4–7 أيام', en: '4–7 days' } },
      clearance: [150, 250], delivery: [120, 250],
    },
  } satisfies Record<string, Destination>,

  minimums: { lclCbm: 1, airKg: 45 },
  airVolumetricKgPerCbm: 167, // air: chargeable kg = max(actual kg, CBM × 167)
  lclKgPerCbm: 1000, // sea LCL: chargeable CBM = max(CBM, kg ÷ 1000)

  /**
   * Duty and VAT, as a share of the goods value (customs value simplified to the goods value + freight).
   * Sudan's duty depends on the tariff line, so no number is shown there.
   */
  taxes: {
    sa: { duty: [0.05, 0.05] as Range, vat: 0.15, labelAr: 'رسوم 5% تقريباً + ضريبة 15%', labelEn: 'About 5% duty + 15% VAT' },
    ae: { duty: [0.05, 0.05] as Range, vat: 0.05, labelAr: 'رسوم 5% + ضريبة 5%', labelEn: '5% duty + 5% VAT' },
    sd: null,
  } as Record<string, { duty: Range; vat: number; labelAr: string; labelEn: string } | null>,
};

export type OriginKey = keyof typeof RATES.origins;
export type DestinationKey = keyof typeof RATES.destinations;
