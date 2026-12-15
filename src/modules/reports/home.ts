import 'server-only';
import { ksaDay } from '@/modules/finance/fx';
import { reportsRepo } from './repo';
import { addDays, rateBook, tally, type Amount } from './service';

export type FinanceHome = {
  drafts: number; // invoices waiting for the accountant's review
  receipts: number; // bank transfer receipts waiting for confirmation
  pendingExpenses: number; // expenses waiting for the owner
  overdueCount: number; overdue: Amount; // open invoices past their due date
  receivedToday: Amount; // confirmed payments of the Saudi day
};

/** The accountant's indicators on the staff home page. */
export async function financeHome(): Promise<FinanceHome> {
  const today = ksaDay();
  const at = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) - 3 * 3_600_000); // Saudi midnight
  const [h, rates] = await Promise.all([reportsRepo.home(at(today), at(addDays(today, 1)), new Date()), reportsRepo.rates()]);
  const rate = rateBook(rates);
  const overdue = tally(rate);
  h.overdue.forEach((r) => overdue.add(r.currency, r.amount, r.day));
  const received = tally(rate);
  h.today.forEach((r) => received.add(r.currency, r.amount, r.day));
  return {
    drafts: h.drafts, receipts: h.receipts, pendingExpenses: h.pendingExpenses,
    overdueCount: h.overdue.reduce((a, r) => a + r.n, 0), overdue: overdue.done(), receivedToday: received.done(),
  };
}
