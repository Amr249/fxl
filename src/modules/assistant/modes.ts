// The three tools an employee can switch on under the message box. None switched on = the assistant decides by itself.
export const MODES = ['analyst', 'dashboard', 'support'] as const;
export type Mode = (typeof MODES)[number];
export const isMode = (v: unknown): v is Mode => MODES.includes(v as Mode);

/**
 * What a switched-on tool changes: the lookups offered first and how to work. Every lookup the employee may use stays
 * available, so a question outside the tool is still answered and never mistaken for a missing permission.
 */
export const MODE_RULES: Record<Mode, { first: string[]; rules: string }> = {
  analyst: {
    first: ['analyse_data', 'finance_report', 'finance_home', 'overdue_debts', 'team_sales_performance', 'team_ops_performance', 'commissions', 'my_sales_kpis', 'my_ops_indicators'],
    rules: `The employee switched on DATA ANALYST. Treat the message as a question to analyse, not only to look up:
- Compare with the previous period of the same length whenever the question is about a period, and give the change as a number and a percentage.
- Break the figure down once (by month, employee, customer, service or stage, whichever explains it best) and name what drives it.
- Answer in this order: the conclusion in one sentence, a small table of the figures, then one or two sentences on what stands out. Say which period and how many records the figures cover.`,
  },
  dashboard: {
    first: ['what_needs_attention', 'list_tasks', 'overdue_tasks', 'my_sales_kpis', 'my_ops_indicators', 'finance_home', 'recent_activity'],
    rules: `The employee switched on DASHBOARD ASSISTANT. Help them run their day in this system:
- For what is waiting, late or new, look it up and give a short list ordered by urgency, each line with its count and a link to the page where it is handled.
- For how or where to do something, answer from the system guide with the steps and the page link.
- Finish with the single thing to open first, when there is one.`,
  },
  support: {
    first: ['search_customers', 'get_customer', 'list_tickets', 'get_order', 'list_orders', 'get_shipment', 'list_shipments', 'list_quotes', 'get_container', 'company_articles'],
    rules: `The employee switched on SUPPORT: they are answering a customer.
- Find the exact record first (by order number, tracking number, customer name, customer number or mobile) and answer from it: where it stands, the next step and the expected date if the record has one. If several match, list them and ask which one.
- Then add a short reply the employee can send to the customer, in the language of the customer's question, under the heading ${'"رد جاهز للعميل"'} (or "Reply for the customer" in English). Never put internal notes, cost, profit, commission or another customer's data in that reply, and never promise a date the record does not show.`,
  },
};
