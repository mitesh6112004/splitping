import { isId, isText } from "../utils/validation.js";
import { Response } from "express";
import { Expense } from "../models/expense.model.js";
import { Group } from "../models/group.model.js";
import { AuthRequest } from "../middlewares/auth.middleware.js";
import { isMoney, amountsMatch, calculateEqualSplits, calculatePercentageSplits } from "../utils/splitEngine.js";
import { io } from "../server.js";

interface PaidByInput {
  user: string;
  amount: number;
}

interface SplitInput {
  user: string;
  amount?: number;
  percentage?: number;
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

    const { groupId, title, amount, paidBy, splitType, splits } = req.body ?? {};

    if (!isId(groupId) || !isText(title) ||
        !["EQUAL", "EXACT", "PERCENTAGE"].includes(splitType) ||
        !Array.isArray(paidBy) || !Array.isArray(splits) ||
        !paidBy.length || !splits.length ||
        paidBy.some(item => !isId(item?.user) || !isMoney(item.amount)) ||
        splits.some(item => !isId(item?.user) ||
          (item.amount !== undefined && !isMoney(item.amount)) ||
          (item.percentage !== undefined && (!Number.isFinite(item.percentage) ||
            item.percentage <= 0 || item.percentage > 100)))) {
      res.status(400).json({ message: "Invalid or missing expense fields" });
      return;
    }

    const totalAmount = amount;
    if (!isMoney(totalAmount)) {
      res.status(400).json({ message: "Amount must be greater than zero" });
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

    // Validate paidBy array
    const paidByList = paidBy as PaidByInput[];

    const paidByUserIds = new Set<string>();
    for (const item of paidByList) {
      const payerId = item.user.toLowerCase();
      if (!memberSet.has(payerId)) {
        res.status(400).json({ message: "All payers must be group members" });
        return;
      }
      if (paidByUserIds.has(payerId)) {
        res.status(400).json({ message: "Duplicate user in paidBy list" });
        return;
      }
      paidByUserIds.add(payerId);
    }

    if (!amountsMatch(totalAmount, paidByList)) {
      res
        .status(400)
        .json({ message: "Total paid amount must match expense amount" });
      return;
    }

    // Validate splits array
    const splitList = splits as SplitInput[];

    const splitUserIds = new Set<string>();
    for (const item of splitList) {
      const participantId = item.user.toLowerCase();
      if (!memberSet.has(participantId)) {
        res
          .status(400)
          .json({ message: "All split participants must be group members" });
        return;
      }
      if (splitUserIds.has(participantId)) {
        res.status(400).json({ message: "Duplicate user in splits list" });
        return;
      }
      splitUserIds.add(participantId);
    }

    let computedSplits: { user: string; amount: number }[] = [];

    if (splitType === "EQUAL") {
      const userIds = splitList.map((item) => item.user.toLowerCase());
      const equalAmounts = calculateEqualSplits(totalAmount, userIds);
      computedSplits = equalAmounts.map((entry) => ({
        user: entry.userId,
        amount: entry.amount,
      }));
    } else if (splitType === "EXACT") {
      if (!amountsMatch(totalAmount, splitList)) {
        res
          .status(400)
          .json({ message: "Exact split amounts must match total amount" });
        return;
      }
      computedSplits = splitList.map((item) => ({
        user: item.user.toLowerCase(),
        amount: item.amount!,
      }));
    } else if (splitType === "PERCENTAGE") {
      const shares = calculatePercentageSplits(totalAmount, splitList);
      if (!shares) {
        res.status(400).json({ message: "Positive percentages must add up to 100" });
        return;
      }
      computedSplits = shares;
    } else {
      res.status(400).json({ message: "Invalid split type" });
      return;
    }

    const expense = await Expense.create({
      group: groupId,
      title: String(title).trim(),
      totalAmount,
      paidBy: paidByList.map((item) => ({
        user: item.user.toLowerCase(),
        amount: item.amount,
      })),
      splitType,
      splits: computedSplits,
      createdBy: userId,
    });

    await expense.populate("paidBy.user", "name email");
    await expense.populate("splits.user", "name email");

    io.to(`group:${groupId}`).emit("expense:created", { expense });

    res.status(201).json({ expense });
  } catch {
    res.status(500).json({ message: "Server error while creating expense" });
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

    await expense.deleteOne();

    io.to(`group:${expense.group}`).emit("expense:deleted", {
      expenseId: String(expense._id),
      groupId: String(expense.group),
    });

    res.status(200).json({ message: "Expense deleted successfully" });
  } catch {
    res.status(500).json({ message: "Server error while deleting expense" });
  }
};
