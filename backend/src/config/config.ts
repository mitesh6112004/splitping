import "dotenv/config";

const getRequiredSecret = (name: string): string => {
  const secret = process.env[name];

  if (!secret || !secret.trim()) {
    throw new Error(`${name} is required`);
  }

  if (secret.length < 32) {
    throw new Error(`${name} must be at least 32 characters long`);
  }

  return secret;
};

const accessSecret = getRequiredSecret("JWT_ACCESS_SECRET");
const refreshSecret = getRequiredSecret("JWT_REFRESH_SECRET");

if (accessSecret === refreshSecret) {
  throw new Error("Access and refresh token secrets must be different");
}

export const config = {
  PORT: Number(process.env.PORT) || 5000,

  MONGO_URI: process.env.MONGO_URI || "",

  NODE_ENV: process.env.NODE_ENV || "development",

  CLIENT_URL: process.env.CLIENT_URL || "http://localhost:5173",

  JWT_ACCESS_SECRET: accessSecret,

  JWT_REFRESH_SECRET: refreshSecret,

  JWT_ACCESS_EXPIRES_IN: process.env.JWT_ACCESS_EXPIRES_IN || "15m",

  JWT_REFRESH_EXPIRES_IN: process.env.JWT_REFRESH_EXPIRES_IN || "7d",
};
