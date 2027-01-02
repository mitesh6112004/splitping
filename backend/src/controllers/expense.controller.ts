import { writeExpense } from "../utils/groupLock.js";
import { validDay } from "../utils/dates.js";
import { isId, isText } from "../utils/validation.js";
import { Response } from "express";
import { Expense } from "../models/expense.model.js";
import { Group } from "../models/group.model.js";
import { AuthRequest } from "../middlewares/auth.middleware.js";
import { isMoney, amountsMatch, calculateEqualSplits, calculatePercentageSplits } from "../utils/splitEngine.js";
import { io, notifyBalances } from "../server.js";

interface PaidByInput {
  user: string;
  amount: number;
}

interface SplitInput {
  user: string;
  amount?: number;
  percentage?: number;
}

// POST and PATCH use the same checks and always store calculated shares.
export function prepareFinancials(body: Record<string, unknown>, memberSet: Set<string>) {
  const { amount: totalAmount, paidBy, splitType, splits } = body;
  if (!isMoney(totalAmount)) return "Use a positive amount with at most two decimal places";
  if (!Array.isArray(paidBy) || !paidBy.length) return "At least one payer is required";
  if (!Array.isArray(splits) || !splits.length) return "At least one participant is required";

  const paidByList: PaidByInput[] = paidBy;
  const payerIds = new Set<string>();
  for (const item of paidByList) {
    if (!isId(item?.user) || !isMoney(item.amount)) return "Invalid payer ID or amount";
    const id = item.user.toLowerCase();
    if (!memberSet.has(id)) return "All payers must be group members";
    if (payerIds.has(id)) return "Duplicate user in paidBy list";
    payerIds.add(id);
  }
  if (!amountsMatch(totalAmount, paidByList)) return "Total paid amount must match expense amount";

  const splitList: SplitInput[] = splits;
  const participantIds = new Set<string>();
  for (const item of splitList) {
    if (!isId(item?.user)) return "Invalid split participant ID";
    if (item.amount !== undefined && !isMoney(item.amount)) return "Invalid split amount";
    if (item.percentage !== undefined &&
        (!Number.isFinite(item.percentage) || item.percentage <= 0 || item.percentage > 100)) {
      return "Invalid split percentage";
    }
    const id = item.user.toLowerCase();
    if (!memberSet.has(id)) return "All split participants must be group members";
    if (participantIds.has(id)) return "Duplicate user in splits list";
    participantIds.add(id);
  }

  let computedSplits: { user: string; amount: number }[];
  if (splitType === "EQUAL") {
    computedSplits = calculateEqualSplits(totalAmount, [...participantIds]).map(entry => ({
      user: entry.userId,
      amount: entry.amount,
    }));
  } else if (splitType === "EXACT") {
    if (!amountsMatch(totalAmount, splitList)) return "Exact split amounts must match total amount";
    computedSplits = splitList.map(item => ({ user: item.user, amount: item.amount! }));
  } else if (splitType === "PERCENTAGE") {
    const shares = calculatePercentageSplits(totalAmount, splitList);
    if (!shares) return "Positive percentages must add up to 100";
    computedSplits = shares;
  } else {
    return "Invalid split type";
  }

  return {
    totalAmount,
    paidBy: paidByList.map(({ user, amount }) => ({ user, amount })),
    splitType,
    splits: computedSplits,
  } as const;
}

export const createExpense = async (
  req: AuthRequest,
  res: Response,
): Promise<void> => {
  try {
    const userId = req.userId;
    if (!userId) {
      res.status(401).json({ message: "Not authorized" });
      return;
    }

    const { groupId, title, date } = req.body ?? {};
    if (!isId(groupId) || !isText(title)) {
      res.status(400).json({ message: "Valid groupId and title are required" });
      return;
    }

    if (date !== undefined && !validDay(date)) {
      res.status(400).json({ message: "Use a valid YYYY-MM-DD expense date" });
      return;
    }
    const group = await Group.findById(groupId);
    if (!group) {
      res.status(404).json({ message: "Group not found" });
      return;
    }

    const memberSet = new Set(
      group.members.map((memberId) => String(memberId)),
    );
    if (!memberSet.has(userId)) {
      res.status(403).json({ message: "Access denied, not a group member" });
      return;
    }

    const financials = prepareFinancials(req.body, memberSet);
    if (typeof financials === "string") {
      res.status(400).json({ message: financials });
      return;
    }
    const expense = await writeExpense(groupId, res, () => Expense.create({
      group: groupId,
      title: title.trim(),
      date: date ? new Date(date + "T00:00:00+05:30") : undefined,
      ...financials,
      createdBy: userId,
    }));
    if (!expense) return;

    await expense.populate("paidBy.user", "name email");
    await expense.populate("splits.user", "name email");

    notifyBalances(String(expense.group), group.members);
    io.to(`group:${expense.group}`).emit("expense:created", { expense });

    res.status(201).json({ expense });
  } catch {
    res.status(500).json({ message: "Server error while creating expense" });
  }
};

export const updateExpense = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { expenseId } = req.params;
    if (!isId(expenseId)) {
      res.status(400).json({ message: "Invalid expenseId" });
      return;
    }

    const original = await Expense.findById(expenseId);
    if (!original) {
      res.status(404).json({ message: "Expense not found" });
      return;
    }
    const group = await Group.findById(original.group);
    if (!group) {
      res.status(404).json({ message: "Group not found" });
      return;
    }
    const members = new Set(group.members.map(String));
    if (!req.userId || !members.has(req.userId)) {
      res.status(403).json({ message: "Access denied, not a group member" });
      return;
    }
    if (String(original.createdBy) !== req.userId) {
      res.status(403).json({ message: "Only the expense creator can edit it" });
      return;
    }

    const body = req.body;
    const financialFields = ["amount", "paidBy", "splitType", "splits"];
    if (!body || typeof body !== "object" || Array.isArray(body) || !Object.keys(body).length ||
        Object.keys(body).some(key => key !== "title" && !financialFields.includes(key))) {
      res.status(400).json({ message: "Only title, amount, paidBy, splitType and splits can be edited" });
      return;
    }

    const changes: Record<string, unknown> = {};
    if ("title" in body) {
      if (!isText(body.title)) {
        res.status(400).json({ message: "Title must be a non-empty string" });
        return;
      }
      changes.title = body.title.trim();
    }

    // Rounded shares cannot tell us the original percentages.
    if (financialFields.some(key => key in body)) {
      if (!financialFields.every(key => key in body)) {
        res.status(400).json({ message: "Send amount, paidBy, splitType and splits together" });
        return;
      }
      const financials = prepareFinancials(body, members);
      if (typeof financials === "string") {
        res.status(400).json({ message: financials });
        return;
      }
      Object.assign(changes, financials);
    }

    const expense = await writeExpense(String(original.group), res, () => Expense.findByIdAndUpdate(
      expenseId,
      { $set: changes },
      { returnDocument: "after", runValidators: true },
    ).populate("paidBy.user splits.user", "name email"));
    if (expense === undefined) return;
    if (!expense) {
      res.status(404).json({ message: "Expense not found" });
      return;
    }
    notifyBalances(String(expense.group), group.members);
    io.to(`group:${expense.group}`).emit("expense:updated", { expense });
    res.status(200).json({ expense });
  } catch {
    res.status(500).json({ message: "Server error while updating expense" });
  }
};

export const getGroupExpenses = async (
  req: AuthRequest,
  res: Response,
): Promise<void> => {
  try {
    const userId = req.userId;
    const { groupId } = req.params;
    if (!isId(groupId)) {
      res.status(400).json({ message: "Invalid groupId" });
      return;
    }

    const group = await Group.findById(groupId);
    if (!group) {
      res.status(404).json({ message: "Group not found" });
      return;
    }

    const isMember = group.members.some(
      (memberId) => String(memberId) === userId,
    );
    if (!isMember) {
      res.status(403).json({ message: "Access denied, not a group member" });
      return;
    }

    const expenses = await Expense.find({ group: groupId })
      .populate("paidBy.user", "name email")
      .populate("splits.user", "name email")
      .populate("createdBy", "name email")
      .sort({ createdAt: -1 });

    res.status(200).json({ expenses });
  } catch {
    res.status(500).json({ message: "Server error while fetching expenses" });
  }
};

export const deleteExpense = async (
  req: AuthRequest,
  res: Response,
): Promise<void> => {
  try {
    const userId = req.userId;
    const { expenseId } = req.params;
    if (!isId(expenseId)) {
      res.status(400).json({ message: "Invalid expenseId" });
      return;
    }

    const expense = await Expense.findById(expenseId);
    if (!expense) {
      res.status(404).json({ message: "Expense not found" });
      return;
    }

    const group = await Group.findById(expense.group);
    if (!group) {
      res.status(404).json({ message: "Group not found" });
      return;
    }

    const isMember = group.members.some(
      (memberId) => String(memberId) === userId,
    );
    if (!isMember) {
      res.status(403).json({ message: "Access denied, not a group member" });
      return;
    }

    if (String(expense.createdBy) !== userId) {
      res
        .status(403)
        .json({ message: "Only the expense creator can delete it" });
      return;
    }

    if (!await writeExpense(String(expense.group), res, () => expense.deleteOne())) return;

    notifyBalances(String(expense.group), group.members);
    io.to(`group:${expense.group}`).emit("expense:deleted", {
      expenseId: String(expense._id),
      groupId: String(expense.group),
    });

    res.status(200).json({ message: "Expense deleted successfully" });
  } catch {
    res.status(500).json({ message: "Server error while deleting expense" });
  }
};
