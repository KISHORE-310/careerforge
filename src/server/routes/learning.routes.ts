import { Router, Request, Response } from "express";
import { db } from "../../db/repositories";
import { authenticateToken, optionalAuth, AuthenticatedRequest } from "../auth";
import { validateBody } from "../security";
import { LearningQuizSubmitSchema } from "../schemas";

export const learningRouter = Router();

// GET /api/learning
learningRouter.get("/", optionalAuth, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).userId;
    const resources = await db.learning.listResources();

    let progressMap: Record<string, any> = {};
    if (userId) {
      const progressList = await db.learning.getUserProgress(userId);
      if (Array.isArray(progressList)) {
        progressList.forEach((p) => {
          progressMap[p.resourceId] = p;
        });
      }
    }

    const formatted = resources.map((r) => {
      // `lessons` and `quiz` are native Json columns in the schema, so they are
      // already parsed values and must not be JSON.parse()d again.
      const lessonsList = Array.isArray(r.lessons) ? r.lessons : [];
      const progress = progressMap[r.id];
      const pct = progress?.progressPct ?? 0;
      const completedIds: string[] = Array.isArray(progress?.completedLessonIds)
        ? progress.completedLessonIds.map(String)
        : [];
      const completedSet = new Set(completedIds);

      const lessonsWithCompletion = lessonsList.map((les: any, idx: number) => {
        const lessonId = String(les.id ?? idx);
        const isCompleted =
          completedSet.has(lessonId) ||
          (les.title && completedSet.has(String(les.title))) ||
          Boolean(les.completed);
        return {
          ...les,
          id: lessonId,
          completed: isCompleted,
        };
      });

      return {
        id: r.id,
        title: r.title,
        skill: r.skill,
        target_skill: r.skill,
        category: r.category,
        difficulty: r.difficulty,
        type: r.type,
        duration: r.duration,
        estimated_hours: r.estimatedHours,
        description: r.description,
        rating: null,
        enrolled: null,
        icon: null,
        modules: lessonsWithCompletion,
        lessons: lessonsWithCompletion,
        // Never send the answer key to the browser; grading is server-side.
        quiz: r.quiz && typeof r.quiz === "object"
          ? { question: (r.quiz as any).question, options: (r.quiz as any).options, explanation: (r.quiz as any).explanation }
          : null,
        status: progress ? (progress.completed ? "completed" : "in_progress") : "not_started",
        progress: pct,
        progress_percent: pct,
        completed_lesson_ids: completedIds,
        quiz_score: progress?.quizScore ?? null,
      };
    });

    res.json({ success: true, count: formatted.length, resources: formatted });
  } catch (error: any) {
    console.error("Learning list error", error?.name || "Error");
    res.status(500).json({ success: false, message: "Failed to retrieve learning resources." });
  }
});

// POST & PUT /api/learning/:id/progress
const updateProgressHandler = async (req: Request, res: Response) => {
  try {
    const userId = (req as AuthenticatedRequest).userId;
    const { completed_lesson_ids, completedLessonIds, lessons } = req.body;
    const resourceId = req.params.id;

    const resource = await db.learning.findById(resourceId);
    if (!resource) {
      return res.status(404).json({ success: false, message: "Learning resource not found." });
    }

    const resourceLessons = Array.isArray(resource.lessons) ? resource.lessons as Array<Record<string, unknown>> : [];
    const validIds = new Set(resourceLessons.map((lesson, index) => String(lesson.id ?? index)));
    let completedIds: string[] = [];
    if (Array.isArray(completed_lesson_ids || completedLessonIds)) {
      const submittedIds = (Array.isArray(completed_lesson_ids) ? completed_lesson_ids : completedLessonIds) as unknown[];
      completedIds = Array.from(new Set<string>(submittedIds.map((id) => String(id))));
    } else if (Array.isArray(lessons)) {
      completedIds = [...new Set(lessons
        .filter((l: any) => Boolean(l.completed))
        .map((l: any, idx: number) => String(l.id ?? idx)))];
    }
    if (completedIds.some((id) => !validIds.has(id))) {
      return res.status(400).json({ success: false, message: "One or more lesson IDs do not belong to this resource." });
    }
    const pct = resourceLessons.length > 0 ? Math.round((completedIds.length / resourceLessons.length) * 100) : 0;

    await db.learning.updateProgress(userId, resourceId, pct, {
      completedLessonIds: completedIds,
    });
    await db.analytics.recordEvent(userId, pct >= 100 ? "learning_completed" : "learning_progress", "Learning", {
      resourceId,
      progress: pct,
      completedLessonCount: completedIds.length,
    });

    res.json({
      success: true,
      message: "Learning progress updated.",
      progress: pct,
      progress_percent: pct,
      completed_lesson_ids: completedIds || [],
    });
  } catch (error: any) {
    console.error("Learning progress error", error?.name || "Error");
    res.status(500).json({ success: false, message: "Failed to update learning progress." });
  }
};

learningRouter.post("/:id/progress", authenticateToken, updateProgressHandler);
learningRouter.put("/:id/progress", authenticateToken, updateProgressHandler);

learningRouter.post("/:id/quiz", authenticateToken, validateBody(LearningQuizSubmitSchema), async (req: Request, res: Response) => {
  try {
    const userId = (req as AuthenticatedRequest).userId;
    const resource = await db.learning.findById(req.params.id);
    if (!resource) return res.status(404).json({ success: false, message: "Learning resource not found." });
    const quiz = resource.quiz as any;
    if (!quiz || !Array.isArray(quiz.options) || !Number.isInteger(quiz.correct_answer) || quiz.correct_answer < 0 || quiz.correct_answer >= quiz.options.length) {
      return res.status(404).json({ success: false, message: "Assessment is unavailable for this resource." });
    }
    const answerIndex = req.body.answer_index as number;
    if (answerIndex >= quiz.options.length) return res.status(400).json({ success: false, message: "Selected answer is not a valid option." });
    const correct = answerIndex === quiz.correct_answer;
    await db.learning.recordQuizScore(userId, resource.id, correct ? 100 : 0);
    await db.analytics.recordEvent(userId, "learning_quiz_submitted", "Learning", { resourceId: resource.id, correct });
    res.json({ success: true, correct, explanation: quiz.explanation || "Assessment submitted." });
  } catch {
    res.status(500).json({ success: false, message: "Failed to evaluate assessment." });
  }
});
