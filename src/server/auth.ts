import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { createHash, randomBytes } from "crypto";
import { config } from "./config";
import { db } from "../db/repositories";

export interface AuthenticatedRequest extends Request {
  userId: string;
  userEmail: string;
  user?: any;
}

export function createToken(userId: string, email: string, sessionVersion = 0): string {
  // Short-lived access tokens limit the impact of a stolen bearer token.
  return jwt.sign(
    {
      sub: userId,
      email,
      sessionVersion,
      iat: Math.floor(Date.now() / 1000),
    },
    config.JWT_SECRET,
    { expiresIn: config.JWT_ACCESS_EXPIRES_IN }
  );
}

export function createRefreshToken(): string {
  return randomBytes(48).toString("base64url");
}

export function hashRefreshToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function authenticateToken(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({
      success: false,
      message: "Authentication required. Please provide a valid Bearer token.",
    });
  }

  const token = authHeader.replace("Bearer ", "").trim();

  try {
    const decoded = jwt.verify(token, config.JWT_SECRET) as { sub: string; email?: string; sessionVersion?: number };
    if (!decoded || !decoded.sub) {
      return res.status(401).json({ success: false, message: "Invalid session token." });
    }

    const user = await db.users.findById(decoded.sub);

    if (!user) {
      return res.status(401).json({ success: false, message: "User account no longer exists." });
    }

    if (decoded.sessionVersion !== user.sessionVersion) {
      return res.status(401).json({ success: false, message: "Session revoked. Please log in again.", code: "SESSION_REVOKED" });
    }

    (req as AuthenticatedRequest).userId = user.id;
    (req as AuthenticatedRequest).userEmail = user.email;
    (req as AuthenticatedRequest).user = user;
    next();
  } catch (error: any) {
    if (error.name === "TokenExpiredError") {
      return res.status(401).json({
        success: false,
        message: "Session expired. Please log in again.",
        code: "TOKEN_EXPIRED",
      });
    }
    return res.status(401).json({
      success: false,
      message: "Invalid or corrupted session token.",
      code: "INVALID_TOKEN",
    });
  }
}

export async function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const token = authHeader.replace("Bearer ", "").trim();
    try {
      const decoded = jwt.verify(token, config.JWT_SECRET) as { sub: string; email?: string; sessionVersion?: number };
      if (decoded && decoded.sub) {
        const user = await db.users.findById(decoded.sub);
        if (user && decoded.sessionVersion === user.sessionVersion) {
          (req as AuthenticatedRequest).userId = user.id;
          (req as AuthenticatedRequest).userEmail = user.email;
          (req as AuthenticatedRequest).user = user;
        }
      }
    } catch {
      // Safe to ignore for optional auth.
    }
  }
  next();
}
