import { NextFunction, Response } from "express";
import { AuthRequest } from "./auth.middleware.js";
import { Group } from "../models/group.model.js";
import { isId } from "../utils/validation.js";

export async function requireMember(req: AuthRequest, res: Response, next: NextFunction) {
  const { groupId } = req.params;
  if (!isId(groupId)) {
    res.status(400).json({ message: "Invalid groupId" });
    return;
  }
  const group = await Group.findById(groupId).select("members");
  if (!group) {
    res.status(404).json({ message: "Group not found" });
    return;
  }
  if (!group.members.some(member => String(member) === req.userId)) {
    res.status(403).json({ message: "Group membership required" });
    return;
  }
  res.locals.groupId = String(group._id);
  next();
}
