import { Router, Request, Response } from "express";
import { db } from "../../db/repositories";
import { authenticateToken, AuthenticatedRequest } from "../auth";
import { aiLimiter, validateBody, sanitizeAiInput } from "../security";
import { InterviewStartSchema, InterviewMessageSchema } from "../schemas";
import { aiService } from "../services/ai.service";

export const interviewsRouter = Router();

// GET /api/interviews
interviewsRouter.get("/", authenticateToken, async (req: Request, res: Response) => {
  try {
    const userId = (req as AuthenticatedRequest).userId;
    const sessions = await db.interviews.listByUser(userId);

    const formatted = sessions.map((s) => {
      // Schema change: `evaluation` is a single optional relation (was
      // `evaluations[]`), and the rubric is stored as discrete integer columns
      // rather than a JSON `rubricScores` blob.
      const evalObj = s.evaluation;
      const breakdown = evalObj
        ? {
            technical: evalObj.technicalScore,
            communication: evalObj.clarityScore,
            problemSolving: evalObj.impactScore,
          }
        : {};
      return {
        id: s.id,
        role: s.role,
        track: s.type,
        company: s.company,
        // `difficulty` has no column in the schema; retained as null so the
        // response shape stays stable for existing frontend consumers.
        difficulty: null,
        status: s.status,
        score: evalObj?.overallScore ?? null,
        duration_minutes: s.status === "completed" ? s.durationMinutes : null,
        created_at: s.createdAt.toISOString(),
        score_breakdown: breakdown,
      };
    });

    res.json({ success: true, count: formatted.length, sessions: formatted });
  } catch (error: any) {
    res.status(500).json({ success: false, message: "Failed to retrieve interview sessions." });
  }
});

// POST /api/interviews/start
interviewsRouter.post(
  "/start",
  aiLimiter,
  authenticateToken,
  validateBody(InterviewStartSchema),
  async (req: Request, res: Response) => {
    try {
      const { role, track, difficulty, company } = req.body;
      const userId = (req as any).userId;

      let session = null;
      if (userId) {
        session = await db.interviews.create(userId, {
          targetRole: role,
          type: track,
          difficulty,
          companyFocus: company || "Top Tech Company",
        });
      }

      const sessionId = session ? session.id : `session_${Date.now()}`;
      const initialGreeting = `Hello! I'll be your lead interviewer today for the ${role} (${track}) position. We'll explore architectural patterns, trade-offs, and scalability. To begin, could you walk me through an end-to-end system or feature you recently architected, emphasizing how you handled scalability and fault tolerance?`;

      if (userId && session) {
        await db.interviews.addMessage(session.id, "ai", initialGreeting);

        await db.analytics.recordEvent(userId, "interview_started", "Interviews", {
          role,
          track,
          difficulty,
        });
      }

      res.status(201).json({
        success: true,
        session_id: sessionId,
        role,
        track,
        difficulty,
        initial_message: initialGreeting,
        suggested_starters: [
          "I designed a distributed event pipeline handling 50k events/sec using Kafka and Redis.",
          "I led the migration from a monolithic backend to modular microservices with zero downtime.",
          "I built an end-to-end real-time collaboration canvas with conflict resolution.",
        ],
      });
    } catch (error: any) {
      res.status(500).json({ success: false, message: "Failed to initialize interview session." });
    }
  }
);

// POST /api/interviews/:id/message and /api/interviews/:id/respond
const handleInterviewMessageHandler = async (req: Request, res: Response) => {
  try {
    const sessionId = req.params.id;
    const { message, answer, conversation_history, history: hist, role, track, difficulty } = req.body;
    const userMsg = message || answer || "";
    const userId = (req as any).userId;

    if (!userMsg.trim()) {
      return res.status(400).json({ success: false, message: "Response text is required." });
    }

    // A persisted session (real id, not the ephemeral "session_..." fallback
    // used when unauthenticated) must belong to the caller before any
    // message is written to it -- otherwise any authenticated user could
    // write into another user's interview by supplying their session id.
    let ownedSession: any = null;
    const hasPersistedSession = Boolean(userId && sessionId && !sessionId.startsWith("session_"));
    if (hasPersistedSession) {
      ownedSession = await db.interviews.findById(sessionId, userId);
      if (!ownedSession) {
        return res.status(404).json({ success: false, message: "Interview session not found or unauthorized." });
      }
      await db.interviews.addMessage(sessionId, "user", sanitizeAiInput(userMsg, 4000));
    }

    const conversationHistory = Array.isArray(conversation_history)
      ? conversation_history
      : Array.isArray(hist)
      ? hist
      : [];

    const aiResponse = await aiService.generateInterviewResponse({
      role: ownedSession?.role || role || "Software Engineer",
      track: ownedSession?.type || track || "System Design",
      difficulty: difficulty || "Medium",
      conversationHistory,
      latestUserMessage: userMsg,
    });

    if (hasPersistedSession) {
      await db.interviews.addMessage(
        sessionId,
        "ai",
        aiResponse.reply,
        { feedbackSnippet: aiResponse.feedback_snippet }
      );
    }

    res.json({
      success: true,
      reply: aiResponse.reply,
      feedback: aiResponse.feedback_snippet,
      feedback_snippet: aiResponse.feedback_snippet,
      suggested_topics: aiResponse.suggested_topics || [],
    });
  } catch (error: any) {
    console.error("[Interview Message Error]", error?.name || "Error");
    const isMissingKey = error?.message?.includes("GEMINI_API_KEY");
    res.status(500).json({
      success: false,
      message: isMissingKey
        ? "AI Interview Simulator requires GEMINI_API_KEY to be configured in server environment."
        : "The interviewer is temporarily unavailable. Please try again later.",
    });
  }
};

interviewsRouter.post("/:id/message", aiLimiter, authenticateToken, handleInterviewMessageHandler);
interviewsRouter.post("/:id/respond", aiLimiter, authenticateToken, handleInterviewMessageHandler);

// POST /api/interviews/:id/evaluate & /api/interviews/:id/complete
const evaluateInterviewHandler = async (req: Request, res: Response) => {
  try {
    const sessionId = req.params.id;
    const { messages, role = "Full Stack Engineer", track = "System Design" } = req.body;
    const userId = (req as any).userId;

    // A persisted session must belong to the caller before it's read from or
    // written to -- checked once, up front, regardless of whether the client
    // also supplied its own `messages` array, so ownership can't be bypassed
    // by skipping the stored-messages lookup this check used to be tied to.
    const hasPersistedSession = Boolean(userId && sessionId && !sessionId.startsWith("session_"));
    let ownedInterview: any = null;
    if (hasPersistedSession) {
      ownedInterview = await db.interviews.findById(sessionId, userId);
      if (!ownedInterview) {
        return res.status(404).json({ success: false, message: "Interview session not found or unauthorized." });
      }
    }

    let evalMessages = Array.isArray(messages) ? messages : [];
    if (hasPersistedSession && evalMessages.length === 0 && ownedInterview.messages) {
      evalMessages = ownedInterview.messages.map((m: any) => ({ sender: m.sender, message: m.text }));
    }

    if (evalMessages.length === 0) {
      return res.status(400).json({
        success: false,
        message: "At least one candidate/interviewer message exchange is required to generate an evaluation.",
      });
    }

    const evaluation = await aiService.evaluateInterviewSession({
      role,
      track,
      messages: evalMessages,
    });

    if (hasPersistedSession) {
      await db.interviews.saveEvaluation(sessionId, {
        overallScore: evaluation.overall_score,
        summary: evaluation.summary,
        rubrics: {
          technical: evaluation.technical_score,
          communication: evaluation.communication_score,
          problemSolving: evaluation.problem_solving_score,
        },
        strengths: evaluation.strengths,
        improvements: evaluation.improvements,
      });

      await db.analytics.recordEvent(userId, "interview_completed", "Interviews", {
        score: evaluation.overall_score,
        track,
      });
    }

    res.json({
      success: true,
      evaluation,
    });
  } catch (error: any) {
    console.error("[Interview Evaluation Error]", error?.name || "Error");
    const isMissingKey = error?.message?.includes("GEMINI_API_KEY");
    res.status(500).json({
      success: false,
      message: isMissingKey
        ? "AI Interview Evaluation requires GEMINI_API_KEY to be configured in server environment."
        : "Interview evaluation failed. Please try again later.",
    });
  }
};

interviewsRouter.post("/:id/evaluate", aiLimiter, authenticateToken, evaluateInterviewHandler);
interviewsRouter.post("/:id/complete", aiLimiter, authenticateToken, evaluateInterviewHandler);
