import { prisma } from "./prisma";

export const db = {
  // Users & Profiles
  users: {
    // passwordHash is excluded by default -- it must never ride along on a
    // user object that ends up in an HTTP response. The one legitimate
    // internal consumer (login's bcrypt.compare) opts in explicitly via
    // { includePasswordHash: true }.
    shape(user: any, { includePasswordHash = false }: { includePasswordHash?: boolean } = {}) {
      if (!user) return null;
      const { passwordHash, ...safeUser } = user;
      return {
        ...safeUser,
        ...(includePasswordHash ? { passwordHash } : {}),
        name: user.fullName || user.name,
        fullName: user.fullName || user.name,
      };
    },
    async findByEmail(email: string) {
      const user = await prisma.user.findUnique({
        where: { email: email.toLowerCase() },
        include: { profile: true },
      });
      return this.shape(user);
    },
    // Login-only: the sole caller that legitimately needs the raw hash for
    // bcrypt.compare. Every other lookup must keep using findByEmail/findById
    // so passwordHash never leaves this one code path.
    async findByEmailWithPassword(email: string) {
      const user = await prisma.user.findUnique({
        where: { email: email.toLowerCase() },
        include: { profile: true },
      });
      return this.shape(user, { includePasswordHash: true });
    },
    async findById(id: string) {
      const user = await prisma.user.findUnique({
        where: { id },
        include: { profile: true },
      });
      return this.shape(user);
    },
    async create(data: {
      email: string;
      passwordHash: string;
      name: string;
      role?: string;
      profile?: {
        title?: string;
        bio?: string;
        location?: string;
        targetRole?: string;
        targetSalary?: number | string;
        experienceLevel?: string;
        phone?: string;
        github?: string;
        linkedin?: string;
      };
    }) {
      const user = await prisma.user.create({
        data: {
          email: data.email.toLowerCase(),
          passwordHash: data.passwordHash,
          fullName: data.name,
          profile: {
            create: {
              bio: data.profile?.bio || "",
              location: data.profile?.location || "",
              targetRole: data.profile?.targetRole || data.profile?.title || "Full Stack Engineer",
              targetSalary: data.profile?.targetSalary != null ? String(data.profile.targetSalary) : "",
              experienceLevel: data.profile?.experienceLevel || "Mid-Level",
              phone: data.profile?.phone || "",
              github: data.profile?.github || "",
              linkedin: data.profile?.linkedin || "",
            },
          },
        },
        include: { profile: true },
      });
      return this.shape(user);
    },
    async updateProfile(userId: string, data: Record<string, any>) {
      const targetRole = data.targetRole || data.target_role;
      const targetSalary = data.targetSalary ?? data.target_salary;
      const experienceLevel = data.experienceLevel || data.experience_level;
      return prisma.profile.upsert({
        where: { userId },
        update: {
          bio: data.bio,
          location: data.location,
          targetRole,
          targetSalary: targetSalary != null ? String(targetSalary) : undefined,
          experienceLevel,
          phone: data.phone,
          github: data.github,
          linkedin: data.linkedin,
          portfolio: data.portfolio,
          careerGoal: data.careerGoal ?? data.career_goal,
        },
        create: {
          userId,
          bio: data.bio || "",
          location: data.location || "",
          targetRole: targetRole || "Full Stack Engineer",
          targetSalary: targetSalary != null ? String(targetSalary) : "",
          experienceLevel: experienceLevel || "Mid-Level",
          phone: data.phone || "",
          github: data.github || "",
          linkedin: data.linkedin || "",
          portfolio: data.portfolio || "",
          careerGoal: data.careerGoal || data.career_goal || "",
        },
      });
    },
    async completeOnboarding(userId: string) {
      return prisma.user.update({
        where: { id: userId },
        data: { onboardingCompleted: true },
      });
    },
    async getSettings(userId: string) {
      return prisma.userSettings.upsert({
        where: { userId },
        update: {},
        create: {
          userId,
          jobMatchAlerts: true,
          interviewReminders: true,
          weeklyDigest: true,
          aiTone: "professional",
        },
      });
    },
    async updateSettings(userId: string, data: { jobMatchAlerts?: boolean; interviewReminders?: boolean; weeklyDigest?: boolean; aiTone?: string }) {
      return prisma.userSettings.upsert({
        where: { userId },
        update: data,
        create: {
          userId,
          jobMatchAlerts: data.jobMatchAlerts ?? true,
          interviewReminders: data.interviewReminders ?? true,
          weeklyDigest: data.weeklyDigest ?? true,
          aiTone: data.aiTone || "professional",
        },
      });
    },
    async deleteAccount(userId: string) {
      return prisma.user.delete({
        where: { id: userId },
      });
    },
    async revokeAllSessions(userId: string) {
      return prisma.$transaction(async (tx) => {
        await tx.refreshToken.deleteMany({ where: { userId } });
        return tx.user.update({ where: { id: userId }, data: { sessionVersion: { increment: 1 } } });
      });
    },
    async getFullExport(userId: string) {
      const user = await prisma.user.findUnique({
        where: { id: userId },
        include: {
          profile: true,
          settings: true,
          resume: {
            include: { versions: { orderBy: { versionNumber: "desc" } } },
          },
          skills: true,
          applications: {
            include: { job: true, statusHistory: { orderBy: { createdAt: "asc" } } },
          },
          interviews: {
            include: {
              evaluation: true,
              messages: { orderBy: { createdAt: "asc" } },
            },
          },
          roadmap: {
            include: { milestones: { orderBy: { week: "asc" } } },
          },
          learningProgress: true,
          dsaProgress: true,
        },
      });

      if (!user) return null;

      // Exclude passwordHash and any sensitive internal credentials
      const { passwordHash, ...safeUser } = user;

      return {
        exportedAt: new Date().toISOString(),
        formatVersion: "1.0",
        user: {
          id: safeUser.id,
          email: safeUser.email,
          fullName: safeUser.fullName,
          createdAt: safeUser.createdAt,
          onboardingCompleted: safeUser.onboardingCompleted,
          profile: safeUser.profile,
          settings: safeUser.settings,
        },
        resume: safeUser.resume,
        skills: safeUser.skills,
        applications: safeUser.applications,
        interviews: safeUser.interviews,
        roadmap: safeUser.roadmap,
        learningProgress: safeUser.learningProgress,
        dsaProgress: safeUser.dsaProgress,
      };
    },
  },

  settings: {
    async get(userId: string) {
      return prisma.userSettings.upsert({ where: { userId }, update: {}, create: { userId } });
    },
    async update(userId: string, data: { jobMatchAlerts?: boolean; interviewReminders?: boolean; weeklyDigest?: boolean }) {
      return prisma.userSettings.upsert({
        where: { userId },
        update: data,
        create: { userId, ...data },
      });
    },
  },

  refreshTokens: {
    async create(userId: string, tokenHash: string, expiresAt: Date) {
      return prisma.refreshToken.create({ data: { userId, tokenHash, expiresAt } });
    },
    async consumeValid(tokenHash: string) {
      return prisma.$transaction(async (tx) => {
        const stored = await tx.refreshToken.findFirst({
          where: { tokenHash, expiresAt: { gt: new Date() } },
          include: { user: { include: { profile: true } } },
        });
        if (!stored) return null;
        await tx.refreshToken.delete({ where: { id: stored.id } });
        return stored;
      });
    },
    async findValid(tokenHash: string) {
      return prisma.refreshToken.findFirst({
        where: { tokenHash, expiresAt: { gt: new Date() } },
        include: { user: { include: { profile: true } } },
      });
    },
    async revoke(tokenHash: string) {
      return prisma.refreshToken.deleteMany({ where: { tokenHash } });
    },
    async removeExpired() {
      return prisma.refreshToken.deleteMany({ where: { expiresAt: { lte: new Date() } } });
    },
  },

  // Resumes & Versions
  resumes: {
    flattenRecord(resume: any, version: any) {
      const content = version?.content && typeof version.content === "object" ? version.content : {};
      return {
        id: resume.id,
        userId: resume.userId,
        currentVersionId: resume.currentVersionId,
        versions: resume.versions || [],
        contactInfo: JSON.stringify(content.personal_info || content.contactInfo || {}),
        summary: content.summary || "",
        experience: JSON.stringify(content.experience || []),
        education: JSON.stringify(content.education || []),
        skills: JSON.stringify(content.technical_skills || content.skills || []),
        projects: JSON.stringify(content.projects || []),
        certifications: JSON.stringify(content.certifications || []),
        atsScore: content.ats_score || content.atsScore || null,
        targetRole: content.target_role || content.targetRole || null,
        parsedText: version?.extractedText || content.parsedText || null,
        evaluation: content.evaluation ? JSON.stringify(content.evaluation) : null,
        content,
      };
    },
    async getPrimary(userId: string) {
      const resume = await prisma.resume.findUnique({
        where: { userId },
        include: { versions: { orderBy: { createdAt: "desc" }, take: 20 } },
      });
      if (!resume) return null;
      const current =
        resume.versions.find((v) => v.id === resume.currentVersionId) || resume.versions[0] || null;
      return this.flattenRecord(resume, current);
    },
    async listVersions(userId: string) {
      const resume = await prisma.resume.findUnique({
        where: { userId },
        include: { versions: { orderBy: { createdAt: "desc" }, take: 20 } },
      });
      return resume?.versions || [];
    },
    async upsertResume(userId: string, resumeData: any) {
      const content = {
        personal_info: resumeData.personal_info || resumeData.contactInfo || resumeData.contact || {},
        summary: resumeData.summary || "",
        experience: resumeData.experience || [],
        education: resumeData.education || [],
        technical_skills: resumeData.technical_skills || resumeData.skills || [],
        projects: resumeData.projects || [],
        certifications: resumeData.certifications || [],
        soft_skills: resumeData.soft_skills || [],
        achievements: resumeData.achievements || [],
        languages: resumeData.languages || [],
        target_role: resumeData.targetRole || resumeData.target_role,
        ats_score: resumeData.atsScore || resumeData.ats_score || null,
        evaluation: resumeData.evaluation || null,
      };

      const existing = await prisma.resume.findUnique({ where: { userId } });
      const resume = existing
        ? existing
        : await prisma.resume.create({ data: { userId } });

      const count = await prisma.resumeVersion.count({ where: { resumeId: resume.id } });
      const version = await prisma.resumeVersion.create({
        data: {
          resumeId: resume.id,
          versionNumber: count + 1,
          content,
          extractedText: resumeData.parsedText || resumeData.raw_text || null,
          source: resumeData.parsedText ? "upload" : "editor",
          label: resumeData.changelog || "Resume Studio save",
        },
      });

      await prisma.resume.update({
        where: { id: resume.id },
        data: { currentVersionId: version.id },
      });

      return this.flattenRecord({ ...resume, versions: [version] }, version);
    },
    async createVersion(resumeId: string, _userId: string, content: any, changelog?: string) {
      const count = await prisma.resumeVersion.count({ where: { resumeId } });
      return prisma.resumeVersion.create({
        data: {
          resumeId,
          versionNumber: count + 1,
          content,
          source: "editor",
          label: changelog || "Manual save",
        },
      });
    },
  },

  // Skills
  skills: {
    async listByUser(userId: string) {
      return prisma.skill.findMany({
        where: { userId },
        orderBy: { proficiency: "desc" },
      });
    },
    async upsert(userId: string, skill: { name: string; category?: string; proficiency?: number; verified?: boolean; source?: string }) {
      return prisma.skill.upsert({
        where: {
          userId_name: {
            userId,
            name: skill.name,
          },
        },
        update: {
          category: skill.category || "Technical",
          proficiency: skill.proficiency ?? 70,
          status: skill.verified ? "verified" : skill.source || "learning",
        },
        create: {
          userId,
          name: skill.name,
          category: skill.category || "Technical",
          proficiency: skill.proficiency ?? 70,
          status: skill.verified ? "verified" : skill.source || "learning",
        },
      });
    },
    async delete(userId: string, skillId: string) {
      return prisma.skill.deleteMany({
        where: { id: skillId, userId },
      });
    },
  },

  // Jobs
  jobs: {
    async list(filters?: { type?: string; location?: string; search?: string; workplace?: string; limit?: number }) {
      const where: any = { isExpired: false };
      const and: any[] = [];
      if (filters?.type && filters.type !== "all") {
        and.push({
          OR: [
            { type: { contains: filters.type, mode: "insensitive" } },
            { workplace: { contains: filters.type, mode: "insensitive" } },
          ],
        });
      }
      if (filters?.workplace && filters.workplace !== "all") {
        and.push({ workplace: { contains: filters.workplace, mode: "insensitive" } });
      }
      if (filters?.location) {
        and.push({ location: { contains: filters.location, mode: "insensitive" } });
      }
      if (filters?.search) {
        and.push({
          OR: [
            { title: { contains: filters.search, mode: "insensitive" } },
            { companyName: { contains: filters.search, mode: "insensitive" } },
            { description: { contains: filters.search, mode: "insensitive" } },
          ],
        });
      }
      if (and.length) where.AND = and;
      return prisma.job.findMany({
        where,
        include: { company: true },
        take: filters?.limit || 80,
        orderBy: { fetchedAt: "desc" },
      });
    },
    async findById(id: string) {
      return prisma.job.findUnique({ where: { id }, include: { company: true } });
    },
    async create(jobData: any) {
      return prisma.job.create({
        data: {
          title: jobData.title,
          companyName: jobData.company || jobData.companyName,
          companyId: jobData.companyId || null,
          location: jobData.location || "",
          type: jobData.type || "Full-time",
          workplace: jobData.workplace || "Hybrid",
          salary: jobData.salary || jobData.salaryText || "",
          description: jobData.description,
          requirements: jobData.requirements || [],
          skillsRequired: jobData.skills || jobData.skillsRequired || [],
          benefits: jobData.benefits || [],
          experience: jobData.experience || "",
          sourceUrl: jobData.applyUrl || jobData.sourceUrl || "",
          source: jobData.source === "live" ? "live" : "catalog",
          externalId: jobData.externalId || jobData.id || undefined,
        },
      });
    },
    async upsertLive(jobData: any) {
      const externalId = String(jobData.externalId || "").trim();
      if (!externalId) throw new Error("A live job requires a stable external identifier.");
      const companyName = String(jobData.companyName || "").trim();
      if (!companyName) throw new Error("A live job requires a company name.");
      // Link every verified live listing to a real Company row. Existing
      // curated company records are preserved; only missing companies are
      // created from the provider's directly supplied information.
      const company = await prisma.company.upsert({
        where: { name: companyName },
        update: {},
        create: {
          name: companyName,
          techStack: Array.isArray(jobData.skillsRequired) ? jobData.skillsRequired : [],
          source: "live",
        },
      });
      return prisma.job.upsert({
        where: { source_externalId: { source: "live", externalId } },
        update: {
          title: jobData.title,
          companyName,
          companyId: company.id,
          location: jobData.location || "Remote",
          salary: jobData.salary || "",
          type: jobData.type || "Full-time",
          workplace: jobData.workplace || "Remote",
          department: jobData.department || "",
          description: jobData.description || "",
          requirements: jobData.requirements || [],
          skillsRequired: jobData.skillsRequired || [],
          benefits: jobData.benefits || [],
          experience: jobData.experience || "",
          sourceUrl: jobData.sourceUrl || "",
          expiresAt: jobData.expiresAt || null,
          fetchedAt: new Date(),
          isExpired: false,
        },
        create: {
          externalId,
          title: jobData.title,
          companyName,
          companyId: company.id,
          location: jobData.location || "Remote",
          salary: jobData.salary || "",
          type: jobData.type || "Full-time",
          workplace: jobData.workplace || "Remote",
          department: jobData.department || "",
          description: jobData.description || "",
          requirements: jobData.requirements || [],
          skillsRequired: jobData.skillsRequired || [],
          benefits: jobData.benefits || [],
          experience: jobData.experience || "",
          sourceUrl: jobData.sourceUrl || "",
          expiresAt: jobData.expiresAt || null,
          source: "live",
        },
      });
    },
    async expireStaleLive(externalIdPrefix: string, cutoff: Date) {
      return prisma.job.updateMany({
        where: { source: "live", externalId: { startsWith: externalIdPrefix }, fetchedAt: { lt: cutoff }, isExpired: false },
        data: { isExpired: true },
      });
    },
  },
  companies: {
    async list() {
      return prisma.company.findMany({
        include: { jobs: { where: { isExpired: false } } },
        orderBy: { name: "asc" },
      });
    },
    async findByName(name: string) {
      return prisma.company.findUnique({
        where: { name },
        include: { jobs: { where: { isExpired: false } } },
      });
    },
  },

  // Applications
  applications: {
    async listByUser(userId: string) {
      return prisma.application.findMany({
        where: { userId },
        orderBy: { appliedDate: "desc" },
        include: { job: true, statusHistory: { orderBy: { createdAt: "asc" } } },
      });
    },
    async findById(id: string, userId: string) {
      return prisma.application.findFirst({
        where: { id, userId },
      });
    },
    async create(userId: string, data: any) {
      const status = data.status || "applied";
      return prisma.$transaction(async (tx) => {
        const application = await tx.application.create({
          data: {
            userId,
            jobId: data.jobId || null,
            company: data.company,
            role: data.role || data.title,
            location: data.location || "",
            salary: data.salary || "",
            status,
            nextStep: data.nextStep || "",
            notes: data.notes || "",
            contacts: data.contactPerson || data.contacts || "",
            jobUrl: data.jobUrl || "",
          },
        });
        const historyEntry = await tx.applicationStatusHistory.create({ data: { applicationId: application.id, userId, status } });
        return { ...application, statusHistory: [historyEntry] };
      });
    },
    async update(id: string, userId: string, data: any) {
      return prisma.$transaction(async (tx) => {
        const existing = await tx.application.findFirst({ where: { id, userId } });
        if (!existing) return null;
        const updated = await tx.application.update({
          where: { id },
          data: {
            company: data.company !== undefined ? data.company : existing.company,
            role: data.role !== undefined ? data.role : existing.role,
            location: data.location !== undefined ? data.location : existing.location,
            salary: data.salary !== undefined ? data.salary : existing.salary,
            status: data.status !== undefined ? data.status : existing.status,
            nextStep: data.nextStep !== undefined ? data.nextStep : existing.nextStep,
            notes: data.notes !== undefined ? data.notes : existing.notes,
            contacts: data.contactPerson !== undefined ? data.contactPerson : existing.contacts,
            jobId: data.jobId !== undefined ? data.jobId : existing.jobId,
          },
          include: { job: true, statusHistory: { orderBy: { createdAt: "asc" } } },
        });
        if (updated.status !== existing.status) {
          const historyEntry = await tx.applicationStatusHistory.create({ data: { applicationId: id, userId, status: updated.status } });
          updated.statusHistory.push(historyEntry);
        }
        return updated;
      });
    },
    async delete(id: string, userId: string) {
      return prisma.application.deleteMany({
        where: { id, userId },
      });
    },
  },

  // Interviews
  interviews: {
    async listByUser(userId: string) {
      return prisma.interview.findMany({
        where: { userId },
        include: {
          messages: { orderBy: { createdAt: "asc" } },
          evaluation: true,
        },
        orderBy: { createdAt: "desc" },
      });
    },
    async findById(id: string, userId: string) {
      return prisma.interview.findFirst({
        where: { id, userId },
        include: {
          messages: { orderBy: { createdAt: "asc" } },
          evaluation: true,
        },
      });
    },
    async create(userId: string, data: any) {
      // The schema models an interview as role/type/company. The caller's
      // `targetRole` maps to `role` and `companyFocus` maps to `company`.
      // `title` and `difficulty` have no column and are no longer persisted.
      return prisma.interview.create({
        data: {
          userId,
          role: data.targetRole || data.role || "Software Engineer",
          type: data.type || "Technical",
          company: data.companyFocus || data.company || "",
          status: "in_progress",
        },
        include: { messages: true, evaluation: true },
      });
    },
    async addMessage(interviewId: string, sender: string, content: string, metrics?: any) {
      // Schema stores the message body in `text` and the per-turn coaching note
      // in `microFeedback` (previously a JSON blob in `metrics`).
      return prisma.interviewMessage.create({
        data: {
          interviewId,
          sender,
          text: content,
          microFeedback: metrics?.feedbackSnippet || null,
        },
      });
    },
    async saveEvaluation(interviewId: string, evalData: any) {
      // durationMinutes has no other writer (create() defaults it to 0 and
      // never updates it), so it's computed here from the session's real
      // createdAt at the moment the interview is marked completed.
      const interview = await prisma.interview.findUnique({
        where: { id: interviewId },
        select: { createdAt: true },
      });
      const durationMinutes = interview
        ? Math.max(0, Math.round((Date.now() - interview.createdAt.getTime()) / 60000))
        : 0;

      await prisma.interview.update({
        where: { id: interviewId },
        data: { status: "completed", durationMinutes },
      });

      // InterviewEvaluation requires an explicit rubric breakdown. The AI
      // service returns technical / communication / problem-solving scores,
      // which map onto technicalScore / clarityScore / impactScore.
      const rubrics = evalData.rubricScores || evalData.rubrics || {};
      const overall = evalData.overallScore ?? evalData.overall_score ?? 0;
      const payload = {
        overallScore: Number(overall) || 0,
        clarityScore: Number(rubrics.communication ?? rubrics.clarity ?? overall) || 0,
        technicalScore: Number(rubrics.technical ?? overall) || 0,
        impactScore: Number(rubrics.problemSolving ?? rubrics.impact ?? overall) || 0,
        summary: evalData.detailedSummary || evalData.summary || "",
        strengths: evalData.strengths || [],
        improvements: evalData.improvements || [],
        method: evalData.method || "ai",
      };

      return prisma.interviewEvaluation.upsert({
        where: { interviewId },
        update: payload,
        create: { interviewId, ...payload },
      });
    },
  },

  // Roadmaps
  roadmaps: {
    async getActiveByUser(userId: string) {
      // Roadmap.userId is @unique in the schema: a user has at most one
      // roadmap, so the previous `isActive` flag is no longer meaningful.
      return prisma.roadmap.findUnique({
        where: { userId },
        include: { milestones: { orderBy: { sortOrder: "asc" } } },
      });
    },
    async createWithMilestones(userId: string, data: any) {
      // One roadmap per user: regenerating replaces the existing milestone set
      // transactionally to guarantee atomicity and prevent orphaned state
      const milestones = (data.milestones || []).map((m: any, idx: number) => ({
        sortOrder: idx,
        week: m.week || m.weekNumber || idx + 1,
        title: m.title || `Milestone ${idx + 1}`,
        description: m.description || "",
        duration: m.duration || "",
        status: m.status || "todo",
        tasks: m.tasks || [],
      }));

      return prisma.$transaction(async (tx) => {
        const existing = await tx.roadmap.findUnique({ where: { userId } });
        if (existing) {
          await tx.roadmapMilestone.deleteMany({ where: { roadmapId: existing.id } });
        }

        return tx.roadmap.upsert({
          where: { userId },
          update: {
            targetRole: data.targetRole || "Software Engineer",
            source: data.source || "skill_gap",
            milestones: { create: milestones },
          },
          create: {
            userId,
            targetRole: data.targetRole || "Software Engineer",
            source: data.source || "skill_gap",
            milestones: { create: milestones },
          },
          include: { milestones: { orderBy: { sortOrder: "asc" } } },
        });
      });
    },
    // `completedAt` has no column in the schema. Scoped through the
    // roadmap.userId relation so a caller cannot update another user's
    // milestone by guessing/knowing its id -- updateMany's where clause
    // only matches rows the caller actually owns; a 0-count result means
    // "not found or not yours" without distinguishing the two to the caller.
    async updateMilestone(milestoneId: string, status: string, userId: string) {
      const result = await prisma.roadmapMilestone.updateMany({
        where: { id: milestoneId, roadmap: { userId } },
        data: { status },
      });
      if (result.count === 0) return null;
      return prisma.roadmapMilestone.findUnique({ where: { id: milestoneId } });
    },
  },

  // Learning
  learning: {
    async findById(id: string) {
      return prisma.learningResource.findUnique({
        where: { id },
      });
    },
    async listResources() {
      // `enrolled` has no column in the schema; ordering by title keeps the
      // listing deterministic until popularity data exists.
      return prisma.learningResource.findMany({
        orderBy: { title: "asc" },
      });
    },
    async getUserProgress(userId: string) {
      return prisma.learningProgress.findMany({
        where: { userId },
        include: { resource: true },
      });
    },
    async updateProgress(
      userId: string,
      resourceId: string,
      progress: number,
      options?: { completedLessonIds?: string[] }
    ) {
      const pct = Math.min(Math.max(Math.round(progress), 0), 100);
      const isCompleted = pct >= 100;
      const lessonIds = options?.completedLessonIds || [];

      return prisma.learningProgress.upsert({
        where: {
          userId_resourceId: {
            userId,
            resourceId,
          },
        },
        update: {
          progressPct: pct,
          completed: isCompleted,
          ...(options?.completedLessonIds ? { completedLessonIds: lessonIds } : {}),
        },
        create: {
          userId,
          resourceId,
          progressPct: pct,
          completed: isCompleted,
          completedLessonIds: lessonIds,
        },
      });
    },
    async recordQuizScore(userId: string, resourceId: string, quizScore: number) {
      return prisma.learningProgress.upsert({
        where: { userId_resourceId: { userId, resourceId } },
        update: { quizScore },
        create: { userId, resourceId, quizScore, completedLessonIds: [], progressPct: 0 },
      });
    },
  },

  // DSA Progress
  dsa: {
    async listByUser(userId: string) {
      // Accessor is `prisma.dsaProgress` (model DsaProgress). The previous
      // `prisma.dSAProgress` resolved to undefined and threw on every call.
      return prisma.dsaProgress.findMany({
        where: { userId },
        orderBy: { updatedAt: "desc" },
      });
    },
    async recordProblem(userId: string, problem: {
      topicSlug: string;
      problemSlug: string;
      status?: string;
      bookmarked?: boolean;
      notes?: string;
    }) {
      // Identity is the compound unique (userId, topicSlug, problemSlug).
      // `title`, `difficulty` and `timeSpentMs` have no column in the schema.
      return prisma.dsaProgress.upsert({
        where: {
          userId_topicSlug_problemSlug: {
            userId,
            topicSlug: problem.topicSlug,
            problemSlug: problem.problemSlug,
          },
        },
        update: {
          status: problem.status || "solved",
          notes: problem.notes ?? undefined,
          bookmarked: problem.bookmarked ?? undefined,
          attempts: { increment: 1 },
        },
        create: {
          userId,
          topicSlug: problem.topicSlug,
          problemSlug: problem.problemSlug,
          status: problem.status || "solved",
          bookmarked: problem.bookmarked ?? false,
          notes: problem.notes || "",
          attempts: 1,
        },
      });
    },
    async resetProgress(userId: string) {
      return prisma.dsaProgress.deleteMany({
        where: { userId },
      });
    },
  },

  // Notifications
  notifications: {
    async listByUser(userId: string) {
      return prisma.notification.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" },
        take: 20,
      });
    },
    async create(userId: string, data: { title: string; message: string; type?: string; link?: string; actionUrl?: string }) {
      // `link` is stored in the schema's `actionUrl` column. `type` is the
      // NotificationType enum; the previous "info" default was not a member of
      // that enum and would have been rejected, so it now defaults to "system".
      const allowedTypes = ["job_match", "interview", "milestone", "learning", "system", "application"];
      const type = data.type && allowedTypes.includes(data.type) ? data.type : "system";
      return prisma.notification.create({
        data: {
          userId,
          title: data.title,
          message: data.message,
          type: type as any,
          actionUrl: data.actionUrl || data.link || "",
        },
      });
    },
    // Route layer calls markAsRead / markAllAsRead; both were missing and threw
    // a TypeError. markAsRead is scoped by userId so a caller cannot mark
    // another user's notification as read.
    async markAsRead(id: string, userId: string) {
      return prisma.notification.updateMany({
        where: { id, userId },
        data: { read: true },
      });
    },
    async markAllAsRead(userId: string) {
      return prisma.notification.updateMany({
        where: { userId, read: false },
        data: { read: true },
      });
    },
  },

  // Analytics & Snapshots
  analytics: {
    async recordEvent(userId: string, eventType: string, category: string, metadata?: any) {
      // Schema stores the event name in `type` and everything else in a native
      // Json `payload`. `category` is folded into the payload so the analytics
      // dashboard can still group by it.
      return prisma.analyticsEvent.create({
        data: {
          userId,
          type: eventType,
          payload: { category, ...(metadata || {}) },
        },
      });
    },
    async getEvents(userId: string, limit = 100) {
      return prisma.analyticsEvent.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" },
        take: limit,
      });
    },
    async saveSnapshot(userId: string, data: {
      readinessScore: number;
      atsScore?: number;
      skillsCount: number;
      dsaSolvedCount: number;
      interviewScore?: number;
      activeApps: number;
      velocityScore?: number;
      metadata?: any;
    }) {
      // CareerSnapshot stores all figures in a single `metrics` Json column.
      // Enforce at most 1 snapshot per user per day: update if already taken today.
      const { metadata, ...metrics } = data;
      const startOfDay = new Date();
      startOfDay.setUTCHours(0, 0, 0, 0);

      const existingToday = await prisma.careerSnapshot.findFirst({
        where: {
          userId,
          createdAt: { gte: startOfDay },
        },
      });

      if (existingToday) {
        return prisma.careerSnapshot.update({
          where: { id: existingToday.id },
          data: {
            metrics: { ...metrics, ...(metadata || {}) },
          },
        });
      }

      return prisma.careerSnapshot.create({
        data: {
          userId,
          metrics: { ...metrics, ...(metadata || {}) },
        },
      });
    },
    async getSnapshots(userId: string) {
      return prisma.careerSnapshot.findMany({
        where: { userId },
        orderBy: { createdAt: "asc" },
        take: 30,
      });
    },
  },
};

export default db;
