import { Request, Response, NextFunction } from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import cors from "cors";
import { ZodSchema, ZodError } from "zod";
import { config } from "./config";

// =====================================
// Rate Limiters
// =====================================

// Auth rate limiter: max 20 requests per 15 minutes per IP
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  validate: false,
  message: {
    success: false,
    message: "Too many authentication attempts. Please try again in 15 minutes.",
  },
});

// Resume upload rate limiter: max 15 uploads per 15 minutes
export const uploadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  validate: false,
  message: {
    success: false,
    message: "Resume upload rate limit reached. Please wait before uploading another file.",
  },
});

// AI endpoints limiter: max 40 calls per 10 minutes
export const aiLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  validate: false,
  message: {
    success: false,
    message: "AI generation quota reached for this session. Please try again in a few minutes.",
  },
});

// General API limiter: max 300 requests per 10 minutes
export const generalApiLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 400,
  standardHeaders: true,
  legacyHeaders: false,
  validate: false,
  message: {
    success: false,
    message: "Too many requests. Please slow down.",
  },
});

// =====================================
// Security Headers & CORS
// =====================================

// Production runs a strict Content Security Policy: the Vite build emits only
// external hashed scripts/styles, so 'self' covers all first-party assets.
// Google Fonts is allow-listed by name. 'unsafe-inline' on style-src covers
// React's inline style attributes. frame-ancestors is intentionally omitted
// and frameguard stays disabled so AI Studio / Cloud Run preview iframes keep
// working. Development keeps CSP off: Vite dev mode requires eval-based HMR
// and inline preamble that a strict policy would break.
const productionCsp = {
  useDefaults: false,
  directives: {
    defaultSrc: ["'self'"],
    scriptSrc: ["'self'"],
    styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
    fontSrc: ["'self'", "https://fonts.gstatic.com"],
    imgSrc: ["'self'", "data:", "blob:"],
    connectSrc: ["'self'"],
    objectSrc: ["'none'"],
    baseUri: ["'self'"],
    formAction: ["'self'"],
    upgradeInsecureRequests: [] as string[],
  },
};

export const securityHeaders = helmet({
  contentSecurityPolicy: config.NODE_ENV === "production" ? productionCsp : false,
  crossOriginEmbedderPolicy: false,
  crossOriginResourcePolicy: { policy: "cross-origin" },
  frameguard: false, // Allow rendering inside AI Studio preview iframe
});

// Pure, exported so it can be unit-tested directly for both environments
// without needing to boot a second production-mode server process.
// EXTRA_CORS_ORIGINS provides a deployment-specific allow-list (comma-separated
// exact origins) for preview tools without loosening the hostname checks.
export function isAllowedOrigin(origin: string | undefined | null, nodeEnv: string, frontendUrl: string | null): boolean {
  // Allow requests with no origin (e.g. mobile apps, curl, same-origin)
  if (!origin) return true;

  if (frontendUrl && origin === frontendUrl) return true;

  // Deployment-specific allow-list (exact match only, comma-separated env var).
  const extraOrigins = (process.env.EXTRA_CORS_ORIGINS || "")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);
  if (extraOrigins.includes(origin)) return true;

  let hostname = "";
  try {
    hostname = new URL(origin).hostname;
  } catch {
    return false; // Malformed origin can never be trusted.
  }

  const isLocalhost =
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "[::1]" ||
    hostname.endsWith(".localhost");

  if (isLocalhost) return true;

  // Preview-tool origins are only honored outside production (or for explicit
  // allow-list entries above). In production the whitelist must be exhaustive.
  const isPreviewTool =
    hostname.endsWith(".run.app") ||
    hostname.endsWith(".google.com") ||
    hostname.includes("ais-dev") ||
    hostname.includes("ais-pre");
  if (isPreviewTool && nodeEnv !== "production") return true;

  // Anything else: permissive outside production (preserves today's local
  // dev / preview-tool experience), rejected in production where the
  // whitelist above must be exhaustive. credentials: true below makes an
  // unconditional true here a real CORS misconfiguration in production.
  return nodeEnv !== "production";
}

export const corsMiddleware = cors({
  origin: (origin, callback) => {
    callback(null, isAllowedOrigin(origin, config.NODE_ENV, config.FRONTEND_URL));
  },
  credentials: true,
  methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS", "PATCH"],
  allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With", "Accept"],
});

// =====================================
// Request Validation Middleware
// =====================================

export function validateBody<T>(schema: ZodSchema<T>) {
  return (req: Request, res: Response, next: NextFunction) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      const firstIssue = result.error.issues[0];
      const fieldPath = firstIssue.path.length > 0 ? `${firstIssue.path.join(".")}: ` : "";
      const errorMessage = `${fieldPath}${firstIssue.message}`;
      return res.status(400).json({
        success: false,
        message: errorMessage,
        errors: result.error.flatten().fieldErrors,
      });
    }
    req.body = result.data;
    next();
  };
}

// =====================================
// File Upload Security Validator
// =====================================

export function validatePdfFile(file: Express.Multer.File | undefined): { isValid: boolean; error?: string } {
  if (!file) {
    return { isValid: false, error: "No file was uploaded." };
  }

  // 1. Check max size (5 MB limit)
  const MAX_FILE_SIZE = 5 * 1024 * 1024;
  if (file.size > MAX_FILE_SIZE) {
    return { isValid: false, error: "File size exceeds the 5MB limit." };
  }

  // 2. Check MIME type
  if (file.mimetype !== "application/pdf" && !file.originalname.toLowerCase().endsWith(".pdf")) {
    return { isValid: false, error: "Only PDF resume documents are supported (.pdf)." };
  }

  // 3. Check PDF Magic Bytes (%PDF-)
  if (file.buffer && file.buffer.length >= 4) {
    const magic = file.buffer.toString("utf8", 0, 4);
    if (!magic.startsWith("%PDF")) {
      return { isValid: false, error: "The uploaded file is not a valid PDF document." };
    }
  }

  return { isValid: true };
}

// =====================================
// AI Prompt Sanitization & Guard
// =====================================

export function sanitizeAiInput(text: string, maxLength = 6000): string {
  if (!text) return "";
  // Strip control characters while keeping standard whitespace and newlines
  const sanitized = text
    .replace(/[\u0000-\u0008\u000B-\u000C\u000E-\u001F\u007F-\u009F]/g, "")
    .trim();

  // Truncate to maximum safe character length
  return sanitized.slice(0, maxLength);
}

// =====================================
// Safe Global Error Handler
// =====================================

export function globalErrorHandler(err: any, req: Request, res: Response, _next: NextFunction) {
  const requestId = (req as Request & { requestId?: string }).requestId;
  console.error(JSON.stringify({ level: "error", event: "unhandled_error", requestId, method: req.method, path: req.path, errorName: err?.name || "Error", statusCode: err?.statusCode || err?.status || 500 }));

  // Avoid leaking internal details, database credentials, or secret keys in response
  const statusCode = err.statusCode || err.status || 500;
  const safeMessage =
    statusCode >= 500
      ? "An unexpected error occurred. Please try again later."
      : err.message || "Request failed.";

  res.status(statusCode).json({
    success: false,
    message: safeMessage,
    request_id: requestId,
  });
}
