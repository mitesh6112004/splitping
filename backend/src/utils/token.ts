import jwt, { SignOptions } from "jsonwebtoken";
import { config } from "../config/config.js";

export const generateAccessToken = (
  userId: string,
  tokenVersion: number,
): string => {
  return jwt.sign({ userId, tokenVersion }, config.JWT_ACCESS_SECRET, {
    expiresIn: config.JWT_ACCESS_EXPIRES_IN as SignOptions["expiresIn"],
  });
};

export const generateRefreshToken = (
  userId: string,
  tokenVersion: number,
): string => {
  return jwt.sign({ userId, tokenVersion }, config.JWT_REFRESH_SECRET, {
    expiresIn: config.JWT_REFRESH_EXPIRES_IN as SignOptions["expiresIn"],
  });
};
