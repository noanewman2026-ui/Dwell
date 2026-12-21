import type { ExpenseSplit, SimplifiedTransfer } from '../types/database';

export interface ExpenseLike {
  paid_by: string;
  amount: number;
  splits: Pick<ExpenseSplit, 'user_id' | 'owed_amount'>[];
}

export interface SettlementLike {
  from_user: string;
  to_user: string;
  amount: number;
}

/**
 * Greedy min-cash-flow debt simplification.
 * Turns A->B->C chains into the fewest direct transfers possible.
 */
export function simplifyDebts(
  memberIds: string[],
  expenses: ExpenseLike[],
  settlements: SettlementLike[]
): SimplifiedTransfer[] {
  const balances: Record<string, number> = {};
  for (const id of memberIds) balances[id] = 0;

  for (const e of expenses) {
    balances[e.paid_by] = (balances[e.paid_by] ?? 0) + Number(e.amount);
    for (const s of e.splits) {
      balances[s.user_id] = (balances[s.user_id] ?? 0) - Number(s.owed_amount);
    }
  }

  for (const st of settlements) {
    balances[st.from_user] = (balances[st.from_user] ?? 0) + Number(st.amount);
    balances[st.to_user] = (balances[st.to_user] ?? 0) - Number(st.amount);
  }

  const creditors = Object.entries(balances)
    .map(([id, amt]) => ({ id, amount: Math.round(amt * 100) / 100 }))
    .filter((x) => x.amount > 0.01)
    .sort((a, b) => b.amount - a.amount);

  const debtors = Object.entries(balances)
    .map(([id, amt]) => ({ id, amount: -Math.round(amt * 100) / 100 }))
    .filter((x) => x.amount > 0.01)
    .sort((a, b) => b.amount - a.amount);

  const transfers: SimplifiedTransfer[] = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const amount = Math.round(Math.min(debtors[i].amount, creditors[j].amount) * 100) / 100;
    if (amount > 0.01) {
      transfers.push({ fromUser: debtors[i].id, toUser: creditors[j].id, amount });
    }
    debtors[i].amount -= amount;
    creditors[j].amount -= amount;
    if (debtors[i].amount < 0.01) i++;
    if (creditors[j].amount < 0.01) j++;
  }
  return transfers;
}
