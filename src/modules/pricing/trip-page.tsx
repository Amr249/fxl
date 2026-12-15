import { notFound } from 'next/navigation';
import { PageHead } from '@/ui';
import { pricingDict } from './i18n';
import { addDays, EMPTY_TRIP, type Cur, type TripInput } from './parse';
import { PRICE_PORTS, type PriceLang } from './ports';
import { pricingRepo, pricingToday } from './repo';
import { TripCommands, TripForm } from './trip-form';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uniq = (list: string[]) => [...new Set(list.filter(Boolean))];

/**
 * The page that adds a trip (no `id`) or edits one, shared by the admin page and the price updater's desk.
 * `from` starts a new trip as next week's copy of another one: same route, line and prices, both dates a week later.
 */
export async function TripPage({ lang, locale, base, id, from }: { lang: PriceLang; locale: string; base: string; id?: string; from?: string }) {
  const t = pricingDict(lang);
  const source = id ?? from;
  if (id && !UUID.test(id)) notFound();
  const [outline, row] = await Promise.all([pricingRepo.outline(), source && UUID.test(source) ? pricingRepo.trip(source) : null]);
  if (id && !row) notFound();
  const trip: TripInput = row ? {
    destPort: row.destPort, loadPort: row.loadPort, carrier: row.carrier,
    departOn: id ? row.departOn : addDays(row.departOn, 7), arriveOn: row.arriveOn && !id ? addDays(row.arriveOn, 7) : row.arriveOn,
    price20: row.price20, price20Cur: row.price20Cur as Cur, price40: row.price40, price40Cur: row.price40Cur as Cur,
    acdFee: row.acdFee, acdCur: row.acdCur as Cur, truckingFee: row.truckingFee, truckingCur: row.truckingCur as Cur, portFee: row.portFee, portCur: row.portCur as Cur, note: row.note,
  } : EMPTY_TRIP;
  const codes = (kind: 'load' | 'dest') => PRICE_PORTS.filter((p) => p.kind === kind).map((p) => p.code);
  const lists = {
    dests: uniq([...codes('dest'), ...outline.map((o) => o.destPort)]), loads: uniq([...codes('load'), ...outline.map((o) => o.loadPort)]),
    carriers: uniq(outline.map((o) => o.carrier)).sort(),
  };
  return (
    <>
      <PageHead title={id ? t.wizard.editTitle : t.wizard.newTitle} back={{ href: base, label: t.trips }} />
      <TripForm lang={lang} locale={locale} base={base} id={id} trip={trip} lists={lists} today={pricingToday()} />
      {id && row && <TripCommands lang={lang} locale={locale} base={base} id={id} hidden={row.hidden} />}
    </>
  );
}
