import { inArray } from 'drizzle-orm';
import type { PgliteDatabase } from 'drizzle-orm/pglite';
import * as s from '@/db/schema';
import { hashPassword } from '@/lib/password';

// Development only: staff users for the local site (never seeded in production). Sign in at /staff/sign-in
// with the username and DEV_STAFF_PASSWORD.
export const DEV_STAFF_PASSWORD = 'fxl-local-dev';
export const STAFF_DEMO = [
  { name: 'سارة الحربي', username: 'admin', email: 'admin@fxl.test', phone: '+966500000009', role: 'admin', teamLead: false },
  { name: 'خالد الزهراني', username: 'ops', email: 'ops@fxl.test', phone: null, role: 'ops', teamLead: false },
  { name: 'نورة القحطاني', username: 'finance', email: 'finance@fxl.test', phone: null, role: 'finance', teamLead: false },
  { name: 'فيصل الشمري', username: 'sales', email: 'support@fxl.test', phone: null, role: 'support', teamLead: true },
  { name: 'ريم العتيبي', username: 'sales2', email: 'sales2@fxl.test', phone: null, role: 'support', teamLead: false },
] as const;

export async function seedStaffDemo(db: PgliteDatabase<typeof s>) {
  const found = await db.select({ email: s.staffUsers.email }).from(s.staffUsers).where(inArray(s.staffUsers.email, STAFF_DEMO.map((u) => u.email)));
  const have = new Set(found.map((f) => f.email));
  const missing = STAFF_DEMO.filter((u) => !have.has(u.email));
  if (!missing.length) return;
  const passwordHash = await hashPassword(DEV_STAFF_PASSWORD);
  await db.insert(s.staffUsers).values(missing.map((u) => ({ ...u, passwordHash }))).onConflictDoNothing();
}
