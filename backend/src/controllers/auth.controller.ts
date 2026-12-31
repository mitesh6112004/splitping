import { isEmail, isText } from "../utils/validation.js";
import { Request, Response } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { User } from "../models/user.model.js";
import { config } from "../config/config.js";
import { AuthRequest } from "../middlewares/auth.middleware.js";
import { generateAccessToken, generateRefreshToken, hashToken } from "../utils/token.js";

const refreshCookieOptions = {
  httpOnly: true,
  secure: config.NODE_ENV === "production",
  sameSite: "lax" as const,
  maxAge: 7 * 24 * 60 * 60 * 1000,
};

export const signup = async (req: Request, res: Response): Promise<void> => {
  try {
    const { name, email, password, upiId } = req.body ?? {};

    if (!isText(name) || !isEmail(email) || !isText(password) ||
        (upiId !== undefined && typeof upiId !== "string")) {
      res
        .status(400)
        .json({ message: "Name, email, and password are required" });
      return;
    }

    const existingUser = await User.findOne({ email: email.trim().toLowerCase() });
    if (existingUser) {
      res.status(409).json({ message: "User already exists with this email" });
      return;
    }

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    const user = await User.create({
      name,
      email,
      password: hashedPassword,
      upiId: upiId || "",
    });

    const userId = String(user._id);
    const accessToken = generateAccessToken(userId, user.tokenVersion);
    const refreshToken = generateRefreshToken(userId, user.tokenVersion);

    user.refreshTokenHash = hashToken(refreshToken);
    await user.save();

    res.cookie("refreshToken", refreshToken, refreshCookieOptions);
    res.status(201).json({
      accessToken,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        upiId: user.upiId,
      },
    });
  } catch {
    res.status(500).json({ message: "Server error during signup" });
  }
};

export const login = async (req: Request, res: Response): Promise<void> => {
  try {
    const { email, password } = req.body ?? {};

    if (!isEmail(email) || !isText(password)) {
      res.status(400).json({ message: "Email and password are required" });
      return;
    }

    const user = await User.findOne({ email: email.trim().toLowerCase() }).select(
      "+password +refreshTokenHash",
    );

    if (!user) {
      res.status(401).json({ message: "Invalid email or password" });
      return;
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      res.status(401).json({ message: "Invalid email or password" });
      return;
    }

    user.tokenVersion += 1;

    const userId = String(user._id);
    const accessToken = generateAccessToken(userId, user.tokenVersion);
    const refreshToken = generateRefreshToken(userId, user.tokenVersion);

    user.refreshTokenHash = hashToken(refreshToken);
    await user.save();

    res.cookie("refreshToken", refreshToken, refreshCookieOptions);
    res.status(200).json({
      accessToken,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        upiId: user.upiId,
      },
    });
  } catch {
    res.status(500).json({ message: "Server error during login" });
  }
};

// Refresh access token
export const refresh = async (req: Request, res: Response): Promise<void> => {
  try {
    const token = req.cookies?.refreshToken;

    if (typeof token !== "string" || !token) {
      res.status(401).json({
        message: "Refresh token missing",
      });
      return;
    }

    const decoded = jwt.verify(token, config.JWT_REFRESH_SECRET, {
      algorithms: ["HS256"],
    });

    if (
      typeof decoded === "string" ||
      typeof decoded.userId !== "string" ||
      typeof decoded.tokenVersion !== "number"
    ) {
      res.status(401).json({
        message: "Invalid refresh token",
      });
      return;
    }

    const incomingTokenHash = hashToken(token);

    const newTokenVersion = decoded.tokenVersion + 1;

    const newAccessToken = generateAccessToken(decoded.userId, newTokenVersion);

    const newRefreshToken = generateRefreshToken(
      decoded.userId,
      newTokenVersion,
    );

    // Atomic refresh token rotation
    const updatedUser = await User.findOneAndUpdate(
      {
        _id: decoded.userId,
        refreshTokenHash: incomingTokenHash,
        tokenVersion: decoded.tokenVersion,
      },
      {
        $inc: {
          tokenVersion: 1,
        },
        $set: {
          refreshTokenHash: hashToken(newRefreshToken),
        },
      },
      {
        new: true,
      },
    );

    if (!updatedUser) {
      res.status(401).json({
        message: "Invalid refresh token",
      });
      return;
    }

    res.cookie("refreshToken", newRefreshToken, refreshCookieOptions);

    res.status(200).json({
      accessToken: newAccessToken,
    });
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError) {
      res.status(401).json({
        message: "Refresh token expired or invalid",
      });
      return;
    }

    res.status(500).json({
      message: "Server error during token refresh",
    });
  }
};

// Logout
export const logout = async (
    req: Request,
    res: Response
): Promise<void> => {
    try {
        const token = req.cookies?.refreshToken;

        if (typeof token === "string" && token) {
            const tokenHash = hashToken(token);

            const user = await User.findOne({
                refreshTokenHash: tokenHash
            }).select("+refreshTokenHash");

            if (user) {
                user.refreshTokenHash = "";
                user.tokenVersion += 1;

                await user.save();
            }
        }

        res.clearCookie("refreshToken", {
            httpOnly: true,
            secure: config.NODE_ENV === "production",
            sameSite: "lax",
        });

        res.status(200).json({
            message: "Logged out successfully"
        });

    } catch {
        res.status(500).json({
            message: "Server error during logout"
        });
    }
};

// Get current user
export const getMe = async (
    req: AuthRequest,
    res: Response
): Promise<void> => {
    try {
        const user = await User.findById(req.userId);

        if (!user) {
            res.status(404).json({
                message: "User not found"
            });
            return;
        }

        res.status(200).json({
            user: {
                id: user._id,
                name: user.name,
                email: user.email,
                upiId: user.upiId
            }
        });

    } catch {
        res.status(500).json({
            message: "Server error fetching user"
        });
    }
};
