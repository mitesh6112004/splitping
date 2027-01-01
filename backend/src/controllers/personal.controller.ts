import { simplifyDebts } from "../utils/splitEngine.js";
import { Settlement } from "../models/settlement.model.js";
import { Response } from "express";
import { AuthRequest } from "../middlewares/auth.middleware.js";
import { Group } from "../models/group.model.js";
import { Expense } from "../models/expense.model.js";
import { dateRange, localDay } from "../utils/dates.js";
import { groupBalances } from "./settlement.controller.js";

type Totals = { paid: number; share: number };

function rupees(totals: Totals) {
  return { paid: totals.paid / 100, share: totals.share / 100 };
}

export async function analytics(req: AuthRequest, res: Response) {
  const id = req.userId!;
  const { period = "all", from, to } = req.query;
  const range = dateRange(period, from, to);
  if (!range) {
    res.status(400).json({ message: "Choose today, week, month, year, all or custom with valid from and to dates" });
    return;
  }

  const groups = await Group.find({ members: id });
  const monthly = new Map<string, Totals>();
  const totals = { paid: 0, share: 0 };
  const byGroup = [];
  let outstanding = 0;
  for (const group of groups) {
    const groupId = String(group._id);
    const balances = await groupBalances(groupId);
    const net = balances[id] ?? 0;
    outstanding += Math.round(net * 100);
    const subtotal = { paid: 0, share: 0 };
    const expenses = await Expense.find({
      group: groupId, $or: [{ "paidBy.user": id }, { "splits.user": id }],
    });
    for (const expense of expenses) {
      const day = localDay(expense.date);
      if (range.from && (day < range.from || day > range.to)) continue;
      const month = day.slice(0, 7);
      const bucket = monthly.get(month) ?? { paid: 0, share: 0 };
      const paid = expense.paidBy.find(p => String(p.user) === id)?.amount ?? 0;
      const share = expense.splits.find(p => String(p.user) === id)?.amount ?? 0;
      for (const row of [totals, subtotal, bucket]) {
        row.paid += Math.round(paid * 100);
        row.share += Math.round(share * 100);
      }
      monthly.set(month, bucket);
    }
    byGroup.push({ groupId, name: group.name, ...rupees(subtotal), currentNet: net });
  }
  res.json({
    period, ...range, timeZone: "Asia/Kolkata", ...rupees(totals),
    currentNet: outstanding / 100, groups: byGroup,
    monthly: [...monthly.keys()].sort().map(month => ({ month, ...rupees(monthly.get(month)!) })),
  });
}

export async function dashboard(req: AuthRequest, res: Response) {
  const id = req.userId!;
  const groups = await Group.find({ members: id })
    .populate<{ members: { _id: unknown; name: string }[] }>("members", "name");
  const rows = [];
  let owed = 0;
  let receivable = 0;

  for (const group of groups) {
    const groupId = String(group._id);
    const balances = await groupBalances(groupId);
    const names = new Map(group.members.map(member => [String(member._id), member.name]));
    const people = [];
    // Keep each group's simplified transfers independent, even for the same person.
    for (const payment of simplifyDebts(balances)) {
      if (payment.from !== id && payment.to !== id) continue;
      const paying = payment.from === id;
      const userId = paying ? payment.to : payment.from;
      const amount = Math.round(payment.amount * 100);
      if (paying) owed += amount;
      else receivable += amount;
      people.push({ userId, name: names.get(userId), net: paying ? -payment.amount : payment.amount });
    }
    const settlements = await Settlement.find({
      group: groupId, $or: [{ from: id }, { to: id }],
    }).select("from to amount status createdAt").sort({ createdAt: -1 });
    rows.push({
      groupId, name: group.name, net: balances[id] ?? 0, people,
      settlements: settlements.map(s => ({
        id: s._id, from: s.from, fromName: names.get(String(s.from)),
        to: s.to, toName: names.get(String(s.to)), amount: s.amount,
        status: s.status, createdAt: s.createdAt,
      })),
    });
  }
  res.json({ owed: owed / 100, receivable: receivable / 100, net: (receivable - owed) / 100, groups: rows });
}
