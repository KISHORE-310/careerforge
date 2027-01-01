import dotenv from "dotenv";
import { randomBytes } from "crypto";

dotenv.config();

// Environment & Secrets Configuration
export interface ServerConfig {
  PORT: number;
  NODE_ENV: string;
  DATABASE_URL: string;
  JWT_SECRET: string;
  JWT_ACCESS_EXPIRES_IN: number;
  JWT_REFRESH_EXPIRES_IN: number;
  GEMINI_API_KEY: string | null;
  GEMINI_MODEL: string;
  FRONTEND_URL: string | null;
  DEMO_MODE: boolean;
  JOOBLE_API_KEY: string | null;
}

function validateAndLoadConfig(): ServerConfig {
  const nodeEnv = process.env.NODE_ENV || "development";
  const isProduction = nodeEnv === "production";

  // Validate JWT Secret
  let jwtSecret = process.env.JWT_SECRET || process.env.SECRET_KEY;
  if (!jwtSecret) {
    if (isProduction) {
      throw new Error("FATAL: JWT_SECRET environment variable must be set in production.");
    } else {
      jwtSecret = randomBytes(48).toString("base64url");
      console.warn("JWT_SECRET is not configured. Using an ephemeral local-only key; sessions will end when this process restarts.");
    }
  }
  if (isProduction && Buffer.byteLength(jwtSecret, "utf8") < 32) {
    throw new Error("FATAL: JWT_SECRET must contain at least 32 bytes in production.");
  }

  const parseTtl = (name: string, fallback: number, min: number, max: number) => {
    const raw = process.env[name];
    if (!raw) return fallback;
    const value = Number(raw);
    if (!Number.isSafeInteger(value) || value < min || value > max) {
      throw new Error(`FATAL: ${name} must be an integer between ${min} and ${max} seconds.`);
    }
    return value;
  };

  // Validate Database URL.
  // prisma/schema.prisma declares `provider = "postgresql"`, so DATABASE_URL is
  // authoritative and MUST be a PostgreSQL connection string. Any previous
  // SQLite (`file:`) coercion has been removed: it contradicted the schema and
  // silently discarded the configured database.
  let dbUrl = process.env.DATABASE_URL;
  const isPostgresUrl = (url: string) =>
    url.startsWith("postgresql://") || url.startsWith("postgres://");

  if (!dbUrl) {
    if (isProduction) {
      throw new Error("FATAL: DATABASE_URL environment variable must be set in production.");
    }
    // Development default matches docker-compose.yml and .env.example
    dbUrl = "postgresql://careerforge:careerforge@localhost:5432/careerforge";
    console.warn(
      "⚠️ Warning: DATABASE_URL not provided. Falling back to the local docker-compose PostgreSQL instance."
    );
  } else if (!isPostgresUrl(dbUrl)) {
    throw new Error(
      `FATAL: DATABASE_URL must be a PostgreSQL connection string (postgresql://...). ` +
        `Received a URL starting with "${dbUrl.split(":")[0]}:". ` +
        `The Prisma schema uses the "postgresql" provider; SQLite URLs are no longer supported.`
    );
  }

  // Demo Mode check - only true if explicitly set to "true"
  const demoMode = process.env.DEMO_MODE === "true";

  const config: ServerConfig = {
    PORT: Number(process.env.PORT) || 3000,
    NODE_ENV: nodeEnv,
    DATABASE_URL: dbUrl,
    JWT_SECRET: jwtSecret,
    JWT_ACCESS_EXPIRES_IN: parseTtl("JWT_ACCESS_EXPIRES_IN", 900, 300, 3600),
    JWT_REFRESH_EXPIRES_IN: parseTtl("JWT_REFRESH_EXPIRES_IN", 2_592_000, 86_400, 7_776_000),
    GEMINI_API_KEY: process.env.GEMINI_API_KEY || null,
    GEMINI_MODEL: process.env.GEMINI_MODEL || "gemini-2.5-flash",
    FRONTEND_URL: process.env.FRONTEND_URL || null,
    DEMO_MODE: demoMode,
    JOOBLE_API_KEY: process.env.JOOBLE_API_KEY || null,
  };

  return config;
}

export const config = validateAndLoadConfig();

export function isDemoModeAllowed(): boolean {
  // Shared demo account and bypass tokens MUST NEVER be permitted in production
  if (config.NODE_ENV === "production") {
    return false;
  }
  return config.DEMO_MODE === true;
}
