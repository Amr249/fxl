// What the assistant's analyst may read, area by area. Each dataset is one row per record, with named fields built from
// fixed SQL written here: the model picks names from these lists, it never writes SQL. `scope` limits the rows to what
// the employee may see; a field marked `money` does not exist for operations.
// Rules kept from the pages: sales = their own customers only; operations = no prices or amounts; tasks and projects = the
// employee's own (management: all); everything else by the roles that can open the page.

export type DataRole = 'support' | 'ops' | 'finance' | 'admin';
export type Kind = 'text' | 'num' | 'day' | 'bool';
export type Field = { k: Kind; sql: string; note?: string; money?: boolean; /** field that holds the currency of this amount */ cur?: string; only?: DataRole[] };
export type Dataset = {
  about: string;
  roles: DataRole[];
  from: string;
  fields: Record<string, Field>;
  /** Columns of a plain list when the model asks for none. */
  list: string[];
  /** Default order of a plain list: a field, newest / biggest first. */
  sort: string;
  asc?: boolean;
  /** Rows a role may see, as SQL where `:me` is the employee's id. No entry = all rows. */
  scope?: Partial<Record<DataRole, string>>;
  /** Address of the record's page (SQL text), and who can open it. */
  link?: { sql: string; roles: DataRole[] };
};

const ALL: DataRole[] = ['support', 'ops', 'finance', 'admin'];
const TODAY = `(now() at time zone 'Asia/Riyadh')::date`;
/** A moment as a calendar day in Saudi Arabia. */
const d = (col: string) => `(${col} at time zone 'Asia/Riyadh')::date`;
const tx = (sql: string, note?: string, o: Partial<Field> = {}): Field => ({ k: 'text', sql, note, ...o });
const nm = (sql: string, note?: string, o: Partial<Field> = {}): Field => ({ k: 'num', sql, note, ...o });
const dy = (sql: string, note?: string, o: Partial<Field> = {}): Field => ({ k: 'day', sql, note, ...o });
const bl = (sql: string, note?: string, o: Partial<Field> = {}): Field => ({ k: 'bool', sql, note, ...o });
/** An amount in its own currency, and the same in US dollars at the rate of its day (empty when that currency has no rate yet). */
const usd = (amount: string, cur: string, day: string) =>
  `(case when ${cur} = 'USD' then ${amount} else ${amount} * (select er.rate_usd from exchange_rates er where er.currency = ${cur} and er.day <= ${day} order by er.day desc limit 1) end)`;

const OWN = 'c.owner_id = :me';
const CUSTOMER = { customer: tx(`coalesce(nullif(c.company_name, ''), c.full_name)`), account_code: tx('c.account_code') };
const PHONE = { customer_phone: tx('c.phone', undefined, { only: ['support', 'finance', 'admin'] }) };
const SALES_REP = { sales_employee: tx('(select u.name from staff_users u where u.id = c.owner_id)', 'employee responsible for the customer; empty = nobody') };
const staffName = (col: string) => `(select u.name from staff_users u where u.id = ${col})`;

const orderDay = d('coalesce(o.submitted_at, o.created_at)');
const invoiceDay = d('coalesce(i.issued_at, i.created_at)');
const due = `(i.total - i.amount_paid)`;
const openInvoice = `i.status in ('unpaid', 'partially_paid')`;
const deliveredOn = `(select min(${d('e.occurred_at')}) from shipment_events e where e.shipment_id = s.id and e.stage = 'delivered')`;
const firstReply = `(select min(m.created_at) from ticket_messages m where m.ticket_id = t.id and m.author = 'staff')`;
const myTasks = (a: string) => `(${a}.assignee_id = :me or ${a}.created_by = :me or ${a}.project_id in (select pm.project_id from task_project_members pm where pm.staff_id = :me))`;
const MINE = { support: myTasks('t'), ops: myTasks('t'), finance: myTasks('t') };
const IN_PROJECT = `p.id in (select pm.project_id from task_project_members pm where pm.staff_id = :me)`;
const pt = (cond = 'true') => `(select count(*)::int from staff_tasks t where t.project_id = p.id and ${cond})`;

export const DATASETS: Record<string, Dataset> = {
  customers: {
    about: 'customer accounts and the sales pipeline',
    roles: ['support', 'finance', 'admin'],
    from: 'customers c',
    scope: { support: OWN },
    fields: {
      ...CUSTOMER, contact_name: tx('c.full_name'), phone: tx('c.phone'), email: tx('c.email'), country: tx('c.country', 'SA, SD…'),
      status: tx('c.status', 'active | blocked'),
      stage: tx('c.stage', 'new | replied | quote_sent | follow_up | confirmed | not_serious', { only: ['support', 'admin'] }),
      seriousness: tx('c.seriousness', 'serious | not_serious; empty = not rated', { only: ['support', 'admin'] }),
      source: tx('c.source', 'portal | whatsapp | website | social | referral | other'),
      ...SALES_REP, unassigned: bl('c.owner_id is null'),
      follow_up_on: dy(d('c.follow_up_at'), undefined, { only: ['support', 'admin'] }),
      follow_up_late: bl(`${d('c.follow_up_at')} < ${TODAY}`, undefined, { only: ['support', 'admin'] }),
      created_on: dy(d('c.created_at')),
      orders: nm(`(select count(*)::int from orders o where o.customer_id = c.id and o.status <> 'draft')`, 'number of orders'),
      last_order_on: dy(`(select max(${orderDay}) from orders o where o.customer_id = c.id and o.status <> 'draft')`),
      last_contact_on: dy(`(select max(${d('e.created_at')}) from crm_events e where e.customer_id = c.id and e.staff_id is not null)`, 'last action of an employee on the customer', { only: ['support', 'admin'] }),
      invoiced_usd: nm(`(select sum(${usd('i.total', 'i.currency', invoiceDay)}) from invoices i where i.customer_id = c.id and i.status not in ('draft', 'void'))`, undefined, { money: true }),
      owes_usd: nm(`(select sum(${usd(due, 'i.currency', invoiceDay)}) from invoices i where i.customer_id = c.id and ${openInvoice})`, 'unpaid now', { money: true }),
    },
    list: ['customer', 'account_code', 'phone', 'sales_employee', 'created_on'], sort: 'created_on',
    link: { sql: `'/staff/customers/' || c.id`, roles: ['support', 'admin'] },
  },
  orders: {
    about: 'orders / requests of every type',
    roles: ALL,
    from: `orders o join customers c on c.id = o.customer_id left join shipping_details sd on sd.order_id = o.id`,
    scope: { support: OWN },
    fields: {
      order_no: tx('o.order_no'), type: tx('o.type', 'shipping | customs | purchase | transport | sourcing | inspection | supplier_payment | visit | car | equipment'),
      status: tx('o.status', 'draft | awaiting_pricing | under_review | needs_action (waiting for the customer) | quote_ready (quote sent) | accepted | processing | completed | rejected | cancelled'),
      open: bl(`o.status not in ('draft', 'completed', 'rejected', 'cancelled')`, 'not finished'), ...CUSTOMER, ...PHONE, ...SALES_REP,
      operations_employee: tx(staffName('o.assigned_staff_id'), 'employee the order was handed to'), handed_to: tx('o.handoff_dept', 'shipping | purchasing'),
      entered_by: tx(staffName('o.created_by_staff_id'), 'employee who entered it; empty = the customer'),
      mode: tx('sd.mode', 'sea | air'), sea_method: tx('sd.sea_method', 'lcl | fcl'), destination: tx('sd.dest_country', 'SA, SD…'),
      created_on: dy(orderDay), updated_on: dy(d('o.updated_at')), completed_on: dy(`(select max(${d('h.created_at')}) from order_status_history h where h.order_id = o.id and h.to_status = 'completed')`),
      days_open: nm(`(${TODAY} - ${orderDay})`, 'days since it was sent'),
      days_in_status: nm(`(${TODAY} - coalesce((select max(${d('h.created_at')}) from order_status_history h where h.order_id = o.id), ${orderDay}))`, 'days without a status change'),
      direct_cost: nm('o.cost_total', undefined, { money: true, only: ['finance', 'admin'] }),
    },
    list: ['order_no', 'type', 'status', 'customer', 'created_on', 'days_in_status'], sort: 'created_on',
    link: { sql: `'/staff/orders/' || o.id`, roles: ALL },
  },
  quotes: {
    about: 'price quotes sent to customers (one row per version)',
    roles: ['support', 'admin'],
    from: 'quotes q join orders o on o.id = q.order_id join customers c on c.id = o.customer_id',
    scope: { support: OWN },
    fields: {
      order_no: tx('o.order_no'), order_type: tx('o.type'), ...CUSTOMER, ...PHONE, ...SALES_REP, sent_by: tx(staffName('q.sent_by')),
      status: tx(`(case when q.approval = 'pending' then 'waiting_discount_approval' when q.approval = 'rejected' then 'discount_refused' when q.status = 'sent' and q.valid_until < now() then 'expired' else q.status end)`, 'sent | accepted | rejected | expired | waiting_discount_approval | discount_refused'),
      reject_reason: tx('q.reject_reason'), version: nm('q.version'), currency: tx('q.currency'), total: nm('q.total', undefined, { money: true, cur: 'currency' }), discount: nm('q.discount', undefined, { money: true, cur: 'currency' }),
      total_usd: nm(usd('q.total', 'q.currency', d('q.created_at')), undefined, { money: true }),
      sent_on: dy(d('q.created_at')), valid_until: dy(d('q.valid_until')), responded_on: dy(d('q.responded_at')),
      days_to_answer: nm(`(${d('q.responded_at')} - ${d('q.created_at')})`, 'days the customer took'),
    },
    list: ['order_no', 'customer', 'status', 'total', 'currency', 'sent_on', 'sent_by'], sort: 'sent_on',
    link: { sql: `'/staff/orders/' || o.id`, roles: ALL },
  },
  invoices: {
    about: 'invoices, paid and unpaid',
    roles: ['support', 'finance', 'admin'],
    from: 'invoices i join orders o on o.id = i.order_id join customers c on c.id = i.customer_id',
    scope: { support: OWN },
    fields: {
      invoice_no: tx('i.invoice_no'), order_no: tx('o.order_no'), kind: tx('i.kind', 'shipping | purchase | other'), ...CUSTOMER, ...PHONE, ...SALES_REP,
      status: tx(`(case when i.status = 'draft' and i.approved_at is not null then 'approved' else i.status end)`, 'draft (waiting for the accountant) | approved (ready to send, customer has not seen it) | unpaid | partially_paid | paid | void'), open: bl(openInvoice, 'not fully paid'), overdue: bl(`${openInvoice} and i.due_date < now()`, 'past the due date and not paid'),
      currency: tx('i.currency'), total: nm('i.total', undefined, { money: true, cur: 'currency' }), paid: nm('i.amount_paid', undefined, { money: true, cur: 'currency' }), remaining: nm(`(case when ${openInvoice} then ${due} else 0 end)`, 'still unpaid', { money: true, cur: 'currency' }),
      total_usd: nm(usd('i.total', 'i.currency', invoiceDay), undefined, { money: true }), remaining_usd: nm(`(case when ${openInvoice} then ${usd(due, 'i.currency', invoiceDay)} else 0 end)`, undefined, { money: true }),
      issued_on: dy(invoiceDay), due_on: dy(d('i.due_date')), paid_on: dy(d('i.paid_at')),
      days_overdue: nm(`(case when ${openInvoice} then greatest(0, ${TODAY} - ${d('i.due_date')}) end)`), days_to_pay: nm(`(${d('i.paid_at')} - ${invoiceDay})`, 'from issue to full payment'),
    },
    list: ['invoice_no', 'customer', 'status', 'total', 'remaining', 'currency', 'due_on', 'days_overdue'], sort: 'issued_on',
    link: { sql: `'/staff/invoices/' || i.id`, roles: ['finance', 'admin', 'support'] },
  },
  payments: {
    about: 'money received from customers on invoices',
    roles: ['finance', 'admin'],
    from: 'payments y join invoices i on i.id = y.invoice_id join customers c on c.id = y.customer_id',
    fields: {
      invoice_no: tx('i.invoice_no'), ...CUSTOMER, ...PHONE, method: tx('y.method', 'bank_transfer | wechat | alipay | cash | other | card'),
      status: tx('y.status', 'pending (receipt waiting for review) | paid | failed | rejected'), currency: tx('y.currency'),
      amount: nm('y.amount', undefined, { money: true, cur: 'currency' }), amount_usd: nm(usd('y.amount', 'y.currency', d('coalesce(y.paid_at, y.created_at)')), undefined, { money: true }),
      reviewed_by: tx(staffName('y.reviewed_by')), review_note: tx('y.review_note'), paid_on: dy(d('coalesce(y.paid_at, y.created_at)')),
    },
    list: ['invoice_no', 'customer', 'amount', 'currency', 'status', 'method', 'paid_on'], sort: 'paid_on',
    link: { sql: `'/staff/payments/' || y.id`, roles: ['finance', 'admin'] },
  },
  expenses_and_revenues: {
    about: 'expenses, operating costs and other revenues entered by accounting (sales are in invoices)',
    roles: ['finance', 'admin'],
    from: 'fin_entries f join fin_categories k on k.id = f.category_id left join containers ct on ct.id = f.container_id left join orders o on o.id = f.order_id',
    fields: {
      entry_no: tx('f.entry_no'), kind: tx('f.kind', 'expense | revenue'), category: tx('k.name_en'), category_ar: tx('k.name_ar'), cost_type: tx('f.cost_type', 'line | clearance | transport | port | other'),
      status: tx('f.status', 'pending | approved | rejected; count approved only for totals'), container_no: tx('ct.number'), order_no: tx('o.order_no'), party: tx('f.party', 'who was paid or who paid'), description: tx('f.description'),
      currency: tx('f.currency'), amount: nm('f.amount', undefined, { money: true, cur: 'currency' }), amount_usd: nm('f.amount_usd', undefined, { money: true }), entered_by: tx(staffName('f.created_by')), day: dy('f.day'),
    },
    list: ['entry_no', 'kind', 'category', 'amount', 'currency', 'status', 'party', 'day'], sort: 'day',
    link: { sql: `'/staff/finance/entries'`, roles: ['finance', 'admin'] },
  },
  money_transfers: {
    about: 'transfers between the company\'s own cash boxes and banks',
    roles: ['finance', 'admin'],
    from: 'fin_transfers x join accounts a1 on a1.id = x.from_account_id join accounts a2 on a2.id = x.to_account_id',
    fields: {
      transfer_no: tx('x.transfer_no'), from_account: tx('a1.name_en'), to_account: tx('a2.name_en'), status: tx('x.status', 'sent (not received yet) | matched | mismatch'),
      sent_currency: tx('x.sent_currency'), sent_amount: nm('x.sent_amount', undefined, { money: true, cur: 'sent_currency' }), received_currency: tx('x.received_currency'), received_amount: nm('x.received_amount', undefined, { money: true, cur: 'received_currency' }),
      difference_usd: nm('x.difference_usd', undefined, { money: true }), sent_on: dy('x.sent_on'), received_on: dy('x.received_on'),
    },
    list: ['transfer_no', 'from_account', 'to_account', 'sent_amount', 'sent_currency', 'status', 'sent_on', 'difference_usd'], sort: 'sent_on',
  },
  ledger: {
    about: 'accounting books: journal lines per account (amounts in USD)',
    roles: ['finance', 'admin'],
    from: 'journal_lines l join journal_entries j on j.id = l.entry_id join accounts a on a.id = l.account_id left join customers c on c.id = l.customer_id',
    fields: {
      entry_no: tx('j.entry_no'), day: dy('j.day'), memo: tx('j.memo'), source: tx('j.source', 'manual | invoice | payment | entry | supplier_payment | voucher | transfer | reversal'),
      account_code: tx('a.code'), account: tx('a.name_en'), account_ar: tx('a.name_ar'), account_type: tx('a.type', 'asset | liability | equity | revenue | expense'),
      customer: tx(`coalesce(nullif(c.company_name, ''), c.full_name)`), debit: nm('l.debit', 'USD', { money: true }), credit: nm('l.credit', 'USD', { money: true }), net: nm('(l.debit - l.credit)', 'debit minus credit, USD', { money: true }),
    },
    list: ['day', 'entry_no', 'account', 'debit', 'credit', 'memo'], sort: 'day',
  },
  vouchers: {
    about: 'receipt and payment vouchers',
    roles: ['finance', 'admin'],
    from: 'vouchers v join accounts a on a.id = v.cash_account_id',
    fields: {
      voucher_no: tx('v.voucher_no'), kind: tx('v.kind', 'receipt | payment'), cash_account: tx('a.name_en'), party: tx('v.party'), description: tx('v.description'), currency: tx('v.currency'),
      amount: nm('v.amount', undefined, { money: true, cur: 'currency' }), amount_usd: nm('v.amount_usd', undefined, { money: true }), day: dy('v.day'),
    },
    list: ['voucher_no', 'kind', 'party', 'amount', 'currency', 'day'], sort: 'day',
  },
  exchange_rates: {
    about: 'daily exchange rates to the dollar',
    roles: ['finance', 'admin'],
    from: 'exchange_rates e',
    fields: { day: dy('e.day'), currency: tx('e.currency', 'CNY | SAR | SDG'), dollars_per_unit: nm('e.rate_usd'), units_per_dollar: nm('(1 / nullif(e.rate_usd, 0))') },
    list: ['day', 'currency', 'units_per_dollar'], sort: 'day',
  },
  supplier_payments: {
    about: 'payments made to suppliers on behalf of customers',
    roles: ['finance', 'admin'],
    from: 'supplier_payments x join orders o on o.id = x.order_id join customers c on c.id = o.customer_id',
    fields: { order_no: tx('o.order_no'), ...CUSTOMER, status: tx('x.status', 'paid | failed'), reference: tx('x.reference'), currency: tx('x.currency'), amount: nm('x.amount', undefined, { money: true, cur: 'currency' }), amount_usd: nm(usd('x.amount', 'x.currency', d('coalesce(x.paid_at, x.created_at)')), undefined, { money: true }), paid_on: dy(d('coalesce(x.paid_at, x.created_at)')) },
    list: ['order_no', 'customer', 'amount', 'currency', 'status', 'paid_on'], sort: 'paid_on',
    link: { sql: `'/staff/orders/' || o.id`, roles: ALL },
  },
  shipments: {
    about: 'shipments and tracking',
    roles: ALL,
    from: 'shipments s join orders o on o.id = s.order_id join customers c on c.id = o.customer_id left join containers ct on ct.id = s.container_id left join shipping_details sd on sd.order_id = o.id',
    scope: { support: OWN },
    fields: {
      tracking_no: tx('s.tracking_no'), order_no: tx('o.order_no'), ...CUSTOMER, ...PHONE, ...SALES_REP, stage: tx('s.stage', 'awaiting (not at the warehouse yet) | warehouse | reserved | shipped (left the warehouse) | at_port (China) | invoiced | clearing (customs) | customs_notice | in_transit (left China) | delivered'),
      active: bl(`s.stage <> 'delivered'`, 'not delivered yet'), late: bl(`(s.stage <> 'delivered' and s.eta < now())`, 'expected arrival has passed and not delivered'),
      days_late: nm(`(case when s.stage <> 'delivered' then greatest(0, ${TODAY} - ${d('s.eta')}) end)`), no_eta: bl('s.eta is null', 'no expected arrival date entered'),
      mode: tx('s.mode', 'sea | air | land'), carrier: tx('s.carrier', undefined, { only: ['ops', 'finance', 'admin'] }), container_no: tx('coalesce(ct.number, s.container_no)', undefined, { only: ['ops', 'finance', 'admin'] }), bl_no: tx('s.bl_no', undefined, { only: ['ops', 'finance', 'admin'] }), destination: tx('sd.dest_country', 'SA, SD…'),
      eta: dy(d('s.eta'), 'expected arrival'), created_on: dy(d('s.created_at')), delivered_on: dy(deliveredOn), delivered_late: bl(`(${deliveredOn} > ${d('s.eta')})`), transit_days: nm(`(${deliveredOn} - ${d('s.created_at')})`, 'from creation to delivery'),
      last_update_on: dy(`(select max(${d('e.occurred_at')}) from shipment_events e where e.shipment_id = s.id)`), days_without_update: nm(`(${TODAY} - coalesce((select max(${d('e.occurred_at')}) from shipment_events e where e.shipment_id = s.id), ${d('s.created_at')}))`),
      last_note: tx(`(select e.note from shipment_events e where e.shipment_id = s.id order by e.occurred_at desc, e.id desc limit 1)`, undefined, { only: ['ops', 'finance', 'admin'] }), cbm: nm('s.cbm'), weight_kg: nm('s.weight_kg'), created_by: tx(staffName('s.created_by_staff_id')),
    },
    list: ['tracking_no', 'customer', 'stage', 'eta', 'days_late', 'container_no', 'last_update_on'], sort: 'created_on',
    link: { sql: `'/staff/shipments/' || s.id`, roles: ALL },
  },
  containers: {
    about: 'sea containers',
    roles: ['ops', 'finance', 'admin'],
    from: 'containers ct left join ports p1 on p1.id = ct.loading_port_id left join ports p2 on p2.id = ct.arrival_port_id',
    fields: {
      container_no: tx('ct.number'), type: tx('ct.type', '20 | 40 | 40HC'), carrier: tx('ct.carrier'), voyage: tx('ct.voyage'), stage: tx('ct.status', 'awaiting (not at the warehouse yet) | warehouse | reserved | shipped (left the warehouse) | at_port (China) | invoiced | clearing (customs) | customs_notice | in_transit (left China) | delivered'),
      loading_port: tx('p1.name_en'), arrival_port: tx('p2.name_en'), departed_on: dy('ct.departure_on', 'departure date'), eta: dy('ct.eta_on', 'expected arrival'), prep_deadline: dy('ct.prep_deadline_on'),
      late_departure: bl(`(ct.status in ('awaiting', 'warehouse', 'reserved', 'shipped', 'at_port', 'invoiced', 'clearing', 'customs_notice') and ct.prep_deadline_on < ${TODAY})`, 'should have left China and has not'), late_arrival: bl(`(ct.status <> 'delivered' and ct.eta_on < ${TODAY})`, 'expected arrival has passed and it is not delivered yet'),
      days_late: nm(`(case when ct.status in ('awaiting', 'warehouse', 'reserved', 'shipped', 'at_port', 'invoiced', 'clearing', 'customs_notice') and ct.prep_deadline_on < ${TODAY} then ${TODAY} - ct.prep_deadline_on when ct.status = 'in_transit' and ct.eta_on < ${TODAY} then ${TODAY} - ct.eta_on else 0 end)`),
      shipments: nm('(select count(*)::int from shipments s where s.container_id = ct.id)', 'shipments inside'), customers: nm('(select count(distinct o.customer_id)::int from shipments s join orders o on o.id = s.order_id where s.container_id = ct.id)'),
      loaded_cbm: nm('(select coalesce(sum(s.cbm), 0) from shipments s where s.container_id = ct.id)'), fill_percent: nm(`(select round(100 * coalesce(sum(s.cbm), 0) / (case ct.type when '20' then 33 when '40' then 67 else 76 end), 1) from shipments s where s.container_id = ct.id)`),
      costs_usd: nm(`(select coalesce(sum(f.amount_usd), 0) from fin_entries f where f.container_id = ct.id and f.kind = 'expense' and f.status = 'approved')`, 'approved costs of the container', { money: true }), created_by: tx(staffName('ct.created_by')), created_on: dy(d('ct.created_at')),
    },
    list: ['container_no', 'type', 'stage', 'prep_deadline', 'departed_on', 'eta', 'days_late', 'shipments', 'fill_percent'], sort: 'created_on',
    link: { sql: `'/staff/containers/' || ct.id`, roles: ['ops', 'finance', 'admin'] },
  },
  china_warehouse: {
    about: 'goods received in the China warehouse (one row per receipt)',
    roles: ['ops', 'finance', 'admin'],
    from: 'warehouse_receipts w join customers c on c.id = w.customer_id left join orders o on o.id = coalesce(w.for_order_id, w.order_id)',
    fields: {
      receipt_no: tx('w.receipt_no'), ...CUSTOMER, ...SALES_REP, order_no: tx('o.order_no'), supplier: tx('w.supplier_name'), courier_no: tx('w.courier_tracking_no'), goods: tx('w.description'),
      status: tx('w.status', 'in_stock | reserved | shipped'), in_warehouse: bl(`w.status <> 'shipped'`, 'still in the warehouse'), condition: tx('w.condition', 'ok | damaged | short'), condition_note: tx('w.condition_note'),
      goods_match: tx('w.goods_match', 'match | mismatch (empty = not checked yet)'), match_note: tx('w.match_note'), permits: tx('w.permits', 'needed | none (empty = not checked yet)'),
      ready: bl('(w.ready_at is not null)', 'marked ready to ship'), cartons: nm('w.cartons'), weight_kg: nm('w.weight_kg'), cbm: nm('w.cbm'), received_on: dy(d('w.received_at')), ready_on: dy(d('w.ready_at')),
      days_in_warehouse: nm(`(case when w.status <> 'shipped' then ${TODAY} - ${d('w.received_at')} end)`), days_to_prepare: nm(`(${d('w.ready_at')} - ${d('w.received_at')})`), received_by: tx(staffName('w.created_by')), prepared_by: tx(staffName('w.ready_by')),
    },
    list: ['receipt_no', 'customer', 'goods', 'cartons', 'cbm', 'status', 'condition', 'ready', 'received_on', 'days_in_warehouse'], sort: 'received_on',
    link: { sql: `'/staff/warehouse/' || w.id`, roles: ['ops', 'finance', 'admin'] },
  },
  purchases: {
    about: 'buying on behalf of customers (one row per purchase order)',
    roles: ['support', 'ops', 'finance', 'admin'],
    from: 'purchase_details pd join orders o on o.id = pd.order_id join customers c on c.id = o.customer_id',
    scope: { support: OWN },
    fields: {
      order_no: tx('o.order_no'), order_status: tx('o.status'), ...CUSTOMER, ...SALES_REP, purchase_stage: tx('pd.purchase_stage', 'at_factory | preparing | ready | sent_to_warehouse | received; empty = not started'), needs_shipping: bl('pd.need_shipping'), needs_inspection: bl('pd.inspection'),
      items: nm('(select count(*)::int from purchase_items x where x.order_id = o.id)', 'different products'), pieces: nm('(select coalesce(sum(x.qty), 0)::int from purchase_items x where x.order_id = o.id)'), factories: tx(`(select string_agg(distinct x.factory_name, ', ') from purchase_items x where x.order_id = o.id)`),
      currency: tx('pd.currency'), budget: nm('pd.budget', 'customer budget', { money: true, cur: 'currency' }), operations_employee: tx(staffName('o.assigned_staff_id')), created_on: dy(orderDay),
      days_in_stage: nm(`(${TODAY} - coalesce((select max(${d('h.at')}) from purchase_stage_history h where h.order_id = o.id), ${orderDay}))`),
    },
    list: ['order_no', 'customer', 'order_status', 'purchase_stage', 'items', 'pieces', 'days_in_stage'], sort: 'created_on',
    link: { sql: `'/staff/orders/' || o.id`, roles: ALL },
  },
  acd_certificates: {
    about: 'ACD certificates (Sudan shipments)',
    roles: ['ops', 'admin'],
    from: 'acd_certificates x join orders o on o.id = x.order_id join customers c on c.id = o.customer_id',
    fields: {
      order_no: tx('o.order_no'), ...CUSTOMER, status: tx('x.status', 'pending | documents | submitted | approved | rejected'), obtained_by: tx('x.by', 'customer | fxl'), certificate_no: tx('x.certificate_no'), employee: tx(staffName('x.assignee_id')),
      created_on: dy(d('x.created_at')), approved_on: dy(d('x.approved_at')), days_waiting: nm(`(case when x.status not in ('approved', 'rejected') then ${TODAY} - ${d('x.created_at')} end)`),
    },
    list: ['order_no', 'customer', 'status', 'employee', 'days_waiting', 'certificate_no'], sort: 'created_on',
    link: { sql: `'/staff/acd'`, roles: ['ops', 'admin'] },
  },
  inspections: {
    about: 'quality inspection reports',
    roles: ['support', 'ops', 'admin'],
    from: 'inspection_reports x join orders o on o.id = x.order_id join customers c on c.id = o.customer_id',
    scope: { support: OWN },
    fields: { order_no: tx('o.order_no'), ...CUSTOMER, result: tx('x.result', 'pass | fail | partial'), summary: tx('x.summary'), checked: nm('x.checked_qty'), defects: nm('x.defect_qty'), inspected_on: dy(d('coalesce(x.inspected_at, x.created_at)')), by: tx(staffName('x.created_by')) },
    list: ['order_no', 'customer', 'result', 'checked', 'defects', 'inspected_on'], sort: 'inspected_on',
    link: { sql: `'/staff/orders/' || o.id`, roles: ALL },
  },
  claims: {
    about: 'damage and loss claims',
    roles: ALL,
    from: 'claims x join customers c on c.id = x.customer_id left join orders o on o.id = x.order_id left join shipments s on s.id = x.shipment_id',
    scope: { support: OWN },
    fields: {
      claim_no: tx('x.claim_no'), ...CUSTOMER, order_no: tx('o.order_no'), tracking_no: tx('s.tracking_no'), kind: tx('x.kind', 'damage | loss'), status: tx('x.status', 'submitted | under_review | approved | rejected | paid'), open: bl(`x.status in ('submitted', 'under_review', 'approved')`, 'not closed yet'),
      description: tx('x.description'), currency: tx('x.currency'), claimed: nm('x.claimed_amount', undefined, { money: true, cur: 'currency' }), decided: nm('x.decided_amount', undefined, { money: true, cur: 'currency' }), created_on: dy(d('x.created_at')), days_open: nm(`(case when x.status in ('submitted', 'under_review', 'approved') then ${TODAY} - ${d('x.created_at')} end)`),
    },
    list: ['claim_no', 'customer', 'kind', 'status', 'created_on', 'days_open'], sort: 'created_on',
    link: { sql: `'/staff/claims/' || x.id`, roles: ALL },
  },
  tickets: {
    about: 'customer support tickets',
    roles: ['support', 'ops', 'admin'],
    from: 'tickets t join customers c on c.id = t.customer_id left join orders o on o.id = t.order_id',
    scope: { support: OWN },
    fields: {
      ticket_no: tx('t.ticket_no'), subject: tx('t.subject'), category: tx('t.category', 'order | shipment | billing | account | other'), status: tx('t.status', 'open (waiting for us) | answered (waiting for the customer) | resolved | closed'), ...CUSTOMER, order_no: tx('o.order_no'),
      employee: tx(staffName('t.assigned_to')), created_on: dy(d('t.created_at')), last_message_on: dy(d('t.last_message_at')), answered: bl(`(${firstReply} is not null)`), hours_to_first_reply: nm(`round((extract(epoch from (${firstReply} - t.created_at)) / 3600)::numeric, 1)`),
      days_waiting_for_us: nm(`(case when t.status = 'open' then ${TODAY} - ${d('t.last_message_at')} end)`),
    },
    list: ['ticket_no', 'subject', 'customer', 'status', 'employee', 'created_on', 'days_waiting_for_us'], sort: 'created_on',
    link: { sql: `'/staff/tickets/' || t.id`, roles: ['support', 'ops', 'admin'] },
  },
  projects: {
    about: 'internal team projects and their progress',
    roles: ALL,
    from: 'task_projects p join staff_users ow on ow.id = p.owner_id',
    scope: { support: IN_PROJECT, ops: IN_PROJECT, finance: IN_PROJECT },
    fields: {
      project: tx('p.name'), description: tx('p.description'), manager: tx('ow.name'), status: tx('p.status', 'active | on_hold | done | archived'), finished: bl(`(p.status in ('done', 'archived'))`), start_on: dy('p.start_on'), end_on: dy('p.end_on', 'planned end'), created_on: dy(d('p.created_at')),
      late: bl(`(p.status in ('active', 'on_hold') and p.end_on < ${TODAY})`, 'planned end has passed and not done'), days_late: nm(`(case when p.status in ('active', 'on_hold') then greatest(0, ${TODAY} - p.end_on) end)`),
      tasks: nm(pt()), done_tasks: nm(pt(`t.status = 'done'`)), open_tasks: nm(pt(`t.status <> 'done'`)), late_tasks: nm(pt(`t.status <> 'done' and t.due_on < ${TODAY}`)), waiting_tasks: nm(pt(`t.status = 'waiting'`)), done_late_tasks: nm(pt(`t.status = 'done' and ${d('t.done_at')} > t.due_on`)),
      progress_percent: nm(`(select round(100.0 * count(*) filter (where t.status = 'done') / nullif(count(*), 0)) from staff_tasks t where t.project_id = p.id)`), members: tx(`(select string_agg(m.name, ', ' order by m.name) from task_project_members pm join staff_users m on m.id = pm.staff_id where pm.project_id = p.id)`),
      last_activity_on: dy(`(select max(${d('t.updated_at')}) from staff_tasks t where t.project_id = p.id)`),
    },
    list: ['project', 'manager', 'status', 'end_on', 'progress_percent', 'tasks', 'open_tasks', 'late_tasks', 'days_late'], sort: 'created_on',
    link: { sql: `'/staff/tasks/projects/' || p.id`, roles: ALL },
  },
  tasks: {
    about: 'employee tasks',
    roles: ALL,
    from: 'staff_tasks t join staff_users u on u.id = t.assignee_id left join task_projects p on p.id = t.project_id left join customers c on c.id = t.customer_id',
    scope: MINE,
    fields: {
      task: tx(`coalesce(nullif(t.title, ''), t.kind)`), employee: tx('u.name', 'who must do it'), employee_role: tx('u.role', 'support = sales | ops | finance | admin'), given_by: tx(staffName('t.created_by')), project: tx('p.name'), customer: tx(`coalesce(nullif(c.company_name, ''), c.full_name)`), kind: tx('t.kind', 'manual | follow_up (call the customer) | acd | …'),
      priority: tx('t.priority', 'low | normal | high | urgent'), status: tx('t.status', 'todo | in_progress | waiting | done'), open: bl(`t.status <> 'done'`), late: bl(`(t.status <> 'done' and t.due_on < ${TODAY})`, 'open and past the due date'), days_late: nm(`(case when t.status <> 'done' then greatest(0, ${TODAY} - t.due_on) end)`),
      due_on: dy('t.due_on'), created_on: dy(d('t.created_at')), done_on: dy(d('t.done_at')), done_on_time: bl(`(case when t.status = 'done' then ${d('t.done_at')} <= t.due_on end)`), days_to_finish: nm(`(${d('t.done_at')} - ${d('t.created_at')})`),
    },
    list: ['task', 'employee', 'project', 'status', 'priority', 'due_on', 'days_late'], sort: 'due_on',
    link: { sql: `'/staff/tasks/' || t.id`, roles: ALL },
  },
  store_products: {
    about: 'products of the online store',
    roles: ALL,
    from: 'store_products x join store_categories k on k.id = x.category_id',
    fields: { product: tx(`x.name->>'en'`), product_ar: tx(`x.name->>'ar'`), category: tx(`k.name->>'en'`), category_ar: tx(`k.name->>'ar'`), brand: tx('x.brand'), model: tx('x.model'), summary_ar: tx(`x.summary->>'ar'`), hidden: bl('x.hidden', 'not shown to customers'), quote_requests: nm('(select count(*)::int from store_quote_requests r where r.product_id = x.id)'), created_on: dy(d('x.created_at')) },
    list: ['product', 'product_ar', 'category', 'brand', 'model', 'quote_requests'], sort: 'created_on',
    link: { sql: `'/staff/store/' || x.id`, roles: ['admin'] },
  },
  store_requests: {
    about: 'price requests customers sent from the store',
    roles: ['support', 'admin'],
    from: 'store_quote_requests r join store_products x on x.id = r.product_id join customers c on c.id = r.customer_id',
    scope: { support: OWN },
    fields: { product: tx(`x.name->>'en'`), product_ar: tx(`x.name->>'ar'`), ...CUSTOMER, ...PHONE, ...SALES_REP, quantity: nm('r.quantity'), note: tx('r.note'), status: tx('r.status', 'new | answered | closed'), handled_by: tx(staffName('r.handled_by')), created_on: dy(d('r.created_at')), days_to_answer: nm(`(${d('r.handled_at')} - ${d('r.created_at')})`) },
    list: ['product_ar', 'customer', 'customer_phone', 'quantity', 'status', 'created_on'], sort: 'created_on',
  },
  container_prices: {
    about: 'price list of shipping trips (container prices per route and shipping line)',
    roles: ['admin'],
    from: 'price_trips x',
    fields: {
      from_port: tx('x.load_port'), to_port: tx('x.dest_port'), carrier: tx('x.carrier'), departs_on: dy('x.depart_on'), arrives_on: dy('x.arrive_on'), sea_days: nm('(x.arrive_on - x.depart_on)'), expired: bl(`x.depart_on < ${TODAY}`), hidden: bl('x.hidden'),
      price_20: nm('x.price_20', '20 ft', { money: true, cur: 'currency_20' }), currency_20: tx('x.price_20_cur'), price_40: nm('x.price_40', '40 HQ', { money: true, cur: 'currency_40' }), currency_40: tx('x.price_40_cur'), note: tx('x.note'), updated_by: tx(staffName('x.updated_by')), updated_on: dy(d('x.updated_at')),
    },
    list: ['from_port', 'to_port', 'carrier', 'departs_on', 'arrives_on', 'price_20', 'currency_20', 'price_40', 'currency_40'], sort: 'departs_on',
    link: { sql: `'/staff/pricing/' || x.id`, roles: ['admin'] },
  },
  employees: {
    about: 'staff accounts with their current load',
    roles: ['admin'],
    from: 'staff_users u',
    fields: {
      employee: tx('u.name'), role: tx('u.role', 'support = sales | ops | finance | admin | pricing'), sales_manager: bl('u.team_lead'), status: tx('u.status', 'active | disabled'), email: tx('u.email'), phone: tx('u.phone'),
      last_sign_in: dy(`(select max(${d('x.last_seen_at')}) from staff_sessions x where x.staff_id = u.id)`, 'last day seen in the system'), days_since_seen: nm(`(${TODAY} - (select max(${d('x.last_seen_at')}) from staff_sessions x where x.staff_id = u.id))`),
      customers: nm('(select count(*)::int from customers c where c.owner_id = u.id)'), open_tasks: nm(`(select count(*)::int from staff_tasks t where t.assignee_id = u.id and t.status <> 'done')`), late_tasks: nm(`(select count(*)::int from staff_tasks t where t.assignee_id = u.id and t.status <> 'done' and t.due_on < ${TODAY})`),
      late_follow_ups: nm(`(select count(*)::int from customers c where c.owner_id = u.id and ${d('c.follow_up_at')} < ${TODAY})`), actions_30_days: nm(`(select count(*)::int from audit_log g where g.actor_type = 'staff' and g.actor_id = u.id and g.created_at > now() - interval '30 days')`, 'actions recorded in the last 30 days'),
    },
    list: ['employee', 'role', 'status', 'customers', 'open_tasks', 'late_tasks', 'actions_30_days', 'last_sign_in'], sort: 'late_tasks',
    link: { sql: `'/staff/performance/' || u.id`, roles: ['admin'] },
  },
  activity: {
    about: 'activity log: who did what in the system',
    roles: ['admin'],
    from: `audit_log g left join staff_users u on g.actor_type = 'staff' and u.id = g.actor_id`,
    fields: { employee: tx('u.name', 'empty = a customer or the system'), employee_role: tx('u.role'), done_by: tx('g.actor_type', 'staff | customer | system'), action: tx('g.action', 'e.g. order.status, quote.send, invoice.issue, payment.confirm, customer.create, shipment.event, task.done, warehouse.received'), area: tx('g.entity'), day: dy(d('g.created_at')) },
    list: ['day', 'employee', 'done_by', 'action', 'area'], sort: 'day',
  },
  sales_actions: {
    about: 'what sales did with customers: stage changes, follow-ups, assignments',
    roles: ['support', 'admin'],
    from: 'crm_events e join customers c on c.id = e.customer_id left join staff_users u on u.id = e.staff_id',
    scope: { support: OWN },
    fields: { employee: tx('u.name'), ...CUSTOMER, kind: tx('e.kind', 'stage | follow_up | serious | assigned | created'), value: tx(`(case when e.kind = 'assigned' then null else e.value end)`, 'for kind = stage: the new stage'), day: dy(d('e.created_at')) },
    list: ['day', 'employee', 'customer', 'kind', 'value'], sort: 'day',
  },
  credit_requests: {
    about: 'requests to management to sell on credit',
    roles: ['admin'],
    from: 'approval_requests x join orders o on o.id = x.order_id join customers c on c.id = o.customer_id',
    fields: { order_no: tx('o.order_no'), ...CUSTOMER, requested_by: tx(staffName('x.requested_by')), reason: tx('x.reason'), credit_days: nm('x.days'), status: tx('x.status', 'pending | approved | rejected'), decided_by: tx(staffName('x.decided_by')), created_on: dy(d('x.created_at')) },
    list: ['order_no', 'customer', 'requested_by', 'reason', 'credit_days', 'status', 'created_on'], sort: 'created_on',
    link: { sql: `'/staff/approvals'`, roles: ['admin'] },
  },
};

/** The datasets of a role, without the fields it may not see. */
export function datasetsFor(role: string): Record<string, Dataset> {
  const r = role as DataRole;
  return Object.fromEntries(Object.entries(DATASETS).filter(([, v]) => v.roles.includes(r)).map(([name, v]) => {
    const fields = Object.fromEntries(Object.entries(v.fields).filter(([, f]) => (!f.only || f.only.includes(r)) && !(f.money && r === 'ops')));
    return [name, { ...v, fields, list: v.list.filter((c) => fields[c]) }];
  }));
}
