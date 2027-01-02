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
    const next = (balances[userId] ?? 0) + Math.round(delta * 100);
    if (!Number.isSafeInteger(next)) throw new Error("Invalid balance in paise");
    balances[userId] = next;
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

  const total = Object.values(balances).reduce((sum, amount) => sum + BigInt(amount), 0n);
  if (total !== 0n) throw new Error("Group balances must sum to zero");
  for (const id of Object.keys(balances)) balances[id] = balances[id]! / 100;
  return balances;
};

export const simplifyDebts = (
  balances: Record<string, number>,
): ISimplifiedTransaction[] => {
  const debtors: { userId: string; amount: number }[] = [];
  const creditors: { userId: string; amount: number }[] = [];

  for (const [userId, rawBalance] of Object.entries(balances)) {
    const balance = Math.round(rawBalance * 100);
    if (balance < 0) {
      debtors.push({ userId, amount: Math.abs(balance) });
    } else if (balance > 0) {
      creditors.push({ userId, amount: balance });
    }
  }

  const byAmount = (a: IBalanceEntry, b: IBalanceEntry) =>
    b.amount - a.amount || a.userId.localeCompare(b.userId);
  debtors.sort(byAmount);
  creditors.sort(byAmount);

  const transactions: ISimplifiedTransaction[] = [];
  // Clear exact pairs first so a larger debt need not split a smaller payment.
  for (const debtor of debtors) {
    const match = creditors.find(creditor => creditor.amount === debtor.amount);
    if (!match) continue;
    transactions.push({ from: debtor.userId, to: match.userId, amount: debtor.amount / 100 });
    debtor.amount = 0;
    match.amount = 0;
  }

  let i = 0;
  let j = 0;

  while (i < debtors.length && j < creditors.length) {
    const debtor = debtors[i]!;
    const creditor = creditors[j]!;

    const settledAmount = Math.min(debtor.amount, creditor.amount);

    if (settledAmount > 0) {
      transactions.push({
        from: debtor.userId,
        to: creditor.userId,
        amount: settledAmount / 100,
      });
    }

    debtor.amount -= settledAmount;
    creditor.amount -= settledAmount;

    if (debtor.amount === 0) i++;
    if (creditor.amount === 0) j++;
  }

  return transactions;
};

// Use the same decimal scale for all percentages, including fractions like 33.333.
export function calculatePercentageSplits(
  total: number,
  splits: { user: string; percentage?: number }[],
) {
  if (!isMoney(total)) return null;
  const decimals: string[] = [];
  let places = 0;
  for (const { percentage } of splits) {
    if (typeof percentage !== "number" || !(percentage > 0 && percentage <= 100)) return null;
    const decimal = String(percentage);
    if (decimal.includes("e")) return null;
    decimals.push(decimal);
    places = Math.max(places, decimal.split(".")[1]?.length ?? 0);
  }

  // BigInt keeps multiplication exact even for long decimal percentages.
  const weights = decimals.map(decimal => {
    const [whole, fraction = ""] = decimal.split(".");
    return BigInt(whole + fraction.padEnd(places, "0"));
  });
  const hundred = 100n * 10n ** BigInt(places);
  if (weights.reduce((sum, weight) => sum + weight, 0n) !== hundred) return null;

  const paise = Math.round(total * 100);
  const shares = weights.map((weight, index) => {
    const product = BigInt(paise) * weight;
    return { index, amount: Number(product / hundred), remainder: product % hundred };
  });
  const remaining = paise - shares.reduce((sum, share) => sum + share.amount, 0);
  // Stable sort keeps request order for equal remainders.
  const ranked = [...shares].sort((a, b) => Number(b.remainder - a.remainder));
  for (let i = 0; i < remaining; i++) ranked[i]!.amount++;
  return splits.map(({ user }, i) => ({ user, amount: shares[i]!.amount / 100 }));
}

export function isMoney(value: unknown): value is number {
  if (typeof value !== "number" || value <= 0) return false;
  const paise = Math.round(value * 100);
  return Number.isSafeInteger(paise) && paise / 100 === value;
}

export function amountsMatch(total: number, entries: { amount?: number }[]) {
  if (!isMoney(total)) return false;
  let sum = 0;
  for (const entry of entries) {
    if (!isMoney(entry?.amount)) return false;
    sum += Math.round(entry.amount * 100);
  }
  return sum === Math.round(total * 100);
}
