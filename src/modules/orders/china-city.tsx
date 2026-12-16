'use client';

import { useMemo, useState } from 'react';
import { pick } from '@/lib/i18n';
import { cityZh, PROVINCE_ZH } from '@/lib/china-zh';
import { Select } from '@/ui';
import type { City } from './shipping-form';

const TOP_PROVINCES = ['Guangdong', 'Zhejiang', 'Municipalities', 'Fujian', 'Shandong', 'Jiangsu'];
const TOP_CITIES = ['Guangzhou', 'Shenzhen', 'Foshan', 'Dongguan', 'Yiwu', 'Ningbo', 'Hangzhou', 'Shanghai', 'Xiamen', 'Qingdao'];
const rank = (top: string[], v: string) => { const i = top.indexOf(v); return i < 0 ? top.length : i; };

/** City in China in two steps: the province first, then its cities. Sends the city as `name`. */
export function ChinaCitySelect({ cities, locale, name = 'cnCityId', defaultValue = '', invalid }: {
  cities: City[]; locale: string; name?: string; defaultValue?: string; invalid?: boolean;
}) {
  const en = locale !== 'ar';
  const zh = locale === 'zh';
  const cityLabel = (c: City) => (zh ? cityZh(c.regionEn, c.nameEn) ?? c.nameEn : en ? c.nameEn : c.nameAr);
  const cn = useMemo(() => cities.filter((c) => c.country === 'CN'), [cities]);
  const key = (c: City) => c.regionEn ?? c.region ?? '';
  // the provinces FXL works with most come first, then the rest by name
  const provinces = useMemo(() => {
    const seen = new Map<string, string>();
    for (const c of cn) if (!seen.has(key(c))) seen.set(key(c), (zh ? PROVINCE_ZH[key(c)] ?? c.regionEn : en ? c.regionEn : c.region) ?? c.region ?? '');
    return [...seen].filter(([k]) => k).sort((a, b) => rank(TOP_PROVINCES, a[0]) - rank(TOP_PROVINCES, b[0]) || a[1].localeCompare(b[1], locale));
  }, [cn, en, zh, locale]);
  const start = cn.find((c) => String(c.id) === defaultValue);
  const [province, setProvince] = useState(start ? key(start) : '');
  const [city, setCity] = useState(start ? String(start.id) : '');
  const list = cn.filter((c) => key(c) === province).sort((a, b) => rank(TOP_CITIES, a.nameEn) - rank(TOP_CITIES, b.nameEn) || cityLabel(a).localeCompare(cityLabel(b), locale));
  // a database without provinces yet: one list of cities, as before
  if (!provinces.length) {
    return (
      <Select name={name} value={city} onChange={(e) => setCity(e.target.value)} aria-invalid={invalid}>
        <option value="">{pick(locale, '-- اختر --', '-- Choose --', '-- 请选择 --')}</option>
        {cn.map((c) => <option key={c.id} value={c.id}>{cityLabel(c)}</option>)}
      </Select>
    );
  }
  return (
    <span className="flex flex-col gap-3">
      <Select value={province} onChange={(e) => { setProvince(e.target.value); setCity(''); }} aria-label={pick(locale, 'المقاطعة', 'Province', '省份')} aria-invalid={invalid && !province}>
        <option value="">{pick(locale, '-- اختر المقاطعة --', '-- Choose the province --', '-- 请选择省份 --')}</option>
        {provinces.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
      </Select>
      <Select name={name} value={city} onChange={(e) => setCity(e.target.value)} disabled={!province} aria-label={pick(locale, 'المدينة', 'City', '城市')} aria-invalid={invalid && !!province && !city}>
        <option value="">{province ? pick(locale, '-- اختر المدينة --', '-- Choose the city --', '-- 请选择城市 --') : pick(locale, 'اختر المقاطعة أولاً', 'Choose the province first', '请先选择省份')}</option>
        {list.map((c) => <option key={c.id} value={c.id}>{cityLabel(c)}</option>)}
      </Select>
    </span>
  );
}
