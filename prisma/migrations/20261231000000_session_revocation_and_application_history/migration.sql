ALTER TABLE "User"
ADD COLUMN "sessionVersion" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "LearningProgress"
ADD COLUMN "quizScore" INTEGER;

CREATE TABLE "ApplicationStatusHistory" (
  "id" TEXT NOT NULL,
  "applicationId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "status" "ApplicationStatus" NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ApplicationStatusHistory_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ApplicationStatusHistory_applicationId_createdAt_idx"
ON "ApplicationStatusHistory"("applicationId", "createdAt");

CREATE INDEX "ApplicationStatusHistory_userId_createdAt_idx"
ON "ApplicationStatusHistory"("userId", "createdAt");

ALTER TABLE "ApplicationStatusHistory"
ADD CONSTRAINT "ApplicationStatusHistory_applicationId_fkey"
FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ApplicationStatusHistory"
ADD CONSTRAINT "ApplicationStatusHistory_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "ApplicationStatusHistory" ("id", "applicationId", "userId", "status", "createdAt")
SELECT 'backfill_' || "id", "id", "userId", "status", "createdAt"
FROM "Application";
