import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { config } from "../config/config.js";
import { User } from "../models/user.model.js";

export interface AuthRequest extends Request {
  userId?: string;
}

interface JwtPayload {
  userId: string;
  tokenVersion: number;
}

export const protect = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    res.status(401).json({ message: "Not authorized, token missing" });
    return;
  }

  const token = authHeader.split(" ")[1];

  if (!token) {
    res.status(401).json({ message: "Not authorized, invalid token format" });
    return;
  }

  try {
    const decoded = jwt.verify(token, config.JWT_ACCESS_SECRET) as JwtPayload;
    const user = await User.findById(decoded.userId).select("tokenVersion");

    if (!user || user.tokenVersion !== decoded.tokenVersion) {
      res.status(401).json({ message: "Not authorized, session expired" });
      return;
    }

    req.userId = decoded.userId;
    next();
  } catch {
    res
      .status(401)
      .json({ message: "Not authorized, token expired or invalid" });
  }
};
