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
    let existing = await Group.findOne({ inviteCode });
    while (existing) {
      inviteCode = generateInviteCode();
      existing = await Group.findOne({ inviteCode });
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
