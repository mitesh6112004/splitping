export interface IBalanceEntry {
  userId: string;
  amount: number;
}

export interface IExpenseInput {
  paidBy: IBalanceEntry[];
  splits: IBalanceEntry[];
}

export interface ISettlementInput {
  from: string;
  to: string;
  amount: number;
  status: "PENDING" | "CONFIRMED" | "REJECTED";
}

export interface ISimplifiedTransaction {
  from: string;
  to: string;
  amount: number;
}

export const roundToTwo = (num: number): number => {
  return Math.round((num + Number.EPSILON) * 100) / 100;
};

export const calculateEqualSplits = (
  totalAmount: number,
  userIds: string[],
): IBalanceEntry[] => {
  if (userIds.length === 0) return [];

  const totalPaise = Math.round(totalAmount * 100);
  const baseSharePaise = Math.floor(totalPaise / userIds.length);
  let remainderPaise = totalPaise - baseSharePaise * userIds.length;

  return userIds.map((userId) => {
    const extraPaisa = remainderPaise > 0 ? 1 : 0;
    if (remainderPaise > 0) remainderPaise--;

    return {
      userId,
      amount: (baseSharePaise + extraPaisa) / 100,
    };
  });
};

export const calculateNetBalances = (
  expenses: IExpenseInput[],
  settlements: ISettlementInput[],
): Record<string, number> => {
  const balances: Record<string, number> = {};

  const addBalance = (userId: string, delta: number) => {
    balances[userId] = roundToTwo((balances[userId] ?? 0) + delta);
  };

  for (const expense of expenses) {
    for (const payer of expense.paidBy) {
      addBalance(payer.userId, payer.amount);
    }
    for (const split of expense.splits) {
      addBalance(split.userId, -split.amount);
    }
  }

  for (const settlement of settlements) {
    if (settlement.status !== "CONFIRMED") continue;
    addBalance(settlement.from, settlement.amount);
    addBalance(settlement.to, -settlement.amount);
  }

  return balances;
};

export const simplifyDebts = (
  balances: Record<string, number>,
): ISimplifiedTransaction[] => {
  const debtors: { userId: string; amount: number }[] = [];
  const creditors: { userId: string; amount: number }[] = [];

  for (const [userId, rawBalance] of Object.entries(balances)) {
    const balance = roundToTwo(rawBalance);
    if (balance < -0.01) {
      debtors.push({ userId, amount: Math.abs(balance) });
    } else if (balance > 0.01) {
      creditors.push({ userId, amount: balance });
    }
  }

  debtors.sort((a, b) => b.amount - a.amount);
  creditors.sort((a, b) => b.amount - a.amount);

  const transactions: ISimplifiedTransaction[] = [];
  let i = 0;
  let j = 0;

  while (i < debtors.length && j < creditors.length) {
    const debtor = debtors[i]!;
    const creditor = creditors[j]!;

    const settledAmount = roundToTwo(Math.min(debtor.amount, creditor.amount));

    if (settledAmount > 0) {
      transactions.push({
        from: debtor.userId,
        to: creditor.userId,
        amount: settledAmount,
      });
    }

    debtor.amount = roundToTwo(debtor.amount - settledAmount);
    creditor.amount = roundToTwo(creditor.amount - settledAmount);

    if (debtor.amount <= 0.01) i++;
    if (creditor.amount <= 0.01) j++;
  }

  return transactions;
};
