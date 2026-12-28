import { Response } from "express";
import { Expense } from "../models/expense.model.js";
import { Group } from "../models/group.model.js";
import { AuthRequest } from "../middlewares/auth.middleware.js";
import { calculateEqualSplits, roundToTwo } from "../utils/splitEngine.js";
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

    const { groupId, title, amount, paidBy, splitType, splits } = req.body;

    if (!groupId || !title || !amount || !paidBy || !splitType || !splits) {
      res.status(400).json({ message: "All expense fields are required" });
      return;
    }

    const totalAmount = roundToTwo(Number(amount));
    if (isNaN(totalAmount) || totalAmount <= 0) {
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
    if (!Array.isArray(paidByList) || paidByList.length === 0) {
      res.status(400).json({ message: "At least one payer is required" });
      return;
    }

    const paidByUserIds = new Set<string>();
    for (const item of paidByList) {
      const payerId = String(item.user);
      const payerAmount = Number(item.amount);
      if (!memberSet.has(payerId)) {
        res.status(400).json({ message: "All payers must be group members" });
        return;
      }
      if (paidByUserIds.has(payerId)) {
        res.status(400).json({ message: "Duplicate user in paidBy list" });
        return;
      }
      if (isNaN(payerAmount) || payerAmount <= 0) {
        res
          .status(400)
          .json({ message: "Each payer amount must be greater than zero" });
        return;
      }
      paidByUserIds.add(payerId);
    }

    const paidTotal = roundToTwo(
      paidByList.reduce((sum, item) => sum + Number(item.amount), 0),
    );
    if (paidTotal !== totalAmount) {
      res
        .status(400)
        .json({ message: "Total paid amount must match expense amount" });
      return;
    }

    // Validate splits array
    const splitList = splits as SplitInput[];
    if (!Array.isArray(splitList) || splitList.length === 0) {
      res
        .status(400)
        .json({ message: "At least one split participant is required" });
      return;
    }

    const splitUserIds = new Set<string>();
    for (const item of splitList) {
      const participantId = String(item.user);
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
      const userIds = splitList.map((item) => String(item.user));
      const equalAmounts = calculateEqualSplits(totalAmount, userIds);
      computedSplits = equalAmounts.map((entry) => ({
        user: entry.userId,
        amount: entry.amount,
      }));
    } else if (splitType === "EXACT") {
      for (const item of splitList) {
        const share = Number(item.amount);
        if (isNaN(share) || share <= 0) {
          res.status(400).json({
            message: "Each exact split amount must be greater than zero",
          });
          return;
        }
      }
      const splitTotal = roundToTwo(
        splitList.reduce((sum, item) => sum + Number(item.amount || 0), 0),
      );
      if (splitTotal !== totalAmount) {
        res
          .status(400)
          .json({ message: "Exact split amounts must match total amount" });
        return;
      }
      computedSplits = splitList.map((item) => ({
        user: String(item.user),
        amount: roundToTwo(Number(item.amount || 0)),
      }));
    } else if (splitType === "PERCENTAGE") {
      for (const item of splitList) {
        const pct = Number(item.percentage);
        if (isNaN(pct) || pct <= 0) {
          res.status(400).json({
            message: "Each percentage split must be greater than zero",
          });
          return;
        }
      }
      const percentTotal = roundToTwo(
        splitList.reduce((sum, item) => sum + Number(item.percentage || 0), 0),
      );
      if (percentTotal !== 100) {
        res.status(400).json({ message: "Percentages must add up to 100" });
        return;
      }
      computedSplits = splitList.map((item) => ({
        user: String(item.user),
        amount: roundToTwo((totalAmount * Number(item.percentage || 0)) / 100),
      }));
    } else {
      res.status(400).json({ message: "Invalid split type" });
      return;
    }

    const expense = await Expense.create({
      group: groupId,
      title: String(title).trim(),
      totalAmount,
      paidBy: paidByList.map((item) => ({
        user: String(item.user),
        amount: roundToTwo(Number(item.amount)),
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
