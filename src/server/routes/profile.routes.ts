import { Router, Request, Response } from "express";
import { db } from "../../db/repositories";
import { authenticateToken, AuthenticatedRequest } from "../auth";
import { validateBody } from "../security";
import { ProfileUpdateSchema, OnboardingSchema } from "../schemas";
import { formatResumeResponse } from "../lib/resume";
import { normalizeSalaryRange } from "../lib/data";

export const profileRouter = Router();

// GET /api/profile
profileRouter.get("/", authenticateToken, async (req: Request, res: Response) => {
  try {
    const userId = (req as AuthenticatedRequest).userId;
    const user = await db.users.findById(userId);
    if (!user) {
      return res.status(404).json({ success: false, message: "User profile not found." });
    }

    const resumeRecord = await db.resumes.getPrimary(userId);
    const resume = formatResumeResponse(resumeRecord, user);
    const skills = await db.skills.listByUser(userId);

    const userProfile = {
      id: user.id,
      full_name: user.name,
      email: user.email,
      target_role: user.profile?.targetRole || "Software Engineer",
      target_salary: normalizeSalaryRange(user.profile?.targetSalary),
      experience_level: user.profile?.experienceLevel || "Mid-Level",
      bio: user.profile?.bio || "",
      location: user.profile?.location || "",
      phone: user.profile?.phone || "",
      github: user.profile?.github || "",
      linkedin: user.profile?.linkedin || "",
      portfolio: user.profile?.portfolio || "",
      onboarding_completed: user.onboardingCompleted,
    };

    res.json({
      success: true,
      user: userProfile,
      resume,
      skills,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: "Failed to retrieve user profile." });
  }
});

// PUT /api/profile
profileRouter.put(
  "/",
  authenticateToken,
  validateBody(ProfileUpdateSchema),
  async (req: Request, res: Response) => {
    try {
      const userId = (req as AuthenticatedRequest).userId;
      const updatedProfile = await db.users.updateProfile(userId, req.body);
      const user = await db.users.findById(userId);

      res.json({
        success: true,
        message: "Profile updated successfully.",
        user: {
          id: user?.id,
          full_name: user?.name,
          email: user?.email,
          target_role: updatedProfile.targetRole,
          target_salary: normalizeSalaryRange(updatedProfile.targetSalary),
          experience_level: updatedProfile.experienceLevel,
          bio: updatedProfile.bio,
          location: updatedProfile.location,
          phone: updatedProfile.phone,
          github: updatedProfile.github,
          linkedin: updatedProfile.linkedin,
        },
      });
    } catch (error: any) {
      res.status(500).json({ success: false, message: "Failed to update profile." });
    }
  }
);

// POST /api/onboarding and /api/profile/onboarding
profileRouter.post(
  ["/", "/onboarding"],
  authenticateToken,
  validateBody(OnboardingSchema),
  async (req: Request, res: Response) => {
    try {
      const userId = (req as AuthenticatedRequest).userId;
      const { target_role, experience_level, skills, target_salary, career_goal, location } = req.body;

      await db.users.updateProfile(userId, {
        targetRole: target_role,
        experienceLevel: experience_level,
        targetSalary: normalizeSalaryRange(target_salary),
        careerGoal: career_goal || "",
        location: location || "India",
      });

      if (Array.isArray(skills)) {
        for (const skillName of skills) {
          if (typeof skillName === "string" && skillName.trim()) {
            await db.skills.upsert(userId, {
              name: skillName.trim(),
              proficiency: 75,
              source: "Onboarding",
            });
          }
        }
      }

      await db.users.completeOnboarding(userId);

      const user = await db.users.findById(userId);
      res.json({ success: true, message: "Onboarding completed successfully!", user });
    } catch (error: any) {
      res.status(500).json({ success: false, message: "Failed to complete onboarding." });
    }
  }
);

// GET /api/profile/settings
profileRouter.get("/settings", authenticateToken, async (req: Request, res: Response) => {
  try {
    const userId = (req as AuthenticatedRequest).userId;
    const settings = await db.users.getSettings(userId);
    res.json({ success: true, settings });
  } catch (error: any) {
    res.status(500).json({ success: false, message: "Failed to retrieve user settings." });
  }
});

// PUT /api/profile/settings
profileRouter.put("/settings", authenticateToken, async (req: Request, res: Response) => {
  try {
    const userId = (req as AuthenticatedRequest).userId;
    const { jobMatchAlerts, interviewReminders, weeklyDigest, aiTone } = req.body;
    const settings = await db.users.updateSettings(userId, {
      jobMatchAlerts,
      interviewReminders,
      weeklyDigest,
      aiTone,
    });
    await db.analytics.recordEvent(userId, "settings_updated", "Settings", {
      jobMatchAlerts,
      interviewReminders,
      weeklyDigest,
    });
    res.json({ success: true, message: "Settings saved successfully.", settings });
  } catch (error: any) {
    res.status(500).json({ success: false, message: "Failed to save settings." });
  }
});

// GET /api/profile/export (Comprehensive data portability & privacy archive)
profileRouter.get("/export", authenticateToken, async (req: Request, res: Response) => {
  try {
    const userId = (req as AuthenticatedRequest).userId;
    const exportData = await db.users.getFullExport(userId);

    if (!exportData) {
      return res.status(404).json({ success: false, message: "User account not found." });
    }

    // Audit log for compliance & data access tracking
    await db.analytics.recordEvent(userId, "data_exported", "Compliance", {
      ip: req.ip,
      exportedAt: exportData.exportedAt,
    });

    res.json({
      success: true,
      export: exportData,
    });
  } catch (error: any) {
    console.error("[Data Export Error]", error?.name || "Error");
    res.status(500).json({ success: false, message: "Failed to generate user data export." });
  }
});

// DELETE /api/profile/account (GDPR / CCPA Right to Erasure)
profileRouter.delete("/account", authenticateToken, async (req: Request, res: Response) => {
  try {
    const userId = (req as AuthenticatedRequest).userId;
    await db.users.deleteAccount(userId);
    res.json({ success: true, message: "Your account and all associated data have been permanently deleted." });
  } catch (error: any) {
    console.error("[Account Deletion Error]", error?.name || "Error");
    res.status(500).json({ success: false, message: "Failed to delete account." });
  }
});
