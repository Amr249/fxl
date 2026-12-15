import Link from '@/ui/link';
import { DeleteAccountForm, AccountForm, type AccountOption } from '@/modules/accounting/forms';
import { dict } from '@/modules/accounting/i18n';
import { ensureChart } from '@/modules/accounting/posting';
import { accountBalances, type BalanceRow } from '@/modules/accounting/reports';
import { ACCOUNT_TYPES, accountName, isAccountType, isUuid } from '@/modules/accounting/shared';
import { requireStaff } from '@/modules/staff/session';
import { Alert, Badge, ButtonLink, Card, Money, PageHead, Table } from '@/ui';

type Node = BalanceRow & { depth: number; rolled: number };

/** Accounts of one type in tree order, each with its balance plus the balances under it. */
function tree(rows: BalanceRow[], type: string): Node[] {
  const mine = rows.filter((r) => r.type === type);
  const ids = new Set(mine.map((r) => r.id));
  const out: Node[] = [];
  const walk = (parentId: string | null, depth: number): number => {
    let sum = 0;
    for (const r of mine.filter((x) => (parentId ? x.parentId === parentId : !x.parentId || !ids.has(x.parentId)))) {
      const node: Node = { ...r, depth, rolled: 0 };
      out.push(node);
      node.rolled = depth < 8 ? r.balance + walk(r.id, depth + 1) : r.balance;
      sum += node.rolled;
    }
    return sum;
  };
  walk(null, 0);
  return out;
}

export default async function AccountsPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ new?: string; edit?: string; type?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  await requireStaff(locale, ['finance']);
  const t = dict(locale);
  let failed = false;
  try { await ensureChart(); } catch (e) { console.error('chart seed failed', e); failed = true; }
  const rows = await accountBalances();
  const base = `/${locale}/staff/accounting/accounts`;
  const editing = sp.edit && isUuid(sp.edit) ? rows.find((r) => r.id === sp.edit) : undefined;
  const adding = sp.new === '1';
  const parents: AccountOption[] = rows.map((r) => ({ id: r.id, code: r.code, name: accountName(r, locale), type: r.type, isCash: r.isCash, currency: r.currency }));

  return (
    <>
      <PageHead label={t.label} title={t.accounts.title} sub={t.accounts.sub}
        action={adding || editing ? undefined : <ButtonLink href={`${base}?new=1`} variant="accent" icon="plus">{t.accounts.new}</ButtonLink>} />
      {failed && <div className="mb-6"><Alert>{t.errors.generic}</Alert></div>}

      {(adding || editing) && (
        <Card label={t.label} title={editing ? `${t.accounts.edit} · ${editing.code}` : t.accounts.new} className="mb-6"
          action={<Link href={base} className="text-sm text-muted hover:text-primary">{t.close}</Link>}>
          <AccountForm key={editing?.id ?? 'new'} locale={locale} account={editing} parents={parents} defaultType={sp.type && isAccountType(sp.type) ? sp.type : undefined} />
          {editing && !editing.systemKey && <div className="mt-6 border-t border-line pt-5"><DeleteAccountForm locale={locale} id={editing.id} /></div>}
        </Card>
      )}

      <div className="flex flex-col gap-6">
        {ACCOUNT_TYPES.map((type) => {
          const list = tree(rows, type);
          return (
            <Card key={type} title={t.type[type]} pad={false}
              action={<Link href={`${base}?new=1&type=${type}`} className="text-sm text-primary hover:underline">{t.accounts.new}</Link>}>
              <Table head={[t.col.code, t.col.account, t.accounts.balance, '']}>
                {list.map((a) => (
                  <tr key={a.id} className={a.active ? '' : 'text-muted'}>
                    <td className="w-24"><bdi dir="ltr">{a.code}</bdi></td>
                    <td>
                      <span className="flex flex-wrap items-center gap-2" style={{ paddingInlineStart: `${a.depth * 20}px` }}>
                        <span className="text-ink">{accountName(a, locale)}</span>
                        {a.isCash && <Badge tone="primary">{t.accounts.cash} · {a.currency}{a.country ? ` · ${t.country[a.country] ?? a.country}` : ''}</Badge>}
                        {a.systemKey && <Badge tone="deep">{t.accounts.system}</Badge>}
                        {!a.active && <Badge>{t.accounts.inactive}</Badge>}
                      </span>
                    </td>
                    <td><Link href={`/${locale}/staff/accounting/ledger?account=${a.id}`} className="hover:text-primary"><Money amount={a.rolled} currency="USD" /></Link></td>
                    <td className="text-end"><Link href={`${base}?edit=${a.id}`} className="text-sm text-primary hover:underline">{t.accounts.edit}</Link></td>
                  </tr>
                ))}
                {!list.length && <tr><td colSpan={4} className="text-muted">—</td></tr>}
              </Table>
            </Card>
          );
        })}
      </div>
    </>
  );
}
