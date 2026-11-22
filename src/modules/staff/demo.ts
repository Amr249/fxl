import { inArray } from 'drizzle-orm';
import type { PgliteDatabase } from 'drizzle-orm/pglite';
import * as s from '@/db/schema';

// Development only: one staff user per role. Sign in at /staff/sign-in with the email (or the admin phone on WhatsApp);
// the code shows on the verify screen in development.
export const STAFF_DEMO = [
  { name: 'سارة الحربي', email: 'admin@fxl.test', phone: '+966500000009', role: 'admin' },
  { name: 'خالد الزهراني', email: 'ops@fxl.test', phone: null, role: 'ops' },
  { name: 'نورة القحطاني', email: 'finance@fxl.test', phone: null, role: 'finance' },
  { name: 'فيصل الشمري', email: 'support@fxl.test', phone: null, role: 'support' },
] as const;

export async function seedStaffDemo(db: PgliteDatabase<typeof s>) {
  const found = await db.select({ email: s.staffUsers.email }).from(s.staffUsers).where(inArray(s.staffUsers.email, STAFF_DEMO.map((u) => u.email)));
  const have = new Set(found.map((f) => f.email));
  const missing = STAFF_DEMO.filter((u) => !have.has(u.email));
  if (missing.length) await db.insert(s.staffUsers).values(missing.map((u) => ({ ...u }))).onConflictDoNothing();
}
