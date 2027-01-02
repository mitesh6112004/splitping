import { groupBalances } from "./settlement.controller.js";
import { Settlement } from "../models/settlement.model.js";
import { lockGroup } from "../utils/groupLock.js";
import { io } from "../server.js";
import { isId, isText } from "../utils/validation.js";
import crypto from "crypto";
import { Response } from "express";
import { Group } from "../models/group.model.js";
import { AuthRequest } from "../middlewares/auth.middleware.js";

const generateInviteCode = (): string => {
  return crypto.randomBytes(4).toString("hex").toUpperCase();
};

export const createGroup = async (
  req: AuthRequest,
  res: Response,
): Promise<void> => {
  try {
    const { name } = req.body ?? {};

    if (!isText(name)) {
      res.status(400).json({ message: "Group name is required" });
      return;
    }

    const userId = req.userId;
    if (!userId) {
      res.status(401).json({ message: "Not authorized" });
      return;
    }

    let inviteCode = generateInviteCode();
    let existing = await Group.collection.findOne({ inviteCode });
    while (existing) {
      inviteCode = generateInviteCode();
      existing = await Group.collection.findOne({ inviteCode });
    }

    const group = await Group.create({
      name: String(name).trim(),
      createdBy: userId,
      members: [userId],
      inviteCode,
    });

    await group.populate("members", "name email upiId");

    res.status(201).json({ group });
  } catch {
    res.status(500).json({ message: "Server error while creating group" });
  }
};

export const getMyGroups = async (
  req: AuthRequest,
  res: Response,
): Promise<void> => {
  try {
    const userId = req.userId;
    if (!userId) {
      res.status(401).json({ message: "Not authorized" });
      return;
    }

    const groups = await Group.find({ members: userId })
      .populate("members", "name email upiId")
      .sort({ updatedAt: -1 });

    res.status(200).json({ groups });
  } catch {
    res.status(500).json({ message: "Server error while fetching groups" });
  }
};

export const joinGroup = async (
  req: AuthRequest,
  res: Response,
): Promise<void> => {
  try {
    const { inviteCode } = req.body ?? {};

    if (!isText(inviteCode)) {
      res.status(400).json({ message: "Invite code is required" });
      return;
    }

    const userId = req.userId;
    if (!userId) {
      res.status(401).json({ message: "Not authorized" });
      return;
    }

    const code = inviteCode.trim().toUpperCase();
    const group = await Group.findOneAndUpdate(
      { inviteCode: code, members: { $ne: userId } },
      { $addToSet: { members: userId } },
      { returnDocument: "after" },
    );
    if (!group) {
      if (await Group.exists({ inviteCode: code })) {
        res.status(409).json({ message: "You are already a member of this group" });
      } else {
        res.status(404).json({ message: "Invalid invite code" });
      }
      return;
    }
    await group.populate("members", "name email upiId");

    res.status(200).json({ group });
  } catch {
    res.status(500).json({ message: "Server error while joining group" });
  }
};

export const getGroupById = async (
  req: AuthRequest,
  res: Response,
): Promise<void> => {
  try {
    const { groupId } = req.params;
    if (!isId(groupId)) {
      res.status(400).json({ message: "Invalid groupId" });
      return;
    }
    const userId = req.userId;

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

    res.status(200).json({ group });
  } catch {
    res.status(500).json({ message: "Server error while fetching group" });
  }
};

export async function deleteGroup(req: AuthRequest, res: Response) {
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
  if (String(group.createdBy) !== req.userId || !group.members.some(id => String(id) === req.userId)) {
    res.status(403).json({ message: "Only the group creator can delete this group" });
    return;
  }
  const unlock = await lockGroup(groupId);
  if (!unlock) {
    res.status(409).json({ message: "Group is busy. Please retry." });
    return;
  }
  try {
    const balances = await groupBalances(groupId);
    if (Object.values(balances).some(value => value !== 0) ||
        await Settlement.exists({ group: groupId, status: "PENDING" })) {
      res.status(409).json({ message: "Clear all balances and pending settlements before deleting this group." });
      return;
    }
    const deleted = await Group.findOneAndUpdate(
      { _id: groupId, createdBy: req.userId, settlementLockUntil: unlock.until },
      { $set: { deletedAt: new Date() } },
    );
    if (!deleted) {
      res.status(409).json({ message: "Group changed. Please retry." });
      return;
    }
    const room = "group:" + deleted._id;
    io.to([room, ...deleted.members.map(id => "user:" + id)])
      .emit("group:deleted", { groupId: String(deleted._id) });
    io.in(room).socketsLeave(room);
    res.json({ groupId: String(deleted._id) });
  } finally {
    await unlock();
  }
}
