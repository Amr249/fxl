import { z } from 'zod';
import { DEST_COUNTRIES, HOME_COUNTRIES } from '@/lib/countries';
import { base, CURRENCIES, dateStr, id, needer, opt, short } from '@/modules/orders/schema';

export const SIMPLE_TYPES = ['sourcing', 'visit', 'car', 'equipment'] as const;
export type SimpleType = (typeof SIMPLE_TYPES)[number];
export const isSimpleType = (t: string): t is SimpleType => (SIMPLE_TYPES as readonly string[]).includes(t);

export const UNITS = ['piece', 'set', 'carton', 'kg', 'ton', 'meter', 'sqm', 'container'] as const;
export const VISIT_SERVICES = ['translator', 'hotel', 'pickup', 'transport', 'invitation'] as const;
export const EQUIPMENT_KINDS = ['machine', 'line', 'crane', 'other'] as const;
export const MAX_LINKS = 5;
export const MAX_VISIT_DAYS = 60;
/** Inner size of a 40' High Cube (m) and its usual payload (t): beyond this the cargo needs special equipment. */
export const STD_CONTAINER = { l: 12.03, w: 2.35, h: 2.69, t: 26 };

/** Customs clearance is only offered where FXL has its own team (Saudi Arabia, Sudan). */
export const clearsCustoms = (country: string) => (HOME_COUNTRIES as readonly string[]).includes(country);

const int = (min: number, max: number) => z.coerce.number({ error: 'number' }).int({ error: 'number' }).min(min, { error: 'number' }).max(max, { error: 'number' }).optional();
const num = (min: number, max: number) => z.coerce.number({ error: 'number' }).min(min, { error: 'number' }).max(max, { error: 'number' }).optional();
const yesNo = z.enum(['yes', 'no']).optional();
const amount = z.coerce.number({ error: 'number' }).min(0, { error: 'number' }).max(1e11, { error: 'number' }).optional();
const country = z.enum(DEST_COUNTRIES).default('SA');
const days = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

/** Product & supplier sourcing. `today` (YYYY-MM-DD, Riyadh) is passed in so the date check is testable. */
export const sourcingSchema = (today: string) => z
  .object({
    ...base,
    productName: short,
    specs: opt,
    qty: int(1, 100_000_000),
    unit: z.enum(UNITS).default('piece'),
    targetPrice: amount,
    currency: z.enum(CURRENCIES).default('USD'),
    manufacturing: z.enum(['ready', 'custom']).optional(),
    customisation: opt,
    certificates: short,
    links: z.array(z.string().trim().max(1000)).max(MAX_LINKS).default([]).transform((l) => l.filter(Boolean)),
    samples: yesNo,
    destCountry: country,
    destCityId: id.optional(),
    neededBy: dateStr,
  })
  .superRefine((v, ctx) => {
    const need = needer(ctx);
    v.links.forEach((l, i) => need(/^https?:\/\/\S+$/i.test(l), ['links', i], 'link'));
    if (v.neededBy) need(v.neededBy >= today, 'neededBy', 'pastDate');
    if (v.intent === 'draft') return;
    need(v.prohibitedAck, 'prohibitedAck', 'prohibited');
    need(!!v.productName, 'productName', 'productName');
    need(!!v.specs, 'specs', 'specs');
    need(!!v.qty, 'qty', 'qty');
    need(!!v.manufacturing, 'manufacturing', 'manufacturing');
    if (v.manufacturing === 'custom') need(!!v.customisation, 'customisation', 'customisation');
    need(!!v.samples, 'samples', 'samples');
  });

/** Factory / trade fair visit in China. */
export const visitSchema = (today: string) => z
  .object({
    ...base,
    purpose: z.enum(['factories', 'fair', 'both']).optional(),
    cnCityId: id.optional(),
    fairName: short,
    fromDate: dateStr,
    toDate: dateStr,
    travellers: int(1, 50),
    services: z.array(z.enum(VISIT_SERVICES)).max(VISIT_SERVICES.length).default([]).transform((s) => [...new Set(s)]),
    interests: opt,
  })
  .superRefine((v, ctx) => {
    const need = needer(ctx);
    if (v.fromDate) need(v.fromDate >= today, 'fromDate', 'pastDate');
    if (v.toDate) need(v.toDate >= today, 'toDate', 'pastDate');
    if (v.fromDate && v.toDate) {
      need(v.toDate >= v.fromDate, 'toDate', 'dateOrder');
      need(days(v.fromDate, v.toDate) < MAX_VISIT_DAYS, 'toDate', 'tripLong');
    }
    if (v.intent === 'draft') return;
    need(v.prohibitedAck, 'prohibitedAck', 'prohibited');
    need(!!v.purpose, 'purpose', 'purpose');
    need(!!v.cnCityId, 'cnCityId', 'cnCity');
    need(!!v.fromDate, 'fromDate', 'fromDate');
    need(!!v.toDate, 'toDate', 'toDate');
    need(!!v.travellers, 'travellers', 'travellers');
    need(!!v.interests, 'interests', 'interests');
  });

/** Car import (new or used), by container or RO-RO. `year` is the current year, for the model-year check. */
export const carSchema = (year: number) => z
  .object({
    ...base,
    condition: z.enum(['new', 'used']).optional(),
    make: short,
    model: short,
    year: int(1950, year + 1),
    qty: int(1, 500),
    vin: z.string().trim().max(30).optional().transform((v) => v?.replace(/[\s-]/g, '').toUpperCase() || undefined),
    purchase: z.enum(['fxl', 'bought']).optional(),
    sellerName: short,
    sellerContact: short,
    shipMethod: z.enum(['container', 'roro']).optional(),
    destCountry: country,
    portId: id.optional(),
    customs: yesNo,
    budget: amount,
    currency: z.enum(CURRENCIES).default('USD'),
  })
  .superRefine((v, ctx) => {
    const need = needer(ctx);
    if (v.vin) need(/^[A-HJ-NPR-Z0-9]{17}$/.test(v.vin), 'vin', 'vin');
    if (v.intent === 'draft') return;
    need(v.prohibitedAck, 'prohibitedAck', 'prohibited');
    need(!!v.condition, 'condition', 'condition');
    need(!!v.make, 'make', 'make');
    need(!!v.model, 'model', 'model');
    need(!!v.year, 'year', 'year');
    need(!!v.qty, 'qty', 'qty');
    need(!!v.purchase, 'purchase', 'purchase');
    need(!!v.shipMethod, 'shipMethod', 'method');
    need(!!v.portId, 'portId', 'port');
    if (clearsCustoms(v.destCountry)) need(!!v.customs, 'customs', 'customs');
  });

/** Heavy equipment / production line. Size and weight are of the largest piece. */
export const equipmentSchema = (today: string) => z
  .object({
    ...base,
    description: opt,
    kind: z.enum(EQUIPMENT_KINDS).optional(),
    qty: int(1, 1000),
    lengthM: num(0.01, 100),
    widthM: num(0.01, 30),
    heightM: num(0.01, 30),
    weightT: num(0.001, 2000),
    purchased: yesNo,
    supplierName: short,
    inspection: yesNo,
    readyDate: dateStr,
    destCountry: country,
    deliverTo: z.enum(['city', 'port']).optional(),
    destCityId: id.optional(),
    portId: id.optional(),
    customs: yesNo,
  })
  .superRefine((v, ctx) => {
    const need = needer(ctx);
    if (v.readyDate) need(v.readyDate >= today, 'readyDate', 'pastDate');
    if (v.intent === 'draft') return;
    need(v.prohibitedAck, 'prohibitedAck', 'prohibited');
    need(!!v.description, 'description', 'description');
    need(!!v.kind, 'kind', 'kind');
    need(!!v.qty, 'qty', 'qty');
    need(!!v.lengthM, 'lengthM', 'dims');
    need(!!v.widthM, 'widthM', 'dims');
    need(!!v.heightM, 'heightM', 'dims');
    need(!!v.weightT, 'weightT', 'weight');
    need(!!v.purchased, 'purchased', 'purchased');
    if (v.purchased === 'yes') need(!!v.supplierName, 'supplierName', 'supplier');
    need(!!v.inspection, 'inspection', 'inspection');
    need(!!v.deliverTo, 'deliverTo', 'deliverTo');
    if (v.deliverTo === 'city') need(!!v.destCityId, 'destCityId', 'destCity');
    if (v.deliverTo === 'port') need(!!v.portId, 'portId', 'port');
    if (clearsCustoms(v.destCountry)) need(!!v.customs, 'customs', 'customs');
  });

export type SourcingInput = z.infer<ReturnType<typeof sourcingSchema>>;
export type VisitInput = z.infer<ReturnType<typeof visitSchema>>;
export type CarInput = z.infer<ReturnType<typeof carSchema>>;
export type EquipmentInput = z.infer<ReturnType<typeof equipmentSchema>>;
export type SimpleInput = SourcingInput | VisitInput | CarInput | EquipmentInput;

type BaseKeys = 'intent' | 'idempotencyKey' | 'notes' | 'prohibitedAck';
/** What is stored in orders.details for each type (the form answers without the shared fields). */
export type SourcingDetails = Omit<SourcingInput, BaseKeys>;
export type VisitDetails = Omit<VisitInput, BaseKeys>;
export type CarDetails = Omit<CarInput, BaseKeys>;
export type EquipmentDetails = Omit<EquipmentInput, BaseKeys>;

/** True when the largest piece does not fit a standard 40' HC container or is over its payload. */
export const isOversize = (d: { lengthM?: number; widthM?: number; heightM?: number; weightT?: number }) =>
  (d.lengthM ?? 0) > STD_CONTAINER.l || (d.widthM ?? 0) > STD_CONTAINER.w || (d.heightM ?? 0) > STD_CONTAINER.h || (d.weightT ?? 0) > STD_CONTAINER.t;
