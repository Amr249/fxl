import { eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { getDb, schema as s } from '@/db';
import { currentCustomer } from '@/modules/auth/session';
import { packingXlsx } from '@/modules/orders/packing-xlsx';
import { ordersRepo } from '@/modules/orders/repo';
import { quotesRepo } from '@/modules/quotes/repo';
import { ownerScope } from '@/modules/quotes/service';
import { consoleStaff } from '@/modules/staff/session';

// The order's packing list as FXL's Excel template, filled in. Staff who can open the order, or the customer who owns it.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse(null, { status: 404 });
  const customer = await currentCustomer();
  const staff = customer ? null : await consoleStaff();
  const r = staff ? await quotesRepo.staffDetail(id, ownerScope(staff)) : null;
  const db = await getDb();
  const [o] = customer
    ? await db.select({ order: s.orders, customer: s.customers }).from(s.orders).innerJoin(s.customers, eq(s.customers.id, s.orders.customerId)).where(eq(s.orders.id, id)).limit(1)
    : r ? [r] : [];
  if (!o || (customer && o.order.customerId !== customer.id)) return new NextResponse(null, { status: 404 });
  const packing = await ordersRepo.packing(id);
  if (!packing) return new NextResponse(null, { status: 404 });
  const [d] = await db.select({ city: s.cities.nameEn, country: s.shippingDetails.destCountry }).from(s.shippingDetails)
    .leftJoin(s.cities, eq(s.cities.id, s.shippingDetails.destCityId)).where(eq(s.shippingDetails.orderId, id)).limit(1);
  const bytes = packingXlsx(packing, {
    name: o.customer.fullName, company: o.customer.companyName, phone: o.customer.phone,
    destination: [d?.city, d?.country].filter(Boolean).join(', '),
  });
  const name = `Packing-List-${o.order.orderNo}.xlsx`;
  return new NextResponse(bytes as BodyInit, {
    headers: {
      'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'content-length': String(bytes.byteLength),
      'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(name)}`,
      'cache-control': 'private, no-store',
      'x-content-type-options': 'nosniff',
    },
  });
}
