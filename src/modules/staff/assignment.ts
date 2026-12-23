import 'server-only';
import { and, asc, eq, inArray, ne } from 'drizzle-orm';
import { getDb, schema } from '@/db';

const { staffUsers } = schema;
// FXL production staff IDs. Usernames and display names can change in Settings.
// This roster controls assignment only, never login, role permissions or historical records.
const roster = [
  '77343dc0-27be-49cc-a91c-ab0f98818ac5', // مصافي
  'd3fd9f92-4141-4ffa-83d0-f7c25c8bf63c', // مشعل
  'a0aba2ec-4e15-4cfb-956a-0ecf816826da', // بخاري
  'eefa916e-22c2-4dab-8fe6-d3406c31632d', // محمد أمين
  'b7e1da33-2abf-4ee0-a615-3c7a946a777a', // عمار عبدالرحيم
];

export const eligibleStaff = () => and(
  inArray(staffUsers.id, roster), eq(staffUsers.status, 'active'), ne(staffUsers.role, 'pricing'),
);

export async function assignmentStaff() {
  const db = await getDb();
  return db.select({ id: staffUsers.id, name: staffUsers.name, role: staffUsers.role })
    .from(staffUsers).where(eligibleStaff()).orderBy(asc(staffUsers.name));
}
