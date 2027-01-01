import { isId } from "../utils/validation.js";
import { Response } from "express";
import { Settlement } from "../models/settlement.model.js";
import { Expense } from "../models/expense.model.js";
import { Group } from "../models/group.model.js";
import { AuthRequest } from "../middlewares/auth.middleware.js";
import {
  calculateNetBalances,
  simplifyDebts,
  isMoney,
} from "../utils/splitEngine.js";
import { io } from "../server.js";

export async function groupBalances(groupId: string) {
  const expenses = await Expense.find({ group: groupId });
  const confirmedSettlements = await Settlement.find({
    group: groupId,
    status: "CONFIRMED",
  });

  return calculateNetBalances(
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
}

// Serialize settlement checks and writes even on standalone MongoDB.
// The expiry releases a lock if the server stops mid-request.
async function lockGroup(groupId: string) {
  const until = new Date(Date.now() + 60000);
  const group = await Group.findOneAndUpdate(
    { _id: groupId, $or: [
      { settlementLockUntil: null },
      { settlementLockUntil: { $lte: new Date() } },
    ] },
    { $set: { settlementLockUntil: until } },
    { timestamps: false },
  );
  if (!group) return null;
  return () => Group.updateOne(
    { _id: groupId, settlementLockUntil: until },
    { $unset: { settlementLockUntil: 1 } },
    { timestamps: false },
  );
}

async function canPay(group: string, from: string, to: string, amount: number, reservePending: boolean) {
  if (!isMoney(amount)) return false;
  const balances = await groupBalances(group);
  let debt = Math.round(-(balances[from] ?? 0) * 100);
  let credit = Math.round((balances[to] ?? 0) * 100);
  if (reservePending) {
    const pending = await Settlement.find({ group, status: "PENDING" });
    for (const payment of pending) {
      if (String(payment.from) === from) debt -= Math.round(payment.amount * 100);
      if (String(payment.to) === to) credit -= Math.round(payment.amount * 100);
    }
  }
  return Math.round(amount * 100) <= Math.min(debt, credit);
}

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

    const { groupId, toUser, amount } = req.body ?? {};

    if (!isId(groupId) || !isId(toUser) || !isMoney(amount)) {
      res
        .status(400)
        .json({ message: "Provide valid IDs and a positive amount in whole paise" });
      return;
    }

    if (toUser.toLowerCase() === userId) {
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
      (memberId) => String(memberId) === toUser.toLowerCase(),
    );

    if (!isFromMember || !isToMember) {
      res.status(403).json({ message: "Both users must be group members" });
      return;
    }

    const unlock = await lockGroup(groupId);
    if (!unlock) {
      res.status(409).json({ message: "Settlement in progress, please retry" });
      return;
    }
    let settlement;
    try {
      const pair = { group: groupId, from: userId, to: toUser };
      if (await Settlement.exists({ ...pair, status: "PENDING" })) {
        res.status(409).json({ message: "Settlement already pending" });
        return;
      }
      if (!(await canPay(groupId, userId, toUser.toLowerCase(), amount, true))) {
        res.status(400).json({ message: "Amount exceeds outstanding balance" });
        return;
      }
      settlement = await Settlement.create({ ...pair, amount });
    } finally {
      await unlock();
    }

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
    if (!isId(settlementId)) {
      res.status(400).json({ message: "Invalid settlementId" });
      return;
    }
    const { status } = req.body ?? {};

    if (status !== "CONFIRMED" && status !== "REJECTED") {
      res.status(400).json({ message: "Status must be CONFIRMED or REJECTED" });
      return;
    }

    let settlement = await Settlement.findById(settlementId);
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

    const groupId = String(settlement.group);
    const unlock = await lockGroup(groupId);
    if (!unlock) {
      res.status(409).json({ message: "Settlement in progress, please retry" });
      return;
    }
    try {
      const pending = { _id: settlementId, to: userId, status: "PENDING" } as const;
      settlement = await Settlement.findOne(pending);
      if (!settlement) {
        res.status(409).json({ message: "Settlement already processed" });
        return;
      }
      if (status === "CONFIRMED" && !(await canPay(
        groupId, String(settlement.from), String(settlement.to), settlement.amount, false,
      ))) {
        res.status(400).json({ message: "Amount exceeds outstanding balance" });
        return;
      }
      settlement = await Settlement.findOneAndUpdate(pending, { status }, { returnDocument: "after" });
      if (!settlement) {
        res.status(409).json({ message: "Settlement already processed" });
        return;
      }
    } finally {
      await unlock();
    }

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
    if (!isId(groupId)) {
      res.status(400).json({ message: "Invalid groupId" });
      return;
    }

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

    const netBalances = await groupBalances(String(groupId));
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
