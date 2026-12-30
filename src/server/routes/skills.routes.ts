import { Router, Request, Response } from "express";
import { db } from "../../db/repositories";
import { authenticateToken, AuthenticatedRequest } from "../auth";
import { parseSalaryRange } from "../lib/data";

export const skillsRouter = Router();

// GET /api/skills
skillsRouter.get("/", authenticateToken, async (req: Request, res: Response) => {
  try {
    const userId = (req as AuthenticatedRequest).userId;
    const [skills, jobs] = await Promise.all([
      db.skills.listByUser(userId),
      db.jobs.list({ limit: 200 }),
    ]);

    // Derive real demand count and average salary per skill from persisted jobs
    const skillStats = new Map<string, { jobCount: number; salaries: number[] }>();
    for (const job of jobs) {
      const reqSkills = Array.isArray(job.skillsRequired) ? job.skillsRequired : [];
      const { min, max } = parseSalaryRange(job.salary);
      const mid = min != null ? (max != null ? (min + max) / 2 : min) : null;

      for (const rawSkill of reqSkills) {
        if (typeof rawSkill !== "string" || !rawSkill.trim()) continue;
        const key = rawSkill.trim().toLowerCase();
        const entry = skillStats.get(key) || { jobCount: 0, salaries: [] };
        entry.jobCount += 1;
        if (mid != null) entry.salaries.push(mid);
        skillStats.set(key, entry);
      }
    }

    const masteredCount = skills.filter((s) => s.proficiency >= 85).length;
    const totalCount = skills.length;
    const marketReadiness = totalCount > 0 ? Math.min(Math.round((masteredCount / totalCount) * 100), 98) : 0;

    const topStrengths = skills
      .filter((s) => s.proficiency >= 80)
      .map((s) => s.name)
      .slice(0, 4);

    const primaryGaps = skills
      .filter((s) => s.proficiency < 70)
      .map((s) => s.name)
      .slice(0, 3);

    res.json({
      success: true,
      skills: skills.map((s) => {
        const stats = skillStats.get(s.name.trim().toLowerCase());
        const market_demand = stats && stats.jobCount > 0
          ? `${stats.jobCount} active role${stats.jobCount === 1 ? "" : "s"}`
          : "Not in current catalog";
        const avgSal = stats && stats.salaries.length > 0
          ? Math.round(stats.salaries.reduce((a, b) => a + b, 0) / stats.salaries.length)
          : null;
        const salary_impact = avgSal != null ? `$${avgSal.toLocaleString("en-US")} avg` : "Not available";

        return {
          id: s.id,
          name: s.name,
          category: s.category,
          proficiency: s.proficiency,
          status: s.status,
          verified: s.status === "verified",
          source: s.status,
          market_demand,
          salary_impact,
        };
      }),
      market_readiness_score: marketReadiness,
      top_strengths: topStrengths.length > 0 ? topStrengths : ["Add skills to see top strengths"],
      primary_gaps: primaryGaps.length > 0 ? primaryGaps : ["All listed skills are currently proficient"],
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: "Failed to retrieve skills." });
  }
});

// PUT /api/skills
skillsRouter.put("/", authenticateToken, async (req: Request, res: Response) => {
  try {
    const userId = (req as AuthenticatedRequest).userId;
    const { skills } = req.body;
    if (Array.isArray(skills)) {
      for (const s of skills) {
        if (s.name && typeof s.name === "string") {
          await db.skills.upsert(userId, {
            name: s.name.trim(),
            category: s.category,
            proficiency: typeof s.proficiency === "number" ? Math.min(Math.max(s.proficiency, 0), 100) : 75,
            verified: Boolean(s.verified),
          });
        }
      }
    }
    res.json({ success: true, message: "Skills updated successfully." });
  } catch (error: any) {
    res.status(500).json({ success: false, message: "Failed to update skills." });
  }
});
