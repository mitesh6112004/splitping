import { Response } from "express";
import { AuthRequest } from "../middlewares/auth.middleware.js";
import { Message } from "../models/message.model.js";
import { io } from "../server.js";
import { isId, isText } from "../utils/validation.js";

export async function sendMessage(req: AuthRequest, res: Response) {
  const content = req.body?.content;
  if (!isText(content) || content.trim().length > 2000) {
    res.status(400).json({ message: "Message must contain 1 to 2000 characters" });
    return;
  }
  const group = res.locals.groupId;
  const message = await Message.create({ group, sender: req.userId, content: content.trim() });
  await message.populate("sender", "name");
  io.to(`group:${group}`).emit("message:created", { message });
  res.status(201).json({ message });
}

export async function listMessages(req: AuthRequest, res: Response) {
  const { before, limit = "30" } = req.query;
  if ((before !== undefined && !isId(before)) || typeof limit !== "string" ||
      !/^[1-9]\d?$/.test(limit) || Number(limit) > 50) {
    res.status(400).json({ message: "Use a valid before ID and limit from 1 to 50" });
    return;
  }
  const size = Number(limit);
  const messages = await Message.find({
    group: res.locals.groupId, ...(before ? { _id: { $lt: before } } : {}),
  }).sort({ _id: -1 }).limit(size + 1).populate("sender", "name");
  const more = messages.length > size;
  if (more) messages.pop();
  res.json({ messages, nextBefore: more ? messages.at(-1)?._id : null });
}
