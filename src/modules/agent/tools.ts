import 'server-only';
import { and, asc, eq, ilike, or, sql } from 'drizzle-orm';
import type { BetaTool } from '@anthropic-ai/sdk/resources/beta/messages/messages';
import { z } from 'zod';
import { getDb, schema as s } from '@/db';
import { getDict } from '@/lib/i18n';
import { ordersRepo } from '@/modules/orders/repo';
import { visibleCategories, visibleProducts } from '@/modules/store/catalog';
import { REJECT_REASONS } from '@/modules/quotes/service';
import { createTicket } from '@/modules/support/service';
import { addressesOf, answerableQuote, customerHabits, customerOwner, earlierDraft, needsMe, ownOrder, shipmentEvents, workingHours } from './account';
import { checkPlaces, draftPatch, mergeDraft, missing, summary, UPLOAD_KINDS, type Draft } from './draft';
import { AGENT_SERVICES, checkServicePlaces, formatProblems, isAgentService, serviceGuide, serviceMissing, serviceName, serviceSummary } from './services';
import { searchKnowledge } from './knowledge';
import { kindOfReading, readOne, readUpload } from './read-file';
import { agentRepo, type AgentUi, type ChatRow } from './repo';
import { ordersRepo as ordersRepoForAddress } from '@/modules/orders/repo';

// What the customer agent can look at and do. Every tool works for the signed-in customer only: their own orders, their own
// draft, FXL's public information. Nothing here sends a request: the customer does that with the confirm button.

export type ToolCtx = {
  customer: { id: string; fullName: string; accountCode: string };
  chat: ChatRow;
  locale: string;
  /** Automatic tests (app/api/agent/eval): tools that would alert staff or record a gap only pretend to. */
  dryRun?: boolean;
  /** Where staff open the conversation (staff address + path). */
  staffLink: string;
};
type Tool = { def: BetaTool; input: z.ZodType; run: (ctx: ToolCtx, input: never) => Promise<unknown> };

const obj = (properties: Record<string, unknown>, required: string[] = []) => ({ type: 'object' as const, properties, required, additionalProperties: false });
const text = (t: { ar: string; en?: string; zh?: string } | null | undefined, locale: string) => (t ? (locale === 'zh' ? t.zh || t.en || t.ar : locale === 'en' ? t.en || t.ar : t.ar) : '');
const cut = (v: string, n: number) => (v.length > n ? `${v.slice(0, n)}…` : v);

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
      const r = await searchKnowledge(query);
      if (r.found.length) return { found: r.found, note: 'Answer only from these texts. If they do not contain the answer, you do not know it.' };
      return { found: [], note: 'No article answers this. These are all the topics FXL has written; search again only if one of them clearly fits, otherwise you do not know the answer.', topics: r.topics };
    },
  },

  list_services: {
    def: { name: 'list_services', description: 'The services FXL offers in the portal, with their names. For what a service includes or how it works, use search_knowledge.', input_schema: obj({}) },
    input: z.object({}),
    run: async (ctx) => {
      const sv = getDict(ctx.locale).services as Record<string, string[]>;
      return {
        services: Object.entries(sv).filter(([k]) => k !== 'support').map(([key, [name, line]]) => ({ key, name, line })),
        note: 'Every one of these requests can be prepared in this chat: call start_request with its type (shipping, customs, purchase, transport, sourcing, inspection, supplier_payment, visit, car, equipment).',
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
    def: { name: 'get_order', description: 'One of the customer\'s requests by its number (as my_orders or the customer gives it): status, history, what FXL asked (needs action), the quote waiting for an answer, and the shipment with its real tracking events.', input_schema: obj({ orderNo: { type: 'string' } }, ['orderNo']) },
    input: z.object({ orderNo: z.string().trim().min(3).max(40) }),
    run: async (ctx, { orderNo }: { orderNo: string }) => {
      const db = await getDb();
      const [o] = await db.select({ id: s.orders.id }).from(s.orders).where(and(eq(s.orders.customerId, ctx.customer.id), ilike(s.orders.orderNo, orderNo.toUpperCase()))).limit(1);
      if (!o) return { error: 'not_found', note: 'No request with this number in this customer\'s account.' };
      const d = await ordersRepo.detail(ctx.customer.id, o.id);
      if (!d) return { error: 'not_found' };
      const st = getDict(ctx.locale).orders.status as Record<string, string>;
      const [shipment, quote] = await Promise.all([shipmentEvents(o.id, ctx.locale), d.order.status === 'quote_ready' ? answerableQuote(o.id) : null]);
      const asked = d.order.status === 'needs_action' ? [...d.history].reverse().find((h) => h.toStatus === 'needs_action')?.note ?? null : null;
      return {
        orderNo: d.order.orderNo, type: d.order.type, status: st[d.order.status] ?? d.order.status, created: d.order.createdAt.toISOString().slice(0, 10),
        destination: ctx.locale === 'ar' ? d.destAr : d.destEn, origin: ctx.locale === 'ar' ? d.originAr : d.originEn, mode: d.ship?.mode, seaMethod: d.ship?.seaMethod,
        history: d.history.slice(-6).map((h) => ({ status: st[h.toStatus] ?? h.toStatus, at: h.createdAt.toISOString().slice(0, 10) })),
        whatFxlAsked: asked,
        quote: quote ? { total: Number(quote.total), currency: quote.currency, validUntil: quote.validUntil?.toISOString().slice(0, 10) ?? null, fxlNote: quote.notes } : null,
        shipment,
        note: shipment ? 'Shipment facts come only from these events; never guess where it is or when it arrives beyond the eta given.' : undefined,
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
            packingMethod: { type: ['string', 'null'], enum: ['template', 'contact', null], description: 'template = the customer fills and uploads the FXL Excel packing template; contact = FXL contacts the supplier for it' },
            supplierName: { type: ['string', 'null'] }, supplierPhone: { type: ['string', 'null'], description: 'Supplier mobile number required for contact' }, supplierNotes: { type: ['string', 'null'] },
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
      if ((ctx.chat.draft as Draft).service) return { error: 'other_request', note: 'This chat is preparing another request type. Call start_request with type shipping first if the customer wants shipping instead.' };
      const next = mergeDraft(ctx.chat.draft as Draft, fields);
      const wrong = await checkPlaces(next);
      if (wrong) return { error: 'place', note: wrong };
      ctx.chat.draft = next as Record<string, unknown>;
      await agentRepo.setDraft(ctx.chat.id, next);
      return { saved: true, missing: missing(next) };
    },
  },

  get_shipping_draft: {
    def: { name: 'get_shipping_draft', description: 'The request prepared so far in this chat (shipping or another type), the files the customer uploaded, and what is still missing.', input_schema: obj({}) },
    input: z.object({}),
    run: async (ctx) => {
      const d = ctx.chat.draft as Draft;
      const { key: _key, ...fields } = d;
      return { type: d.service ?? 'shipping', request: fields, missing: isAgentService(d.service) ? serviceMissing(d.service, d) : missing(d), sent: !!ctx.chat.orderId };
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

  read_upload: {
    def: {
      name: 'read_upload',
      description: 'Read the file the customer just uploaded (the latest of that kind): what goods, how many cartons, weight, volume, supplier, totals, possibly restricted items, and what is missing. Call it after every "[upload]" message for that kind, then use what it says to fill the request.',
      input_schema: obj({ kind: { type: 'string', enum: [...UPLOAD_KINDS] } }, ['kind']),
    },
    input: z.object({ kind: z.enum(UPLOAD_KINDS) }),
    run: async (ctx, { kind }: { kind: (typeof UPLOAD_KINDS)[number] }) => readUpload(ctx.customer.id, ctx.chat.draft as Draft, kind),
  },

  read_attached: {
    def: {
      name: 'read_attached',
      description: 'Read every file the customer attached with the clip button (an "[upload] attached:" message), all at once: what each one is (packing list, invoice, certificate of origin, payment QR, B/L, product picture…) and what it says. Each file is then kept with the request as that kind of document. Call it right after such a message.',
      input_schema: obj({}),
    },
    input: z.object({}),
    run: async (ctx) => {
      const d = ctx.chat.draft as Draft;
      const inbox = (d.inbox ?? []).slice(-10);
      if (!inbox.length) return { error: 'no_file', note: 'No new attached file to read.' };
      const read = await Promise.all(inbox.map((f) => readOne(ctx.customer.id, f.id, null, d)));
      const files = { ...(d.files ?? {}) };
      const out = inbox.map((f, i) => {
        const r = read[i];
        const kind = kindOfReading(r.reading);
        files[kind] = [...(files[kind] ?? []).filter((x) => x.id !== f.id), f].slice(-5);
        return { file: f.name, keptAs: kind, ...(r.reading ? { reading: r.reading } : { error: r.error ?? 'unreadable' }) };
      });
      const next: Draft = { ...d, files, inbox: [] };
      ctx.chat.draft = next as Record<string, unknown>;
      await agentRepo.setDraft(ctx.chat.id, next);
      return {
        files: out,
        note: 'Tell the customer in a few short lines what each file is and what you read. When preparing a request, fill it from them (update_shipping_draft or update_request), without overwriting what the customer said; ask which is right when they differ. Say which documents are still missing, if any. Check possiblyRestricted items with search_knowledge. A file that could not be read is still kept; ask for a PDF, a clear picture or Excel only if its details matter. Figures are never a price or a promise.',
      };
    },
  },

  start_request: {
    def: {
      name: 'start_request',
      description: 'Choose the kind of request this chat prepares: shipping (international shipping from China), customs, purchase (buying on behalf), transport (inside one country), sourcing, inspection, supplier_payment, visit (factories / fair in China), car, equipment. Returns the fields that request needs. Shipping is then filled with update_shipping_draft, every other kind with update_request. Changing the kind clears the answers of the other kind (uploaded files stay).',
      input_schema: obj({ type: { type: 'string', enum: ['shipping', ...AGENT_SERVICES] } }, ['type']),
    },
    input: z.object({ type: z.enum(['shipping', ...AGENT_SERVICES]) }),
    run: async (ctx, { type }: { type: string }) => {
      if (ctx.chat.orderId) return { error: 'already_sent', note: 'This chat already sent its request. The customer starts the next one in a new chat (the "new chat" button).' };
      const d = ctx.chat.draft as Draft;
      const next: Draft = isAgentService(type)
        ? { key: d.key, files: d.files, inbox: d.inbox, service: type, form: d.service === type ? d.form ?? {} : {} }
        : (d.service ? { key: d.key, files: d.files, inbox: d.inbox } : d);
      ctx.chat.draft = next as Record<string, unknown>;
      await agentRepo.setDraft(ctx.chat.id, next);
      if (!isAgentService(type)) return { type, missing: missing(next), note: 'Fill it with update_shipping_draft, one answer at a time.' };
      return { type, name: serviceName(type, ctx.locale), fields: serviceGuide(type), missing: serviceMissing(type, next), note: 'Fill it with update_request, one question at a time. Ids of cities and ports come from find_place, addresses from my_addresses.' };
    },
  },

  update_request: {
    def: {
      name: 'update_request',
      description: 'Save the customer\'s answers into the request (other than shipping) chosen with start_request. Field names are the ones start_request listed. Send only what you learned; null clears a field. Returns what is still missing, or the values that are wrong (nothing is saved then).',
      input_schema: obj({ fields: { type: 'object', description: 'Field name to value, as listed by start_request.' } }, ['fields']),
    },
    input: z.object({ fields: z.record(z.string().max(40), z.unknown()) }),
    run: async (ctx, { fields }: { fields: Record<string, unknown> }) => {
      if (ctx.chat.orderId) return { error: 'already_sent' };
      const d = ctx.chat.draft as Draft;
      if (!isAgentService(d.service)) return { error: 'no_request', note: 'Call start_request first (for shipping use update_shipping_draft).' };
      const form = { ...(d.form ?? {}) };
      for (const [k, v] of Object.entries(fields)) { if (v === null || v === undefined || v === '') delete form[k]; else form[k] = v; }
      const next: Draft = { ...d, form };
      const bad = formatProblems(d.service, next);
      if (bad.length) return { saved: false, wrong: bad, note: 'Nothing was saved. Correct these values (ask the customer if needed).' };
      const wrong = await checkServicePlaces(form);
      if (wrong) return { saved: false, error: 'place', note: wrong };
      for (const k of ['addressId', 'dropoffAddressId']) {
        if (typeof form[k] === 'string' && !(await ordersRepoForAddress.addressOwned(ctx.customer.id, form[k] as string))) return { saved: false, error: 'address', note: `${k} is not one of the customer's addresses: use my_addresses.` };
      }
      ctx.chat.draft = next as Record<string, unknown>;
      await agentRepo.setDraft(ctx.chat.id, next);
      return { saved: true, missing: serviceMissing(d.service, next) };
    },
  },

  my_addresses: {
    def: { name: 'my_addresses', description: 'The customer\'s saved delivery addresses (for customs delivery and transport). If they have none, they add one in the portal: /account.', input_schema: obj({}) },
    input: z.object({}),
    run: async (ctx) => ({ addresses: await addressesOf(ctx.customer.id) }),
  },

  customer_profile: {
    def: {
      name: 'customer_profile',
      description: 'What the customer usually chooses (destination, China city, sea or air, delivery, suppliers from their last requests) and their unfinished requests (drafts in the portal and requests begun in earlier chats). Call it when the customer starts a new request, before asking questions.',
      input_schema: obj({}),
    },
    input: z.object({}),
    run: async (ctx) => ({
      ...(await customerHabits(ctx.customer.id, ctx.chat.id, ctx.locale)),
      note: 'Suggest the usual choices as one question ("the same as last time: …?") and save them only after the customer agrees. Mention an unfinished request and offer to continue it (continue_earlier_request for a chat; the link for a portal draft).',
    }),
  },

  continue_earlier_request: {
    def: { name: 'continue_earlier_request', description: 'Bring the request begun in one of the customer\'s earlier chats (chatId from customer_profile) into this chat, with its answers and files, to continue it here.', input_schema: obj({ chatId: { type: 'string' } }, ['chatId']) },
    input: z.object({ chatId: z.string().uuid() }),
    run: async (ctx, { chatId }: { chatId: string }) => {
      if (ctx.chat.orderId) return { error: 'already_sent' };
      const old = await earlierDraft(ctx.customer.id, chatId);
      if (!old) return { error: 'not_found' };
      const next: Draft = { ...old, key: (ctx.chat.draft as Draft).key };
      ctx.chat.draft = next as Record<string, unknown>;
      await agentRepo.setDraft(ctx.chat.id, next);
      const { key: _k, ...fields } = next;
      return { continued: true, type: next.service ?? 'shipping', request: fields, missing: isAgentService(next.service) ? serviceMissing(next.service, next) : missing(next) };
    },
  },

  what_needs_me: {
    def: {
      name: 'what_needs_me',
      description: 'Everything waiting for the customer: requests where FXL asked them something, quotes waiting for their answer, unpaid invoices, documents missing on their shipping requests, support replies. Use it for "what do I need to do?" and when they ask about their account in general.',
      input_schema: obj({}),
    },
    input: z.object({}),
    run: async (ctx) => ({ ...(await needsMe(ctx.customer.id, ctx.locale)), note: 'Amounts here are FXL\'s own figures for this customer: quote them exactly. Payment is made from the invoice page.' }),
  },

  upload_to_order: {
    def: {
      name: 'upload_to_order',
      description: 'Show upload buttons that add documents straight to one of the customer\'s existing requests (for missing documents or what FXL asked for). Kinds as in request_upload. The file is saved on that request and FXL is told; after the upload you get an "[upload]" message.',
      input_schema: obj({ orderNo: { type: 'string' }, kinds: { type: 'array', items: { type: 'string', enum: [...UPLOAD_KINDS] } } }, ['orderNo', 'kinds']),
    },
    input: z.object({ orderNo: z.string().trim().min(3).max(40), kinds: z.array(z.enum(UPLOAD_KINDS)).min(1).max(5) }),
    run: async (ctx, { orderNo, kinds }: { orderNo: string; kinds: string[] }) => {
      const o = await ownOrder(ctx.customer.id, orderNo);
      if (!o) return { error: 'not_found', note: 'No request with this number in this customer\'s account.' };
      if (['cancelled', 'rejected', 'completed'].includes(o.status)) return { error: 'closed', note: 'This request is closed; documents cannot be added here.' };
      await setUi(ctx, { upload: [...new Set(kinds)], uploadOrder: { id: o.id, orderNo: o.orderNo } });
      return { shown: true, note: `The buttons add files to ${o.orderNo}.` };
    },
  },

  quote_decision: {
    def: {
      name: 'quote_decision',
      description: 'When the customer says they accept or reject the quote of one of their requests: shows a card with the quote and one button. Only the customer\'s press answers FXL; you cannot. For a rejection give the reason: price_high, found_other, timing, changed_plans or other (then details are needed).',
      input_schema: obj({
        orderNo: { type: 'string' }, decision: { type: 'string', enum: ['accept', 'reject'] },
        reason: { type: 'string', enum: [...REJECT_REASONS] }, details: { type: 'string', description: 'The customer\'s own words about the reason.' },
      }, ['orderNo', 'decision']),
    },
    input: z.object({ orderNo: z.string().trim().min(3).max(40), decision: z.enum(['accept', 'reject']), reason: z.enum(REJECT_REASONS).optional(), details: z.string().trim().max(1000).optional() }),
    run: async (ctx, v: { orderNo: string; decision: 'accept' | 'reject'; reason?: string; details?: string }) => {
      const o = await ownOrder(ctx.customer.id, v.orderNo);
      if (!o) return { error: 'not_found' };
      if (o.status !== 'quote_ready') return { error: 'state', note: 'This request has no quote waiting for an answer.' };
      const q = await answerableQuote(o.id);
      if (!q) return { error: 'expired', note: 'The quote is no longer valid. Offer to hand the customer to an employee for a new quote.' };
      if (v.decision === 'reject' && !v.reason) return { error: 'reason', note: 'Ask why: price_high, found_other, timing, changed_plans or other.' };
      if (v.reason === 'other' && !v.details) return { error: 'details', note: 'Ask the customer for the reason in their words.' };
      await setUi(ctx, { quote: { orderId: o.id, orderNo: o.orderNo, quoteId: q.id, total: Number(q.total), currency: q.currency, validUntil: q.validUntil?.toISOString().slice(0, 10) ?? null, decision: v.decision, reason: v.reason, details: v.details } });
      return { shown: true, note: v.decision === 'accept' ? 'The card is shown. Accepting creates the invoice. Ask the customer to press the button; do not say it is accepted.' : 'The card is shown. Ask the customer to press the button; do not say it is rejected.' };
    },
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
      if (isAgentService(d.service)) {
        const left = serviceMissing(d.service, d);
        if (left.length) return { complete: false, missing: left, guide: serviceGuide(d.service) };
        const wrong = await checkServicePlaces(d.form ?? {});
        if (wrong) return { error: 'place', note: wrong };
        await setUi(ctx, { confirm: await serviceSummary(d.service, d, ctx.locale) });
        return { complete: true, note: 'The confirm card is shown. Ask the customer to check it, tick the box and press Confirm. Do not say it was sent.' };
      }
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
      if (ctx.dryRun) return { done: true, ticketNo: 'TK-TEST', employee: null, note: 'It went to the FXL team. Tell the customer an employee will reply in this chat.' };
      // the customer's own employee gets it when they have one; otherwise the team, and the first to reply takes it
      const owner = await customerOwner(ctx.customer.id);
      const hours = workingHours();
      const r = await createTicket(ctx.customer, {
        subject: `المساعد الذكي: ${reason}`.slice(0, 160), category: 'other', files: [],
        body: `${sum}\n\n— حوّل المساعد الذكي هذه المحادثة إلى موظف${hours.open ? '' : ' (خارج أوقات العمل)'}. المحادثة كاملة: ${ctx.staffLink}`.slice(0, 5000),
      }, undefined, { type: 'agent.handoff', payload: { chatId: ctx.chat.id, subject: reason.slice(0, 120), preview: sum.slice(0, 280), ...(owner ? { staffId: owner.id, result: 'owner' } : {}) } });
      if (!r.ok) return { error: 'failed', note: 'Could not reach the team. Give the customer the support page link: /support/new' };
      if (owner) {
        const db = await getDb();
        await db.update(s.tickets).set({ assignedTo: owner.id }).where(eq(s.tickets.id, r.value.id));
      }
      ctx.chat.ticketId = r.value.id;
      ctx.chat.status = 'human';
      await agentRepo.update(ctx.chat.id, { ticketId: r.value.id, status: 'human' });
      return {
        done: true, ticketNo: r.value.ticketNo, employee: owner ? owner.name : null, workingHours: hours.hours, openNow: hours.open, nextOpen: hours.nextOpen,
        note: [
          owner ? `It went to the customer's own FXL employee, ${owner.name}: say so by name.` : 'It went to the FXL team.',
          hours.open ? 'Tell the customer the employee will reply in this chat and that they can keep writing here.'
            : `It is now outside FXL's official working hours (${hours.hours}). Tell the customer that plainly, that the employee will reply in this chat when work starts again (${hours.nextOpen}), and that they can keep writing here.`,
        ].join(' '),
      };
    },
  },

  report_unknown: {
    def: {
      name: 'report_unknown',
      description: 'Record a question you could not answer from FXL\'s information, so the team adds the answer. Use it every time you have to say you do not know.',
      input_schema: obj({ question: { type: 'string' } }, ['question']),
    },
    input: z.object({ question: z.string().trim().min(3).max(1000) }),
    run: async (ctx, { question }: { question: string }) => { if (!ctx.dryRun) await agentRepo.addGap(ctx.chat.id, question); return { recorded: true }; },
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
