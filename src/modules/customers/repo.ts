import 'server-only';
import { and, asc, count, desc, eq, ilike, ne, or, sql, type SQL } from 'drizzle-orm';
import { getDb, schema } from '@/db';

const { addresses, customers, cities, orders, invoices, tickets, sessions } = schema;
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
        .from(invoices).where(eq(invoices.customerId, id)).orderBy(desc(invoices.issuedAt)).limit(50),
      db.select({ id: tickets.id, ticketNo: tickets.ticketNo, subject: tickets.subject, status: tickets.status, lastMessageAt: tickets.lastMessageAt })
        .from(tickets).where(eq(tickets.customerId, id)).orderBy(desc(tickets.lastMessageAt)).limit(50),
    ]);
    return { customer: c, addresses: addr, orders: ord, invoices: inv, tickets: tk };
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
