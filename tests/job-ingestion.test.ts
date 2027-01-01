import { beforeEach, describe, expect, it, vi } from "vitest";

const dbMocks = vi.hoisted(() => ({ upsertLive: vi.fn(), expireStaleLive: vi.fn() }));

vi.mock("../src/db/repositories", () => ({
  db: { jobs: { upsertLive: dbMocks.upsertLive, expireStaleLive: dbMocks.expireStaleLive } },
}));

import { normalizeJoobleJob, normalizeRemotiveJob, syncJoobleIndiaJobs } from "../src/server/services/job-ingestion";

beforeEach(() => {
  dbMocks.upsertLive.mockReset().mockResolvedValue(undefined);
  dbMocks.expireStaleLive.mockReset().mockResolvedValue({ count: 0 });
});

describe("Remotive job normalization", () => {
  it("preserves stable attribution and removes HTML from descriptions", () => {
    const job = normalizeRemotiveJob({
      id: 42, title: "Platform Engineer", company_name: "Acme", candidate_required_location: "India", job_type: "Full-time",
      description: "<p>Build <strong>reliable</strong> systems.</p>", tags: ["TypeScript", "PostgreSQL"], url: "https://remotive.com/job/42",
    });
    expect(job).toMatchObject({ externalId: "remotive:42", companyName: "Acme", sourceUrl: "https://remotive.com/job/42" });
    expect(job?.description).toBe("Build reliable systems.");
  });

  it("rejects incomplete provider records instead of fabricating listing data", () => {
    expect(normalizeRemotiveJob({ id: 1, title: "Engineer" })).toBeNull();
  });
});

describe("Jooble job normalization", () => {
  it("keeps India attribution and derives skills only from provider text", () => {
    const job = normalizeJoobleJob({
      id: "abc", title: "Backend Engineer", company: "Acme India", location: "Bengaluru, India",
      snippet: "Build APIs with Node.js, PostgreSQL, Docker, and React.", salary: "₹12,00,000", type: "Full-time", link: "https://jooble.org/jdp/abc",
    });
    expect(job).toMatchObject({ externalId: "jooble:abc", companyName: "Acme India", location: "Bengaluru, India", sourceUrl: "https://jooble.org/jdp/abc" });
    expect(job?.skillsRequired).toEqual(expect.arrayContaining(["React", "Node.js", "PostgreSQL", "Docker"]));
  });

  it("rejects incomplete provider records", () => {
    expect(normalizeJoobleJob({ id: "abc", title: "Engineer" })).toBeNull();
  });

  it("uses the India regional API endpoint and imports returned listings", async () => {
    let requestedUrl = "";
    let requestedBody: Record<string, unknown> = {};
    const fetchStub: typeof fetch = async (input, init) => {
      requestedUrl = String(input);
      requestedBody = JSON.parse(String(init?.body));
      return new Response(JSON.stringify({
        jobs: [{ id: "india-1", title: "Backend Engineer", company: "Acme", link: "https://in.jooble.org/jdp/india-1", snippet: "Node.js" }],
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    };

    const result = await syncJoobleIndiaJobs(fetchStub, "test-regional-key");

    expect(requestedUrl).toBe("https://in.jooble.org/api/test-regional-key");
    expect(requestedBody).toMatchObject({ location: "India", page: "1" });
    expect(dbMocks.upsertLive).toHaveBeenCalledOnce();
    expect(result).toMatchObject({ provider: "Jooble India", imported: 1, expired: 0 });
  });
});
