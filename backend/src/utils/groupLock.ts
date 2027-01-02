import type { Response } from "express";
import { Group } from "../models/group.model.js";

// Serialize financial checks and writes even on standalone MongoDB.
// The expiry releases a lock if the server stops mid-request.
export async function lockGroup(groupId: string) {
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
  const unlock = () => Group.updateOne(
    { _id: groupId, settlementLockUntil: until },
    { $unset: { settlementLockUntil: 1 } },
    { timestamps: false },
  );
  unlock.until = until;
  unlock.members = group.members;
  return unlock;
}

export async function writeExpense<T>(groupId: string, res: Response, save: () => PromiseLike<T>) {
  const unlock = await lockGroup(groupId);
  if (!unlock) {
    res.status(409).json({ message: "Group is busy. Please retry." });
    return;
  }
  try {
    return await save();
  } finally {
    await unlock();
  }
}
