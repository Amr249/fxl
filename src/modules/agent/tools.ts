import 'server-only';
import { and, asc, desc, eq, ilike, or, sql } from 'drizzle-orm';
import type { BetaTool } from '@anthropic-ai/sdk/resources/beta/messages/messages';
import { z } from 'zod';
import { getDb, schema as s } from '@/db';
import { getDict } from '@/lib/i18n';
import { ordersRepo } from '@/modules/orders/repo';
import { visibleCategories, visibleProducts } from '@/modules/store/catalog';
import { createTicket } from '@/modules/support/service';
import { checkPlaces, draftPatch, mergeDraft, missing, summary, UPLOAD_KINDS, type Draft } from './draft';
import { agentRepo, type AgentUi, type ChatRow } from './repo';

// What the customer agent can look at and do. Every tool works for the signed-in customer only: their own orders, their own
// draft, FXL's public information. Nothing here sends a request: the customer does that with the confirm button.

export type ToolCtx = {
  customer: { id: string; fullName: string; accountCode: string };
  chat: ChatRow;
  locale: string;
  /** Where staff open the conversation (staff address + path). */
  staffLink: string;
};
type Tool = { def: BetaTool; input: z.ZodType; run: (ctx: ToolCtx, input: never) => Promise<unknown> };

const obj = (properties: Record<string, unknown>, required: string[] = []) => ({ type: 'object' as const, properties, required, additionalProperties: false });
const text = (t: { ar: string; en?: string; zh?: string } | null | undefined, locale: string) => (t ? (locale === 'zh' ? t.zh || t.en || t.ar : locale === 'en' ? t.en || t.ar : t.ar) : '');
const cut = (v: string, n: number) => (v.length > n ? `${v.slice(0, n)}…` : v);
const words = (q: string) => [...new Set(q.toLowerCase().split(/[\s,.;:!?؟،()"'«»]+/).filter((w) => w.length > 1))].slice(0, 8);

async function setUi(ctx: ToolCtx, patch: AgentUi) {
  const ui = { ...(ctx.chat.ui as AgentUi), ...patch };
  ctx.chat.ui = ui as Record<string, unknown>;
  await agentRepo.setUi(ctx.chat.id, ui);
}

const TOOLS: Record<string, Tool> = {
  search_knowledge: {
    def: {
      name: 'search_knowledge',
      description: 'Search FXL\'s own information (services, how shipping works, terms, prohibited goods, payment, documents, warehouses, FAQ). This is the ONLY source for facts about FXL. Search before answering any question about FXL, its services, rules or terms; try other words if nothing matches. If nothing answers the question, you do not know it.',
      input_schema: obj({ query: { type: 'string', description: 'The words to look for, in the customer\'s language and in Arabic/English if different.' } }, ['query']),
    },
    input: z.object({ query: z.string().trim().min(1).max(300) }),
    run: async (_ctx, { query }: { query: string }) => {
      const db = await getDb();
      const a = s.assistantArticles;
      const ws = words(query);
      const base = and(eq(a.active, true), eq(a.audience, 'both'));
      const score = sql<number>`(${sql.join(ws.map((w) => sql`(case when ${a.title} ilike ${`%${w}%`} then 3 else 0 end + case when ${a.body} ilike ${`%${w}%`} then 1 else 0 end)`), sql` + `)})`;
      const rows = ws.length
        ? await db.select({ title: a.title, body: a.body }).from(a)
          .where(and(base, or(...ws.flatMap((w) => [ilike(a.title, `%${w}%`), ilike(a.body, `%${w}%`)])))).orderBy(desc(score)).limit(4)
        : [];
      if (rows.length) return { found: rows.map((r) => ({ title: r.title, text: cut(r.body, 4000) })) };
      const titles = (await db.select({ title: a.title }).from(a).where(base).orderBy(asc(a.title)).limit(80)).map((r) => r.title);
      return { found: [], note: 'Nothing matched. These are all the topics FXL has written; search again with words from one of them if it fits, otherwise you do not know the answer.', topics: titles };
    },
  },

  list_services: {
    def: { name: 'list_services', description: 'The services FXL offers in the portal, with their names. For what a service includes or how it works, use search_knowledge.', input_schema: obj({}) },
    input: z.object({}),
    run: async (ctx) => {
      const sv = getDict(ctx.locale).services as Record<string, string[]>;
      return {
        services: Object.entries(sv).filter(([k]) => k !== 'support').map(([key, [name, line]]) => ({ key, name, line })),
        note: 'Only international shipping requests can be prepared in this chat for now. For the other services, give the customer the link to start it in the portal: /orders/new or hand them to an employee.',
      };
    },
  },

  browse_store: {
    def: {
      name: 'browse_store',
      description: 'FXL\'s product store (products FXL can source and ship). Without arguments: the categories. With a category slug or search words: up to 6 products, which the chat also shows as cards with pictures. Use it when the customer wants product ideas or asks about a product.',
      input_schema: obj({ category: { type: 'string', description: 'Category slug from an earlier call.' }, query: { type: 'string', description: 'Search words.' } }),
    },
    input: z.object({ category: z.string().trim().max(80).optional(), query: z.string().trim().max(120).optional() }),
    run: async (ctx, { category, query }: { category?: string; query?: string }) => {
      if (!category && !query) {
        const cats = await visibleCategories();
        return { categories: cats.map((c) => ({ slug: c.slug, name: text(c.name, ctx.locale) })) };
      }
      const rows = (await visibleProducts({ category, q: query })).slice(0, 6);
      const products = rows.map((p) => ({ slug: p.slug, name: text(p.name, ctx.locale), summary: cut(text(p.summary, ctx.locale), 200), image: p.images[0] ?? null, category: text(p.category.name, ctx.locale) }));
      await setUi(ctx, { products });
      return {
        products: rows.map((p) => ({ slug: p.slug, name: text(p.name, ctx.locale), summary: cut(text(p.summary, ctx.locale), 400), brand: p.brand, features: (ctx.locale === 'en' ? p.features?.en : null) ?? p.features?.ar ?? [], link: `/${ctx.locale}/products/${p.slug}` })),
        note: products.length ? 'The chat shows these as cards under your answer; do not repeat every detail. Prices are given by FXL on a quote request from the product page.' : 'No product matched.',
      };
    },
  },

  my_orders: {
    def: { name: 'my_orders', description: 'The customer\'s latest requests (newest first) with their status, and their shipments on the way.', input_schema: obj({}) },
    input: z.object({}),
    run: async (ctx) => {
      const st = getDict(ctx.locale).orders.status as Record<string, string>;
      const [rows, ships] = await Promise.all([ordersRepo.list(ctx.customer.id, { limit: 15 }), ordersRepo.activeShipments(ctx.customer.id)]);
      return {
        orders: rows.map((r) => ({ orderNo: r.orderNo, type: r.type, status: st[r.status] ?? r.status, destination: ctx.locale === 'ar' ? r.destAr : r.destEn, created: r.createdAt.toISOString().slice(0, 10), link: `/${ctx.locale}/orders/${r.id}` })),
        shipmentsOnTheWay: ships.map((x) => ({ trackingNo: x.trackingNo, stage: x.stage, eta: x.eta ? String(x.eta).slice(0, 10) : null, destination: ctx.locale === 'ar' ? x.destAr : x.destEn, link: `/${ctx.locale}/shipments/${x.id}` })),
      };
    },
  },

  get_order: {
    def: { name: 'get_order', description: 'One of the customer\'s requests by its number (e.g. SH-2612-8194): status, history and shipment.', input_schema: obj({ orderNo: { type: 'string' } }, ['orderNo']) },
    input: z.object({ orderNo: z.string().trim().min(3).max(40) }),
    run: async (ctx, { orderNo }: { orderNo: string }) => {
      const db = await getDb();
      const [o] = await db.select({ id: s.orders.id }).from(s.orders).where(and(eq(s.orders.customerId, ctx.customer.id), ilike(s.orders.orderNo, orderNo.toUpperCase()))).limit(1);
      if (!o) return { error: 'not_found', note: 'No request with this number in this customer\'s account.' };
      const d = await ordersRepo.detail(ctx.customer.id, o.id);
      if (!d) return { error: 'not_found' };
      const st = getDict(ctx.locale).orders.status as Record<string, string>;
      const [ship] = await db.select({ trackingNo: s.shipments.trackingNo, stage: s.shipments.stage, eta: s.shipments.eta }).from(s.shipments).where(eq(s.shipments.orderId, o.id)).limit(1);
      return {
        orderNo: d.order.orderNo, type: d.order.type, status: st[d.order.status] ?? d.order.status, created: d.order.createdAt.toISOString().slice(0, 10),
        destination: ctx.locale === 'ar' ? d.destAr : d.destEn, origin: ctx.locale === 'ar' ? d.originAr : d.originEn, mode: d.ship?.mode, seaMethod: d.ship?.seaMethod,
        history: d.history.slice(-6).map((h) => ({ status: st[h.toStatus] ?? h.toStatus, at: h.createdAt.toISOString().slice(0, 10) })),
        shipment: ship ? { trackingNo: ship.trackingNo, stage: ship.stage, eta: ship.eta ? String(ship.eta).slice(0, 10) : null } : null,
        link: `/${ctx.locale}/orders/${o.id}`,
      };
    },
  },

  find_place: {
    def: {
      name: 'find_place',
      description: 'Look up the id of a city or port for the shipping request. kind: china_city (pickup city in China), destination_city, port (sea/dry port), airport. Countries for destination: SA, SD, AE, QA, KW, OM.',
      input_schema: obj({
        kind: { type: 'string', enum: ['china_city', 'destination_city', 'port', 'airport'] },
        country: { type: 'string', description: 'Destination country code (not needed for china_city).' },
        query: { type: 'string', description: 'City or port name, Arabic or English. Empty lists the first ones.' },
      }, ['kind']),
    },
    input: z.object({ kind: z.enum(['china_city', 'destination_city', 'port', 'airport']), country: z.string().trim().toUpperCase().max(2).optional(), query: z.string().trim().max(80).optional() }),
    run: async (_ctx, { kind, country, query }: { kind: string; country?: string; query?: string }) => {
      const db = await getDb();
      const q = query ? `%${query}%` : null;
      if (kind === 'china_city' || kind === 'destination_city') {
        const c = kind === 'china_city' ? 'CN' : country;
        if (!c) return { error: 'country', note: 'Give the destination country code.' };
        const t = s.cities;
        const rows = await db.select({ id: t.id, ar: t.nameAr, en: t.nameEn, region: t.regionEn }).from(t)
          .where(and(eq(t.country, c), q ? or(ilike(t.nameAr, q), ilike(t.nameEn, q), ilike(t.region, q), ilike(t.regionEn, q)) : undefined)).orderBy(asc(t.id)).limit(12);
        return { places: rows, note: rows.length ? undefined : 'No match. Try another spelling, or ask the customer for the nearest big city.' };
      }
      if (!country) return { error: 'country', note: 'Give the destination country code.' };
      const t = s.ports;
      const rows = await db.select({ id: t.id, ar: t.nameAr, en: t.nameEn, kind: t.kind }).from(t)
        .where(and(eq(t.country, country), kind === 'airport' ? eq(t.kind, 'air') : sql`${t.kind} <> 'air'`, q ? or(ilike(t.nameAr, q), ilike(t.nameEn, q), ilike(t.code, q)) : undefined)).orderBy(asc(t.id)).limit(12);
      return { places: rows };
    },
  },

  update_shipping_draft: {
    def: {
      name: 'update_shipping_draft',
      description: 'Save the customer\'s answers into the shipping request being prepared in this chat. Send only the fields you learned (null clears one). Returns the request so far and what is still missing. City and port ids come from find_place. Files are not set here: the customer uploads them with the upload buttons (request_upload).',
      input_schema: obj({
        fields: {
          type: 'object', additionalProperties: false,
          properties: {
            destCountry: { type: ['string', 'null'], enum: ['SA', 'SD', 'AE', 'QA', 'KW', 'OM', null] },
            destCityId: { type: ['integer', 'null'] }, cnCityId: { type: ['integer', 'null'] },
            mode: { type: ['string', 'null'], enum: ['sea', 'air', null] },
            seaMethod: { type: ['string', 'null'], enum: ['lcl', 'fcl', null], description: 'lcl = shared container, fcl = full container' },
            containers: { type: ['array', 'null'], items: { type: 'object', additionalProperties: false, properties: { type: { type: 'string', enum: ['20GP', '40GP', '40HC', '45HC'] }, qty: { type: 'integer' } }, required: ['type', 'qty'] } },
            delivery: { type: ['string', 'null'], enum: ['door', 'port', 'airport', null] },
            portId: { type: ['integer', 'null'] },
            cargoDescription: { type: ['string', 'null'], description: 'What the goods are, rough quantity, weight or volume if known.' },
            isConsolidation: { type: ['string', 'null'], enum: ['yes', 'no', null], description: 'Goods from more than one supplier?' },
            supplierCount: { type: ['integer', 'null'] },
            packingMethod: { type: ['string', 'null'], enum: ['files', 'contact', null], description: 'files = the customer uploads the packing list; contact = FXL contacts the supplier for it' },
            supplierName: { type: ['string', 'null'] }, supplierPhone: { type: ['string', 'null'], description: 'Phone or WeChat' }, supplierNotes: { type: ['string', 'null'] },
            paySupplier: { type: ['string', 'null'], enum: ['yes', 'no', null], description: 'yes = FXL pays the Chinese supplier for the customer' },
            sp_beneficiary: { type: ['string', 'null'] }, sp_method: { type: ['string', 'null'], enum: ['bank', 'alipay', 'wechat', null] },
            sp_bankName: { type: ['string', 'null'] }, sp_accountNo: { type: ['string', 'null'] }, sp_swift: { type: ['string', 'null'] }, sp_bankAddress: { type: ['string', 'null'] },
            sp_walletId: { type: ['string', 'null'] }, sp_amount: { type: ['number', 'null'] }, sp_currency: { type: ['string', 'null'], enum: ['USD', 'CNY', 'SAR', 'SDG', null] },
            madeInChinaLabel: { type: ['boolean', 'null'] }, reinforcedPacking: { type: ['boolean', 'null'] },
            notes: { type: ['string', 'null'] },
          },
        },
      }, ['fields']),
    },
    input: z.object({ fields: draftPatch }),
    run: async (ctx, { fields }: { fields: z.infer<typeof draftPatch> }) => {
      if (ctx.chat.orderId) return { error: 'already_sent', note: 'This chat already sent its request. Start a new request in a new chat.' };
      const next = mergeDraft(ctx.chat.draft as Draft, fields);
      const wrong = await checkPlaces(next);
      if (wrong) return { error: 'place', note: wrong };
      ctx.chat.draft = next as Record<string, unknown>;
      await agentRepo.setDraft(ctx.chat.id, next);
      return { saved: true, missing: missing(next) };
    },
  },

  get_shipping_draft: {
    def: { name: 'get_shipping_draft', description: 'The shipping request prepared so far in this chat, the files the customer uploaded, and what is still missing.', input_schema: obj({}) },
    input: z.object({}),
    run: async (ctx) => {
      const d = ctx.chat.draft as Draft;
      const { key: _key, ...fields } = d;
      return { request: fields, missing: missing(d), sent: !!ctx.chat.orderId };
    },
  },

  offer_choices: {
    def: {
      name: 'offer_choices',
      description: 'Show buttons under your answer for a question with a few fixed answers (2 to 6), so the customer taps instead of typing. Write the question in your answer as well. The tapped text comes back as the customer\'s message.',
      input_schema: obj({ options: { type: 'array', items: { type: 'string' }, description: 'Short labels in the customer\'s language.' } }, ['options']),
    },
    input: z.object({ options: z.array(z.string().trim().min(1).max(60)).min(2).max(6) }),
    run: async (ctx, { options }: { options: string[] }) => { await setUi(ctx, { choices: options }); return { shown: true }; },
  },

  request_upload: {
    def: {
      name: 'request_upload',
      description: 'Show upload buttons for the documents the request needs. Kinds: packing (packing list), supplier_invoice (commercial invoice), purchase_invoice, origin (certificate of origin), supplier_qr (supplier payment QR picture). After a file is uploaded you get a message saying so.',
      input_schema: obj({ kinds: { type: 'array', items: { type: 'string', enum: [...UPLOAD_KINDS] } } }, ['kinds']),
    },
    input: z.object({ kinds: z.array(z.enum(UPLOAD_KINDS)).min(1).max(5) }),
    run: async (ctx, { kinds }: { kinds: string[] }) => { await setUi(ctx, { upload: [...new Set(kinds)] }); return { shown: true }; },
  },

  prepare_confirmation: {
    def: {
      name: 'prepare_confirmation',
      description: 'When the request is complete: shows the customer a summary card with a Confirm button. Only the customer\'s press sends it to FXL for pricing; you cannot send it. Returns what is missing instead if it is not complete.',
      input_schema: obj({}),
    },
    input: z.object({}),
    run: async (ctx) => {
      if (ctx.chat.orderId) return { error: 'already_sent' };
      const d = ctx.chat.draft as Draft;
      const left = missing(d);
      if (left.length) return { complete: false, missing: left };
      const wrong = await checkPlaces(d);
      if (wrong) return { error: 'place', note: wrong };
      await setUi(ctx, { confirm: await summary(d, ctx.locale) });
      return { complete: true, note: 'The confirm card is shown. Ask the customer to check it, tick the prohibited goods box and press Confirm. Do not say it was sent.' };
    },
  },

  handoff_to_staff: {
    def: {
      name: 'handoff_to_staff',
      description: 'Hand the conversation to an FXL employee: when the customer asks for a person, when they are upset or have a complaint, or when you cannot help. An employee replies in this same chat. Write a short summary for the employee (in Arabic) of what the customer wants and what is done.',
      input_schema: obj({ reason: { type: 'string', description: 'One line: why.' }, summary: { type: 'string', description: 'For the employee, in Arabic: what the customer needs, details collected, open questions.' } }, ['reason', 'summary']),
    },
    input: z.object({ reason: z.string().trim().min(2).max(300), summary: z.string().trim().min(5).max(3000) }),
    run: async (ctx, { reason, summary: sum }: { reason: string; summary: string }) => {
      if (ctx.chat.ticketId) return { done: true, note: 'Already with an employee.' };
      const r = await createTicket(ctx.customer, {
        subject: `المساعد الذكي: ${reason}`.slice(0, 160), category: 'other', files: [],
        body: `${sum}\n\n— حوّل المساعد الذكي هذه المحادثة إلى موظف. المحادثة كاملة: ${ctx.staffLink}`.slice(0, 5000),
      }, undefined, { type: 'agent.handoff', payload: { chatId: ctx.chat.id, subject: reason.slice(0, 120), preview: sum.slice(0, 280) } });
      if (!r.ok) return { error: 'failed', note: 'Could not reach the team. Give the customer the support page link: /support/new' };
      ctx.chat.ticketId = r.value.id;
      ctx.chat.status = 'human';
      await agentRepo.update(ctx.chat.id, { ticketId: r.value.id, status: 'human' });
      return { done: true, ticketNo: r.value.ticketNo, note: 'Tell the customer an FXL employee will reply in this chat (working hours), and that they can keep writing here.' };
    },
  },

  report_unknown: {
    def: {
      name: 'report_unknown',
      description: 'Record a question you could not answer from FXL\'s information, so the team adds the answer. Use it every time you have to say you do not know.',
      input_schema: obj({ question: { type: 'string' } }, ['question']),
    },
    input: z.object({ question: z.string().trim().min(3).max(1000) }),
    run: async (ctx, { question }: { question: string }) => { await agentRepo.addGap(ctx.chat.id, question); return { recorded: true }; },
  },
};

/** The tools as the model sees them. Fixed order, so the start of every call stays the same (prompt cache). */
export const agentTools = (): BetaTool[] => Object.values(TOOLS).map((t) => ({ ...t.def, eager_input_streaming: true }));

/** Runs one tool call. Bad input (incomplete or wrong) comes back as an error the model can correct. */
export async function runTool(ctx: ToolCtx, name: string, raw: unknown): Promise<{ out: unknown; error: boolean }> {
  const t = TOOLS[name];
  if (!t) return { out: { error: 'unknown_tool' }, error: true };
  const p = t.input.safeParse(raw ?? {});
  if (!p.success) return { out: { error: 'invalid_input', issues: p.error.issues.slice(0, 5).map((i) => `${i.path.join('.')}: ${i.message}`) }, error: true };
  try {
    return { out: await t.run(ctx, p.data as never), error: false };
  } catch (e) {
    console.error('[agent] tool', name, e instanceof Error ? `${e.name}: ${e.message}` : 'failed');
    return { out: { error: 'failed' }, error: true };
  }
}
