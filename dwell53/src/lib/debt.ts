import type { Expense, Settlement, SimplifiedTransfer } from '@/types/database';

const toCents = (n: number): number => Math.round((Number(n) || 0) * 100);
const fromCents = (c: number): number => c / 100;

export function computeNetBalances(
  memberIds: string[],
  expenses: Expense[],
  settlements: Settlement[]
): Record<string, number> {
  const cents: Record<string, number> = {};
  for (const id of memberIds) cents[id] = 0;

  for (const e of expenses) {
    cents[e.paid_by] = (cents[e.paid_by] ?? 0) + toCents(e.amount);
    for (const s of e.splits ?? []) {
      cents[s.user_id] = (cents[s.user_id] ?? 0) - toCents(s.owed_amount);
    }
  }

  for (const st of settlements) {
    if (st.status !== 'confirmed') continue;
    cents[st.from_user] = (cents[st.from_user] ?? 0) + toCents(st.amount);
    cents[st.to_user] = (cents[st.to_user] ?? 0) - toCents(st.amount);
  }

  const out: Record<string, number> = {};
  for (const [id, c] of Object.entries(cents)) out[id] = fromCents(c);
  return out;
}

export function simplifyDebts(
  memberIds: string[],
  expenses: Expense[],
  settlements: Settlement[]
): SimplifiedTransfer[] {
  const balances = computeNetBalances(memberIds, expenses, settlements);

  const creditors = Object.entries(balances)
    .map(([id, amt]) => ({ id, cents: toCents(amt) }))
    .filter((x) => x.cents > 1)
    .sort((a, b) => b.cents - a.cents);

  const debtors = Object.entries(balances)
    .map(([id, amt]) => ({ id, cents: -toCents(amt) }))
    .filter((x) => x.cents > 1)
    .sort((a, b) => b.cents - a.cents);

  const transfers: SimplifiedTransfer[] = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const c = Math.min(debtors[i].cents, creditors[j].cents);
    if (c > 1) {
      transfers.push({ fromUser: debtors[i].id, toUser: creditors[j].id, amount: fromCents(c) });
    }
    debtors[i].cents -= c;
    creditors[j].cents -= c;
    if (debtors[i].cents <= 1) i++;
    if (creditors[j].cents <= 1) j++;
  }
  return transfers;
}
