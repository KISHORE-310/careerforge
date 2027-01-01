import jwt from "jsonwebtoken";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { findById, revokeAllSessions } = vi.hoisted(() => ({ findById: vi.fn(), revokeAllSessions: vi.fn() }));

vi.mock("../src/db/repositories", () => ({
  db: { users: { findById, revokeAllSessions } },
}));

import { app } from "../server";
import { config } from "../src/server/config";

describe("authentication API", () => {
  beforeEach(() => { findById.mockReset(); revokeAllSessions.mockReset(); });

  it("rejects an absent bearer token", async () => {
    const response = await request(app).get("/api/auth/me");
    expect(response.status).toBe(401);
    expect(response.body.success).toBe(false);
  });

  it("rejects a predictable legacy demo token", async () => {
    const response = await request(app)
      .get("/api/auth/me")
      .set("Authorization", "Bearer demo_jwt_token_careerforge");
    expect(response.status).toBe(401);
  });

  it("accepts a signed session for an existing account", async () => {
    findById.mockResolvedValue({
      id: "candidate-1",
      email: "candidate@example.com",
      name: "Candidate",
      onboardingCompleted: false,
      sessionVersion: 0,
      profile: null,
    });
    const token = jwt.sign({ sub: "candidate-1", email: "candidate@example.com", sessionVersion: 0 }, config.JWT_SECRET);
    const response = await request(app).get("/api/auth/me").set("Authorization", `Bearer ${token}`);
    expect(response.status).toBe(200);
    expect(response.body.user.email).toBe("candidate@example.com");
  });

  it("rejects an access token after all sessions have been revoked", async () => {
    findById.mockResolvedValue({ id: "candidate-1", email: "candidate@example.com", name: "Candidate", sessionVersion: 0, profile: null });
    revokeAllSessions.mockImplementation(async () => {
      findById.mockResolvedValue({ id: "candidate-1", email: "candidate@example.com", name: "Candidate", sessionVersion: 1, profile: null });
    });
    const token = jwt.sign({ sub: "candidate-1", sessionVersion: 0 }, config.JWT_SECRET);
    const revoked = await request(app).post("/api/auth/logout-all").set("Authorization", `Bearer ${token}`);
    expect(revoked.status).toBe(200);
    const response = await request(app).get("/api/auth/me").set("Authorization", `Bearer ${token}`);
    expect(response.status).toBe(401);
    expect(response.body.code).toBe("SESSION_REVOKED");
    expect(revokeAllSessions).toHaveBeenCalledWith("candidate-1");
  });

  it("enforces token authentication on /metrics", async () => {
    const savedToken = process.env.METRICS_TOKEN;
    process.env.METRICS_TOKEN = "test_metrics_token_secret_123";

    try {
      // Unauthenticated request should be rejected with 401
      const unauth = await request(app).get("/metrics");
      expect(unauth.status).toBe(401);

      // Authenticated request with Bearer header should succeed
      const authed = await request(app)
        .get("/metrics")
        .set("Authorization", "Bearer test_metrics_token_secret_123");
      expect(authed.status).toBe(200);
      expect(authed.body.status).toBe("ok");
      expect(typeof authed.body.uptime_seconds).toBe("number");
    } finally {
      process.env.METRICS_TOKEN = savedToken;
    }
  });
});
