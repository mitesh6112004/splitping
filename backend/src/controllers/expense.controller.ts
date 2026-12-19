import { Response } from "express";
import { Expense } from "../models/expense.model.js";
import { Group } from "../models/group.model.js";
import { AuthRequest } from "../middlewares/auth.middleware.js";
import { calculateEqualSplits, roundToTwo } from "../utils/splitEngine.js";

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
    if (totalAmount <= 0) {
      res.status(400).json({ message: "Amount must be greater than zero" });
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

    const paidByList = paidBy as PaidByInput[];
    const paidTotal = roundToTwo(
      paidByList.reduce((sum, item) => sum + Number(item.amount), 0),
    );

    if (paidTotal !== totalAmount) {
      res
        .status(400)
        .json({ message: "Total paid amount must match expense amount" });
      return;
    }

    const splitList = splits as SplitInput[];
    if (!Array.isArray(splitList) || splitList.length === 0) {
      res
        .status(400)
        .json({ message: "At least one split participant is required" });
      return;
    }

    let computedSplits: { user: string; amount: number }[] = [];

    if (splitType === "EQUAL") {
      const userIds = splitList.map((item) => item.user);  
      const equalAmounts = calculateEqualSplits(totalAmount, userIds);
    } else if (splitType === "EXACT") {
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
        user: item.user,
        amount: roundToTwo(Number(item.amount || 0)),
      }));
    } else if (splitType === "PERCENTAGE") {
      const percentTotal = roundToTwo(
        splitList.reduce((sum, item) => sum + Number(item.percentage || 0), 0),
      );
      if (percentTotal !== 100) {
        res.status(400).json({ message: "Percentages must add up to 100" });
        return;
      }
      computedSplits = splitList.map((item) => ({
        user: item.user,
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
        user: item.user,
        amount: roundToTwo(Number(item.amount)),
      })),
      splitType,
      splits: computedSplits,
      createdBy: userId,
    });

    await expense.populate("paidBy.user", "name email");
    await expense.populate("splits.user", "name email");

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

    await expense.deleteOne();
    res.status(200).json({ message: "Expense deleted successfully" });
  } catch {
    res.status(500).json({ message: "Server error while deleting expense" });
  }
};
