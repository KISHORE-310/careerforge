import jwt from "jsonwebtoken";
import request from "supertest";
import pdfParse from "pdf-parse";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const { findById } = vi.hoisted(() => ({ findById: vi.fn() }));

vi.mock("../src/db/repositories", () => ({
  db: { users: { findById } },
}));

vi.mock("../src/server/services/ai.service", () => ({
  aiService: { parseResume: vi.fn() },
}));

import { app } from "../server";
import { config } from "../src/server/config";

function createTextPdf(lines: string[]) {
  const escaped = lines.map((line) => line.replaceAll("\\", "\\\\").replaceAll("(", "\\(").replaceAll(")", "\\)") );
  const textOps = escaped.map((line, index) => `(${line}) Tj${index < escaped.length - 1 ? " 0 -18 Td" : ""}`).join("\n");
  const stream = `BT\n/F1 12 Tf\n50 750 Td\n${textOps}\nET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${Buffer.byteLength(stream, "latin1")} >>\nstream\n${stream}\nendstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (const [index, object] of objects.entries()) {
    offsets.push(Buffer.byteLength(pdf, "latin1"));
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  }
  const xrefOffset = Buffer.byteLength(pdf, "latin1");
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  pdf += offsets.slice(1).map((offset) => `${offset.toString().padStart(10, "0")} 00000 n \n`).join("");
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(pdf, "latin1");
}

describe("resume PDF upload", () => {
  const originalApiKey = process.env.GEMINI_API_KEY;
  const token = jwt.sign({ sub: "resume-candidate", sessionVersion: 0 }, config.JWT_SECRET);

  beforeEach(() => {
    findById.mockReset().mockResolvedValue({ id: "resume-candidate", sessionVersion: 0 });
    process.env.GEMINI_API_KEY = "";
  });

  it("extracts identity and skills from an actual text PDF using the local parser", async () => {
    const pdf = createTextPdf([
      "Ada Lovelace",
      "ada@example.test",
      "TypeScript and React engineer",
      "Built reliable web applications and mentored software teams across product organizations.",
    ]);
    const parsedPdf = await pdfParse(pdf);
    expect(parsedPdf.text).toContain("Ada Lovelace");

    const response = await request(app)
      .post("/api/upload-resume")
      .set("Authorization", `Bearer ${token}`)
      .attach("file", pdf, { filename: "synthetic-resume.pdf", contentType: "application/pdf" });

    expect(response.status, JSON.stringify(response.body)).toBe(200);
    expect(response.body.parser_mode).toBe("local");
    expect(response.body.profile.personal_info).toMatchObject({ full_name: "Ada Lovelace", email: "ada@example.test" });
    expect(response.body.profile.technical_skills).toEqual(expect.arrayContaining(["TypeScript", "React"]));
  });

  it("rejects a malformed PDF with a safe client error", async () => {
    const response = await request(app)
      .post("/api/upload-resume")
      .set("Authorization", `Bearer ${token}`)
      .attach("file", Buffer.from("%PDF-1.4\nthis is not a PDF document"), {
        filename: "broken.pdf",
        contentType: "application/pdf",
      });

    expect(response.status).toBe(400);
    expect(response.body.message).toMatch(/unable to parse|no readable text/i);
  });

  it("rejects files that do not have PDF magic bytes", async () => {
    const response = await request(app)
      .post("/api/upload-resume")
      .set("Authorization", `Bearer ${token}`)
      .attach("file", Buffer.from("not a pdf"), { filename: "resume.pdf", contentType: "application/pdf" });

    expect(response.status).toBe(400);
  });

  afterAll(() => {
    if (originalApiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = originalApiKey;
  });
});
