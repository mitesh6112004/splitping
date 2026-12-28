import { Response } from "express";
import { Settlement } from "../models/settlement.model.js";
import { Expense } from "../models/expense.model.js";
import { Group } from "../models/group.model.js";
import { AuthRequest } from "../middlewares/auth.middleware.js";
import {
  calculateNetBalances,
  simplifyDebts,
  roundToTwo,
} from "../utils/splitEngine.js";
import { io } from "../server.js";

export const createSettlement = async (
  req: AuthRequest,
  res: Response,
): Promise<void> => {
  try {
    const userId = req.userId;
    if (!userId) {
      res.status(401).json({ message: "Not authorized" });
      return;
    }

    const { groupId, toUser, amount } = req.body;

    if (!groupId || !toUser || !amount) {
      res
        .status(400)
        .json({ message: "Group, recipient, and amount are required" });
      return;
    }

    const settleAmount = roundToTwo(Number(amount));
    if (isNaN(settleAmount) || settleAmount <= 0) {
      res.status(400).json({ message: "Amount must be greater than zero" });
      return;
    }

    if (String(toUser) === userId) {
      res.status(400).json({ message: "Cannot settle payment with yourself" });
      return;
    }

    const group = await Group.findById(groupId);
    if (!group) {
      res.status(404).json({ message: "Group not found" });
      return;
    }

    const isFromMember = group.members.some(
      (memberId) => String(memberId) === userId,
    );
    const isToMember = group.members.some(
      (memberId) => String(memberId) === String(toUser),
    );

    if (!isFromMember || !isToMember) {
      res.status(403).json({ message: "Both users must be group members" });
      return;
    }

    // Prevent duplicate pending settlement between same users in the same group
    const existingPending = await Settlement.findOne({
      group: groupId,
      from: userId,
      to: toUser,
      status: "PENDING",
    });

    if (existingPending) {
      res.status(409).json({
        message:
          "A pending settlement request already exists for this recipient",
      });
      return;
    }

    const settlement = await Settlement.create({
      group: groupId,
      from: userId,
      to: toUser,
      amount: settleAmount,
      status: "PENDING",
    });

    await settlement.populate("from", "name email upiId");
    await settlement.populate("to", "name email upiId");

    io.to(`group:${groupId}`).emit("settlement:created", { settlement });

    res.status(201).json({ settlement });
  } catch {
    res.status(500).json({ message: "Server error while creating settlement" });
  }
};

export const confirmSettlement = async (
  req: AuthRequest,
  res: Response,
): Promise<void> => {
  try {
    const userId = req.userId;
    const { settlementId } = req.params;
    const { status } = req.body;

    if (status !== "CONFIRMED" && status !== "REJECTED") {
      res.status(400).json({ message: "Status must be CONFIRMED or REJECTED" });
      return;
    }

    const settlement = await Settlement.findById(settlementId);
    if (!settlement) {
      res.status(404).json({ message: "Settlement not found" });
      return;
    }

    if (String(settlement.to) !== userId) {
      res
        .status(403)
        .json({ message: "Only the recipient can confirm or reject payment" });
      return;
    }

    if (settlement.status !== "PENDING") {
      res
        .status(400)
        .json({ message: "Settlement has already been processed" });
      return;
    }

    settlement.status = status;
    await settlement.save();

    await settlement.populate("from", "name email upiId");
    await settlement.populate("to", "name email upiId");

    io.to(`group:${settlement.group}`).emit("settlement:updated", {
      settlement,
    });

    res.status(200).json({ settlement });
  } catch {
    res.status(500).json({ message: "Server error while updating settlement" });
  }
};

export const getGroupSettlements = async (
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

    const settlements = await Settlement.find({ group: groupId })
      .populate("from", "name email upiId")
      .populate("to", "name email upiId")
      .sort({ createdAt: -1 });

    res.status(200).json({ settlements });
  } catch {
    res
      .status(500)
      .json({ message: "Server error while fetching settlements" });
  }
};

export const getGroupBalances = async (
  req: AuthRequest,
  res: Response,
): Promise<void> => {
  try {
    const userId = req.userId;
    const { groupId } = req.params;

    const group = await Group.findById(groupId).populate(
      "members",
      "name email upiId",
    );
    if (!group) {
      res.status(404).json({ message: "Group not found" });
      return;
    }

    const isMember = group.members.some(
      (member) => String((member as { _id: unknown })._id) === userId,
    );
    if (!isMember) {
      res.status(403).json({ message: "Access denied, not a group member" });
      return;
    }

    const expenses = await Expense.find({ group: groupId });
    const confirmedSettlements = await Settlement.find({
      group: groupId,
      status: "CONFIRMED",
    });

    const netBalances = calculateNetBalances(
      expenses.map((expense) => ({
        paidBy: expense.paidBy.map((p) => ({
          userId: String(p.user),
          amount: p.amount,
        })),
        splits: expense.splits.map((s) => ({
          userId: String(s.user),
          amount: s.amount,
        })),
      })),
      confirmedSettlements.map((s) => ({
        from: String(s.from),
        to: String(s.to),
        amount: s.amount,
        status: s.status,
      })),
    );

    const simplifiedTransactions = simplifyDebts(netBalances);

    res.status(200).json({
      netBalances,
      simplifiedTransactions,
    });
  } catch {
    res
      .status(500)
      .json({ message: "Server error while calculating balances" });
  }
};
