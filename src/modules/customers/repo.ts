import 'server-only';
import { and, asc, count, desc, eq, ilike, ne, or, sql, type SQL } from 'drizzle-orm';
import { getDb, schema } from '@/db';
import { qWhere } from '@/lib/search-sql';

const { addresses, customers, cities, orders, invoices, tickets, sessions, quotes, shipments } = schema;

export type FileTab = 'file' | 'orders' | 'quotes' | 'shipments' | 'invoices' | 'tickets' | 'addresses';
type Tx = Parameters<Parameters<Awaited<ReturnType<typeof getDb>>['transaction']>[0]>[0];

export const addressesRepo = {
  async list(customerId: string) {
    const db = await getDb();
    return db.select({
      id: addresses.id, label: addresses.label, country: addresses.country, recipientName: addresses.recipientName, phone: addresses.phone,
      cityId: addresses.cityId, district: addresses.district, street: addresses.street, buildingNo: addresses.buildingNo, postalCode: addresses.postalCode,
      shortAddress: addresses.shortAddress, addressText: addresses.addressText, isDefault: addresses.isDefault, cityAr: cities.nameAr, cityEn: cities.nameEn,
    }).from(addresses).leftJoin(cities, eq(cities.id, addresses.cityId))
      .where(eq(addresses.customerId, customerId)).orderBy(desc(addresses.isDefault), asc(addresses.createdAt));
  },
  async insert(v: typeof addresses.$inferInsert) {
    const db = await getDb();
    await db.transaction(async (tx) => {
      if (v.isDefault) await tx.update(addresses).set({ isDefault: false }).where(eq(addresses.customerId, v.customerId));
      await tx.insert(addresses).values(v);
    });
  },
  /** false when an order still points at this address (kept for the order's record). */
  async remove(customerId: string, id: string) {
    const db = await getDb();
    const [used] = await db.select({ n: count() }).from(orders).where(eq(orders.addressId, id));
    if (used.n > 0) return false;
    await db.delete(addresses).where(and(eq(addresses.id, id), eq(addresses.customerId, customerId)));
    return true;
  },
  async setDefault(customerId: string, id: string) {
    const db = await getDb();
    await db.transaction(async (tx) => {
      await tx.update(addresses).set({ isDefault: false }).where(eq(addresses.customerId, customerId));
      await tx.update(addresses).set({ isDefault: true }).where(and(eq(addresses.id, id), eq(addresses.customerId, customerId)));
    });
  },
};

export const customersRepo = {
  async updateProfile(id: string, v: { fullName: string; companyName: string | null; otpChannel: string; locale: string }) {
    const db = await getDb();
    await db.update(customers).set(v).where(eq(customers.id, id));
  },
  async setNotify(id: string, v: { notifyWhatsapp: boolean; notifyEmail: boolean }) {
    const db = await getDb();
    await db.update(customers).set(v).where(eq(customers.id, id));
  },
  /** Another customer already uses this email / phone? */
  async contactTaken(field: 'email' | 'phone', value: string, exceptId: string) {
    const db = await getDb();
    const col = field === 'email' ? customers.email : customers.phone;
    const [r] = await db.select({ n: count() }).from(customers).where(and(eq(col, value), ne(customers.id, exceptId)));
    return r.n > 0;
  },
  /** Sets the (possibly new) email or phone and marks it verified now. */
  async setVerifiedContact(id: string, field: 'email' | 'phone', value: string) {
    const db = await getDb();
    const now = new Date();
    await db.update(customers).set(field === 'email' ? { email: value, emailVerifiedAt: now } : { phone: value, phoneVerifiedAt: now }).where(eq(customers.id, id));
  },
};

/** Staff console: read-only customer views + block / unblock. */
export const customersAdminRepo = {
  async search(f: { q?: string; status?: string; page: number; size: number }) {
    const db = await getDb();
    const conds: SQL[] = [];
    if (f.q) {
      const like = `%${f.q.replace(/[%_\\]/g, (m) => '\\' + m)}%`;
      const digits = f.q.replace(/\D/g, '');
      conds.push(or(
        ilike(customers.fullName, like), ilike(customers.email, like), ilike(customers.accountCode, like), ilike(customers.companyName, like), ilike(customers.phone, like),
        ...(digits.length >= 4 ? [ilike(customers.phone, `%${digits.replace(/^0+/, '')}%`)] : []),
      )!);
    }
    if (f.status === 'active' || f.status === 'blocked') conds.push(eq(customers.status, f.status));
    const where = conds.length ? and(...conds) : undefined;
    const orderCount = sql<number>`(select count(*)::int from ${orders} where ${orders.customerId} = ${customers.id} and ${orders.status} <> 'draft')`;
    const [rows, [{ n }]] = await Promise.all([
      db.select({
        id: customers.id, accountCode: customers.accountCode, fullName: customers.fullName, companyName: customers.companyName, email: customers.email, phone: customers.phone,
        country: customers.country, status: customers.status, createdAt: customers.createdAt, emailVerifiedAt: customers.emailVerifiedAt, phoneVerifiedAt: customers.phoneVerifiedAt,
        orders: orderCount,
      }).from(customers).where(where).orderBy(desc(customers.createdAt)).limit(f.size).offset((f.page - 1) * f.size),
      db.select({ n: count() }).from(customers).where(where),
    ]);
    return { rows, total: n };
  },
  async detail(id: string) {
    const db = await getDb();
    const [c] = await db.select().from(customers).where(eq(customers.id, id)).limit(1);
    if (!c) return null;
    const [addr, ord, inv, tk] = await Promise.all([
      addressesRepo.list(id),
      db.select({ id: orders.id, orderNo: orders.orderNo, type: orders.type, status: orders.status, submittedAt: orders.submittedAt, createdAt: orders.createdAt })
        .from(orders).where(eq(orders.customerId, id)).orderBy(desc(orders.createdAt)).limit(50),
      db.select({ id: invoices.id, invoiceNo: invoices.invoiceNo, status: invoices.status, total: invoices.total, amountPaid: invoices.amountPaid, currency: invoices.currency, dueDate: invoices.dueDate, issuedAt: invoices.issuedAt })
        .from(invoices).where(and(eq(invoices.customerId, id), ne(invoices.status, 'draft'))).orderBy(desc(invoices.issuedAt)).limit(50),
      db.select({ id: tickets.id, ticketNo: tickets.ticketNo, subject: tickets.subject, status: tickets.status, lastMessageAt: tickets.lastMessageAt })
        .from(tickets).where(eq(tickets.customerId, id)).orderBy(desc(tickets.lastMessageAt)).limit(50),
    ]);
    return { customer: c, addresses: addr, orders: ord, invoices: inv, tickets: tk };
  },
  /**
   * The customer file page: the customer, the number of rows behind every tab (one query), and one page of the open tab only.
   */
  /** `q` searches the open tab's whole list; `found` is how many rows of that tab match (the tab counts stay whole). */
  async file(id: string, tab: FileTab, page: number, size: number, q?: string) {
    const db = await getDb();
    const n = (q: SQL) => sql<number>`(${q})`.mapWith(Number);
    const [row] = await db.select({
      customer: customers,
      orders: n(sql`select count(*) from ${orders} where ${orders.customerId} = ${customers.id}`),
      quotes: n(sql`select count(*) from ${quotes} inner join ${orders} on ${orders.id} = ${quotes.orderId} where ${orders.customerId} = ${customers.id}`),
      shipments: n(sql`select count(*) from ${shipments} inner join ${orders} on ${orders.id} = ${shipments.orderId} where ${orders.customerId} = ${customers.id}`),
      invoices: n(sql`select count(*) from ${invoices} where ${invoices.customerId} = ${customers.id} and ${invoices.status} <> 'draft'`),
      tickets: n(sql`select count(*) from ${tickets} where ${tickets.customerId} = ${customers.id}`),
      addresses: n(sql`select count(*) from ${addresses} where ${addresses.customerId} = ${customers.id}`),
    }).from(customers).where(eq(customers.id, id)).limit(1);
    if (!row) return null;
    const { customer, ...counts } = row;
    const off = (page - 1) * size;
    const w = {
      orders: and(eq(orders.customerId, id), qWhere(q, [orders.orderNo])),
      quotes: and(eq(orders.customerId, id), qWhere(q, [orders.orderNo])),
      shipments: and(eq(orders.customerId, id), qWhere(q, [shipments.trackingNo, shipments.containerNo, shipments.blNo, orders.orderNo])),
      invoices: and(eq(invoices.customerId, id), ne(invoices.status, 'draft'), qWhere(q, [invoices.invoiceNo])),
      tickets: and(eq(tickets.customerId, id), qWhere(q, [tickets.ticketNo, tickets.subject])),
      addresses: and(eq(addresses.customerId, id), qWhere(q, [addresses.label, addresses.recipientName, addresses.district, addresses.street, addresses.shortAddress, addresses.addressText, cities.nameAr, cities.nameEn], { phone: [addresses.phone] })),
    };
    const n1 = async (rows: Promise<{ n: number }[]>) => Number((await rows)[0]?.n ?? 0);
    const found = tab === 'file' ? 0 : !q ? counts[tab]
      : tab === 'orders' ? await n1(db.select({ n: count() }).from(orders).where(w.orders))
      : tab === 'quotes' ? await n1(db.select({ n: count() }).from(quotes).innerJoin(orders, eq(orders.id, quotes.orderId)).where(w.quotes))
      : tab === 'shipments' ? await n1(db.select({ n: count() }).from(shipments).innerJoin(orders, eq(orders.id, shipments.orderId)).where(w.shipments))
      : tab === 'invoices' ? await n1(db.select({ n: count() }).from(invoices).where(w.invoices))
      : tab === 'tickets' ? await n1(db.select({ n: count() }).from(tickets).where(w.tickets))
      : await n1(db.select({ n: count() }).from(addresses).leftJoin(cities, eq(cities.id, addresses.cityId)).where(w.addresses));
    const [ord, qts, shp, inv, tk] = await Promise.all([
      tab !== 'orders' ? [] : db.select({ id: orders.id, orderNo: orders.orderNo, type: orders.type, status: orders.status, submittedAt: orders.submittedAt, createdAt: orders.createdAt, byStaff: sql<boolean>`${orders.createdByStaffId} is not null` })
        .from(orders).where(w.orders).orderBy(desc(orders.createdAt), desc(orders.id)).limit(size).offset(off),
      tab !== 'quotes' ? [] : db.select({
        id: quotes.id, orderId: orders.id, orderNo: orders.orderNo, version: quotes.version, total: quotes.total, currency: quotes.currency,
        validUntil: quotes.validUntil, status: quotes.status, approval: quotes.approval, createdAt: quotes.createdAt,
      }).from(quotes).innerJoin(orders, eq(orders.id, quotes.orderId))
        .where(w.quotes).orderBy(desc(quotes.createdAt), desc(quotes.id)).limit(size).offset(off),
      tab !== 'shipments' ? [] : db.select({ id: shipments.id, trackingNo: shipments.trackingNo, containerNo: shipments.containerNo, stage: shipments.stage, orderId: orders.id, orderNo: orders.orderNo })
        .from(shipments).innerJoin(orders, eq(orders.id, shipments.orderId))
        .where(w.shipments).orderBy(desc(shipments.createdAt), desc(shipments.id)).limit(size).offset(off),
      tab !== 'invoices' ? [] : db.select({ id: invoices.id, invoiceNo: invoices.invoiceNo, status: invoices.status, total: invoices.total, amountPaid: invoices.amountPaid, currency: invoices.currency, dueDate: invoices.dueDate, issuedAt: invoices.issuedAt })
        .from(invoices).where(w.invoices).orderBy(desc(invoices.issuedAt), desc(invoices.id)).limit(size).offset(off),
      tab !== 'tickets' ? [] : db.select({ id: tickets.id, ticketNo: tickets.ticketNo, subject: tickets.subject, status: tickets.status, lastMessageAt: tickets.lastMessageAt })
        .from(tickets).where(w.tickets).orderBy(desc(tickets.lastMessageAt), desc(tickets.id)).limit(size).offset(off),
    ]);
    const addr = tab !== 'addresses' ? [] : await db.select({
      id: addresses.id, label: addresses.label, country: addresses.country, recipientName: addresses.recipientName, phone: addresses.phone,
      cityId: addresses.cityId, district: addresses.district, street: addresses.street, buildingNo: addresses.buildingNo, postalCode: addresses.postalCode,
      shortAddress: addresses.shortAddress, addressText: addresses.addressText, isDefault: addresses.isDefault, cityAr: cities.nameAr, cityEn: cities.nameEn,
    }).from(addresses).leftJoin(cities, eq(cities.id, addresses.cityId))
      .where(w.addresses).orderBy(desc(addresses.isDefault), asc(addresses.createdAt), asc(addresses.id)).limit(size).offset(off);
    return { customer, counts, found, orders: ord, quotes: qts, shipments: shp, invoices: inv, tickets: tk, addresses: addr };
  },
  async statusOf(id: string) {
    const db = await getDb();
    const [c] = await db.select({ status: customers.status }).from(customers).where(eq(customers.id, id)).limit(1);
    return c?.status ?? null;
  },
  async setStatus(tx: Tx, id: string, status: 'active' | 'blocked') {
    await tx.update(customers).set({ status }).where(eq(customers.id, id));
    if (status === 'blocked') await tx.update(sessions).set({ revokedAt: new Date() }).where(and(eq(sessions.customerId, id), sql`${sessions.revokedAt} is null`));
  },
};
