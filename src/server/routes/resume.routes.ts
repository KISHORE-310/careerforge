import { Router, Request, Response } from "express";
import multer from "multer";
import pdfParse from "pdf-parse";
import { db } from "../../db/repositories";
import { authenticateToken, AuthenticatedRequest } from "../auth";
import { uploadLimiter, aiLimiter, validateBody, validatePdfFile, sanitizeAiInput } from "../security";
import { ResumeSchema, AIRewriteSchema } from "../schemas";
import { aiService } from "../services/ai.service";
import { formatResumeResponse, calculateResumeScore } from "../lib/resume";
export { calculateResumeScore };

export const resumeRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB limit
});

const COMMON_SKILLS = [
  "JavaScript", "TypeScript", "React", "Next.js", "Node.js", "Express", "Python", "Java", "C++",
  "SQL", "PostgreSQL", "MongoDB", "Redis", "Docker", "Kubernetes", "AWS", "Azure", "GCP",
  "Git", "GraphQL", "REST", "FastAPI", "Django", "Spring Boot", "TensorFlow", "PyTorch",
  "Machine Learning", "System Design", "Kafka", "Linux",
];

function parseResumeLocally(text: string) {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const email = text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0] || "";
  const phone = text.match(/(?:\+?\d[\d\s().-]{7,}\d)/)?.[0]?.trim() || "";
  const linkedin = text.match(/https?:\/\/(?:www\.)?linkedin\.com\/[^\s)]+/i)?.[0] || "";
  const github = text.match(/https?:\/\/(?:www\.)?github\.com\/[^\s)]+/i)?.[0] || "";
  const lower = text.toLowerCase();
  const technical_skills = COMMON_SKILLS.filter((skill) => lower.includes(skill.toLowerCase()));
  const contactLineIndexes = new Set(lines.map((line, index) =>
    (email && line.includes(email)) || (phone && line.includes(phone)) || /linkedin|github|portfolio/i.test(line) ? index : -1
  ).filter((index) => index >= 0));
  const full_name = lines.find((line, index) =>
    index < 5 && !contactLineIndexes.has(index) && !/@|https?:\/\//i.test(line) && /^[A-Za-z][A-Za-z .'-]{2,80}$/.test(line)
  ) || "Candidate";
  const summaryCandidates = lines.filter((line) => line.length >= 80 && line.length <= 700 && !/@|https?:\/\//i.test(line));

  return {
    personal_info: { full_name, email, phone, location: "", linkedin, github, portfolio: "" },
    summary: summaryCandidates[0] || "",
    education: [], experience: [], projects: [], certifications: [],
    technical_skills, soft_skills: [], achievements: [], languages: [],
  };
}

// GET /api/resume
resumeRouter.get(["/", "/current"], authenticateToken, async (req: Request, res: Response) => {
  try {
    const userId = (req as AuthenticatedRequest).userId;
    const user = await db.users.findById(userId);
    const resumeRecord = await db.resumes.getPrimary(userId);
    const resume = formatResumeResponse(resumeRecord, user);
    const evaluation = calculateResumeScore(resume);

    res.json({
      success: true,
      resume,
      evaluation,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: "Failed to retrieve resume." });
  }
});

// PUT /api/resume
resumeRouter.put("/", authenticateToken, async (req: Request, res: Response) => {
  try {
    const userId = (req as AuthenticatedRequest).userId;
    const updatedResume = req.body.resume || req.body;
    const parsedResume = ResumeSchema.safeParse(updatedResume);

    if (!parsedResume.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid resume data structure.",
        errors: parsedResume.error.flatten().fieldErrors,
      });
    }

    const evaluation = calculateResumeScore(parsedResume.data);

    const saved = await db.resumes.upsertResume(userId, {
      ...parsedResume.data,
      atsScore: evaluation.resume_score,
      evaluation,
    });

    await db.resumes.createVersion(saved.id, userId, parsedResume.data, "Manual edit in Resume Studio");
    await db.analytics.recordEvent(userId, "resume_updated", "Resume", {
      atsScore: evaluation.resume_score,
    });

    res.json({
      success: true,
      message: "Resume saved successfully.",
      resume: parsedResume.data,
      evaluation,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: "Failed to save resume." });
  }
});

// POST /api/resume/ai-rewrite
resumeRouter.post(
  "/ai-rewrite",
  aiLimiter,
  authenticateToken,
  validateBody(AIRewriteSchema),
  async (req: Request, res: Response) => {
    try {
      const { section, content, target_role, instruction } = req.body;
      const result = await aiService.rewriteResumeContent(
        section || "bullet point",
        content,
        target_role || "Senior Software Engineer",
        instruction
      );

      res.json({ success: true, ...result });
    } catch (error: any) {
      console.error("[Resume AI Rewrite Error]", error?.name || "Error");
      const isMissingKey = error?.message?.includes("GEMINI_API_KEY");
      res.status(500).json({
        success: false,
        message: isMissingKey
          ? "Resume AI Rewrite requires GEMINI_API_KEY to be configured in server environment."
          : "Resume rewriting is temporarily unavailable. Please try again later.",
      });
    }
  }
);

// POST /api/upload-resume and /api/resume/upload
resumeRouter.post(
  ["/", "/upload"],
  uploadLimiter,
  authenticateToken,
  upload.single("file"),
  async (req: Request, res: Response) => {
    try {
      const file = req.file;
      const targetRole = sanitizeAiInput((req.body.target_role as string) || "Full Stack Engineer", 100);
      const persist = req.body.persist === "true";
      const userId = (req as AuthenticatedRequest).userId;

      const fileValidation = validatePdfFile(file);
      if (!fileValidation.isValid) {
        return res.status(400).json({
          success: false,
          message: fileValidation.error || "Invalid file uploaded.",
        });
      }

      let extractedText = "";
      if (file) {
        try {
          const parsed = await pdfParse(file.buffer);
          extractedText = sanitizeAiInput(parsed.text || "", 8000);
        } catch {
          return res.status(400).json({
            success: false,
            message: "Unable to parse the PDF document. The file may be corrupt or encrypted.",
          });
        }
      }

      if (!extractedText.trim()) {
        return res.status(400).json({
          success: false,
          message: "No readable text could be extracted from the uploaded PDF resume.",
        });
      }

      const usingLocalParser = !process.env.GEMINI_API_KEY;
      const profile = usingLocalParser
        ? parseResumeLocally(extractedText)
        : await aiService.parseResume(extractedText, targetRole);

      if (!profile || !profile.personal_info) {
        return res.status(502).json({
          success: false,
          message: "AI parser was unable to extract structured candidate data from the resume.",
        });
      }

      const resumeScore = calculateResumeScore(profile);

      if (persist) {
        await db.resumes.upsertResume(userId, {
          ...profile,
          atsScore: resumeScore.resume_score,
          evaluation: resumeScore,
          parsedText: extractedText,
        });

        if (Array.isArray(profile.technical_skills)) {
          for (const skill of profile.technical_skills) {
            if (typeof skill === "string" && skill.trim()) {
              await db.skills.upsert(userId, {
                name: skill.trim(),
                proficiency: 80,
                source: "Resume",
              });
            }
          }
        }

        await db.analytics.recordEvent(userId, "resume_uploaded", "Resume", {
          atsScore: resumeScore.resume_score,
        });
      }

      res.json({
        success: true,
        message: usingLocalParser
          ? "Resume processed with local text extraction. Add GEMINI_API_KEY to enable AI-enhanced parsing."
          : "Resume processed successfully.",
        parser_mode: usingLocalParser ? "local" : "gemini",
        requires_review: !persist,
        profile,
        resume_score: resumeScore,
        target_role: targetRole,
      });
    } catch (error: any) {
      console.error("[Resume Upload Error]", error?.name || "Error");
      res.status(500).json({
        success: false,
        message: "Resume processing failed. Please check the file and try again.",
      });
    }
  }
);
