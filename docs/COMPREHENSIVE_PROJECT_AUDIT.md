# CareerForge AI — Comprehensive Project Audit

> This report preserves the initial audit findings for context. The follow-up remediation section records changes and the latest verification; initial-state findings and estimates below should be read as historical where superseded.

**Audit date:** 2026-12-31
**Repository inspected:** `C:\Users\meetg\OneDrive\Desktop\CareerForgeAI`
**Audit scope:** source inspection, automated checks, isolated database setup, and local API smoke checks. No source files were changed.

## Executive summary

CareerForge is a substantial MVP with a React/Vite frontend, Express API, Prisma/PostgreSQL persistence, a seeded job and learning catalog, and a Gemini integration layer. The production build and TypeScript check pass. All 45 automated tests pass when run with permission to bind local test ports. A separate, disposable PostgreSQL instance accepted the committed migration and seed, and a synthetic user completed signup, login, profile lookup, job listing, application creation, DSA progress update, roadmap retrieval, learning catalog retrieval, and data export.

That evidence establishes a functioning backend foundation, but not a fully working product. The resume upload journey was not exercised because the repository contains no PDF fixture. A real Gemini request and live job ingestion were not exercised, so AI quality and external-source behavior remain unverified. No browser-level end-to-end or visual accessibility review was performed. The visible market feature derives a small catalog signal, and the roadmap is explicitly rules-based; neither supports the README's broad “real-time” or AI-personalized claims.

**Overall functional completion estimate: 50%.** This is a weighted estimate of user-visible feature completion, persistence, integrations, QA, security, and production operations; it is not a count of files or screens. **Code implementation completion is approximately 68%** because most major routes and pages exist, even where key integration or verification work remains. **Production readiness is approximately 27%** because operational hardening, integration verification, and real-user testing are incomplete.

## Current working condition

**A local development app can run when PostgreSQL is available.** On this audit setup, `/health` returned `status: ok` and `database: connected` while the app used a disposable database. Signup and login returned a bearer token; subsequent protected API operations succeeded. The seeded job catalog returned records, and data export omitted `passwordHash`.

The first test invocation was blocked by the sandbox's `EACCES` error when Supertest tried to bind local ports. Rerunning the same suite with elevated local listener permission produced **45/45 passing tests across five files**. This was an environment restriction, not evidence of failing product tests.

The existing PostgreSQL container was left untouched. Migration and seed checks ran against a separate disposable PostgreSQL 16 container on port 5433. The app used that isolated DB on port 3317. A synthetic audit account was deleted after use. A real PDF upload, browser UI journey, Gemini generation/evaluation, and Jooble ingestion were not performed.

## Verification results

| Check | Result | Evidence / limit |
|---|---|---|
| TypeScript check (`npm run typecheck`) | PASS | `tsc -p tsconfig.server.json --noEmit`, exit 0 |
| Automated suite (`npm test`) | PASS | 5 files, 45 tests passed; elevated run allowed local test listeners |
| Production build (`npm run build`) | PASS | Prisma client generation, Vite production bundle, and esbuild server bundle completed |
| PostgreSQL startup | PASS | Disposable PostgreSQL 16 container, isolated port 5433 |
| Migration deploy | PASS | `20260906000000_initial_schema` applied to isolated DB |
| Seed | PASS | Development seed completed; catalog data was available |
| Local app startup and health | PASS | Dev server started on 3317; health reported connected DB |
| Signup, login, `/auth/me` | PASS | Synthetic account created and authenticated |
| Jobs query | PASS | Authenticated query returned two matching seeded records |
| Application creation | PASS | API returned success against isolated DB |
| DSA progress write | PASS | API returned success against isolated DB |
| Roadmap and learning reads | PASS | Roadmap had four milestones; one seeded learning resource returned |
| Account data export | PASS | Export returned data without a `passwordHash` field |
| Logout-all revocation | PARTIAL / SECURITY DEFECT | Endpoint succeeded, but the same access token still authenticated `/auth/me` afterward |
| Account deletion | PASS | Synthetic user deletion succeeded; the former token was then rejected because its user no longer existed |
| PDF upload and parse | NOT VERIFIED | No PDF file exists in the repository; no generated fixture was used |
| AI code review, coach, interview, resume AI | NOT VERIFIED | No live provider request made; configured credentials alone do not prove provider access or output quality |
| Live job ingestion | NOT VERIFIED | No provider request made; seeded catalog was used |
| Browser / responsive / accessibility pass | NOT VERIFIED | Reviewed source only; no browser journey or assistive-technology test |

## Feature-by-feature status

| Feature | Status | Frontend | Backend / database | AI or external service | Test result and problems |
|---|---|---|---|---|---|
| Authentication and user management | **PARTIALLY WORKING** | Signup/login flows and protected pages are present. | Signup, login, current user, refresh-token storage/rotation, and account-scoped records are implemented. Signup/login/me were exercised. | N/A | Core signup/login works. Refresh and ordinary logout were not exercised. `logout-all` does not invalidate already-issued 15-minute access tokens; verified in the smoke run. |
| Resume intelligence | **PARTIALLY WORKING** | Resume editor and upload UI exist. | PDF upload uses memory storage, a 5 MB cap, parsing, version persistence, and deterministic scoring. | Local text extraction/heuristics are used without Gemini; Gemini enhancement exists in code. | No PDF journey was run. Local parser leaves experience, education, projects, and certifications empty; skill extraction is a fixed keyword list. Score is a rubric, not validated against an ATS benchmark. |
| Job matching | **PARTIALLY WORKING** | Listing, text filtering, match controls, and job detail views exist. | Seeded jobs persist; matching uses candidate profile, skills, resume, and job features. Job catalog query worked. | Jooble ingestion is implemented behind a key; no live fetch was made. | Static seed records can be stale. Match score is a heuristic, not a measured prediction. External freshness and provider error behavior are unverified. |
| DSA practice and code review | **PARTIALLY WORKING** | Curated catalog, topic pages, progress UI, and review action exist. | Progress is user-scoped and persisted; DSA write was exercised. | Code review calls Gemini and is not an execution sandbox. | Progress write works. AI review not exercised. `/api/dsa/problems` uses a separate hard-coded three-problem fallback, while `/catalog` exposes a different curated catalog. Review output cannot establish that submitted code passes tests. |
| Career roadmap and learning | **PARTIALLY WORKING** | Roadmap and learning pages are present. | Roadmap milestones and learning progress persist; roadmap and catalog reads worked. | Roadmap generation is rules-based (`rules_based_skill_gap`), not AI. Learning content is seeded/static. | Learning progress update and quiz evaluation were not exercised. Progress route accepts client-provided percentage/lesson state; quiz correctness is not independently evaluated in the inspected API. |
| Application tracking | **PARTIALLY WORKING** | Application pipeline and add/update UI exist. | Create/list/update/delete routes are user-scoped; create worked. Status updates emit analytics events. | AI document generation route exists. | Update/delete and refresh persistence were not exercised. The schema has no durable per-application activity-history model; analytics events are the only status history. AI document generation unverified. |
| AI mock interviews | **NOT VERIFIED** | Interview session and answer UI exists, including browser speech APIs. | Session/message/evaluation persistence and ownership checks are implemented. | Question/follow-up/evaluation calls use Gemini. | No live interview session or evaluation was run. Cannot verify response quality, provider failures, or end-to-end completion. |
| Market intelligence | **PARTIALLY WORKING** | Market dashboard exists. | API computes top-paying skill signals from stored job salary/skills. | No market-data provider or history-backed trend integration. | The code intentionally returns null for demand index and growth. Market-wide salary distributions/trends are not provided; seeded or small catalog data is not real-time market intelligence. |
| Privacy and account settings | **PARTIALLY WORKING** | Settings and export UI exist. | Settings routes, JSON export, account deletion, refresh-token revocation are implemented. Export and deletion worked on the synthetic account. | N/A | Export strips password hash. Access tokens survive logout-all until expiry. No tested UI confirmation/deletion flow, retention policy, or export completeness review. |

## Completion estimates

The estimates use a 0–100 scale for the state observed on the audit date. “Implementation” reflects present code breadth; “functional” discounts absent, heuristic, or unverified user outcomes. Overall functional completion weights frontend 15%, backend 15%, database 10%, AI 15%, core features 20%, QA 10%, security 10%, and deployment 5%.

| Area | Code implementation | Functional / verified completion | Basis |
|---|---:|---:|---|
| Frontend | 75% | 55% | Pages and API client cover major paths; no browser E2E, visual, responsive, or accessibility verification |
| Backend | 78% | 70% | Broad route coverage and smoke-tested core operations; provider and several lifecycle paths unverified |
| Database | 82% | 75% | Schema, migration, seed, and representative persistence work; history, lifecycle, and production operations need work |
| AI integrations | 60% | 25% | Gemini service and route calls exist; no live output, quality, timeout, or failure-path verification |
| Core features | 68% | 50% | Main domains exist, several are static/rules-based and multiple flows remain unverified |
| Testing and QA | 65% | 45% | 45 automated tests pass; no browser E2E, PDF fixture run, accessibility test, or live integration test |
| Security | 60% | 35% | Helmet, validation, rate limits, hashed passwords/tokens; revocation gap and other deployment risks remain |
| Deployment / production readiness | 45% | 30% | Dockerfile and CI exist; no verified deployed environment, monitoring/alerting, backup/restore, or release runbook |
| **Overall** | **~68% implementation** | **~50% functional** | Weighted functional estimate above; not a file-count score |

## Bugs, drawbacks, and security findings

Severity describes realistic risk in a deployed environment. These are source-based findings unless explicitly marked as runtime-verified.

| Severity | Finding and location | Impact | Recommended fix |
|---|---|---|---|
| **HIGH** | Logout-all revokes refresh records only; `src/server/routes/auth.routes.ts:207-209`, while access JWT verification in `src/server/auth.ts:42-67` has no revocation lookup. **Runtime verified:** same access token remained accepted after logout-all. | A stolen or cached access token remains usable for up to 15 minutes after a user asks to revoke every session. | Add a user/session token version or `jti` denylist checked during authentication, or shorten/rotate access credentials with a revocation mechanism. Add a regression test asserting the old token fails immediately. |
| **HIGH** | Predictable development JWT fallback in `src/server/config.ts:23-30`. Production refuses a missing secret, but any publicly reachable non-production deployment accepts the known fallback. | If a preview or misconfigured deployment runs with non-production mode, attackers can forge access tokens. | Require an explicit secret for every remotely reachable environment; reserve a local-only generated secret and fail closed in shared environments. |
| **MEDIUM** | Route-level AI catches return provider `error.message` in `src/server/routes/coach.routes.ts:37-43, 67-73`, and similar handlers in interviews, DSA, resume, and applications. | Provider/network exceptions can expose implementation detail or unstable upstream text to clients. | Map provider errors to stable public codes/messages; log a request ID and sanitized upstream detail server-side. |
| **MEDIUM** | AI prompt boundary relies mainly on control-character stripping/truncation in `src/server/security.ts:165-177`; code, resume, and user text are sent to model prompts in `src/server/services/ai.service.ts`. | User-controlled content can influence model instructions or produce unsafe/unreliable recommendations; sanitization is not prompt-injection protection. | Treat uploaded/user text as untrusted quoted data, constrain output schemas, validate model output, and add prompt-injection and malformed-output tests. |
| **MEDIUM** | Resume parser is heuristic in `src/server/routes/resume.routes.ts:26-50`; local fallback intentionally returns empty experience/education/projects/certifications. | A resume may be scored as incomplete or have inaccurate extracted identity/skills, misleading users about ATS fit. | Add parser fixtures across layouts, extraction confidence, editable review before save, and score calibration against a documented benchmark. |
| **MEDIUM** | AI calls do not show a shared timeout/retry/circuit-breaker policy in the inspected service paths; `src/server/services/ai.service.ts`. | Slow/hung upstream calls can tie up request workers; provider throttling can make user workflows fail. | Add bounded timeouts, cancellation, retry only for safe transient errors, quota observability, and stable fallback UX. |
| **MEDIUM** | `app.set("trust proxy", 1)` in `server.ts:40` assumes a single trusted proxy. | In deployments with a different proxy chain or direct public access, client IP attribution and IP-based rate limiting may be inaccurate or spoofable. | Configure trusted proxy CIDRs/count for the actual hosting topology and test forwarded-header behavior. |
| **LOW** | Duplicate DSA catalogs: curated `src/data/dsa/index.js` via `/catalog` versus three-item `DEFAULT_DSA_PROBLEMS` in `src/server/routes/dsa.routes.ts:16-65`. | Clients using different endpoints see inconsistent catalogs and progress slugs. | Use one catalog source and test route/UI contract consistency. |
| **LOW** | Dependency declaration uses `"@google/genai": "*"` in `package.json`. | Clean installs can resolve a future incompatible provider SDK version; reproducibility relies on the lockfile staying aligned. | Pin a supported range and update through reviewed dependency changes. |
| **LOW** | Market endpoint computes from internal jobs and returns null trend fields in `src/server/routes/jobs.routes.ts:164-230`. | The dashboard can imply broader labor-market insight than its small internal sample supports. | Label catalog-derived estimates clearly or integrate a licensed, documented source with update timestamps and historical snapshots. |

No SQL injection finding was confirmed in the inspected Prisma query paths; Prisma parameterization is used. User ownership is generally enforced through user-scoped repositories and interview ownership checks. The test suite has explicit cross-user application/interview cases, and all tests passed. This does not replace a full penetration test. PDF upload is memory-backed and capped at 5 MB; magic bytes are checked, but malformed and adversarial PDFs were not tested.

## UI/UX and product quality

- The app has broad page coverage and reusable loading/error/empty panels. The jobs page exposes type/match filters and reports errors; this is a useful foundation.
- Product labels overstate the evidence in places: “verified tech positions,” “real-time” market benchmarking, and “AI-personalized” roadmap language are not supported by the current catalog-derived/rules-based implementations.
- No browser run was performed, so visual consistency, keyboard navigation, screen-reader behavior, mobile layout, and actual empty/error states remain unverified.
- DSA review is presented as code review but is not a sandboxed compiler/test runner. The UX should state that model feedback is advisory and separate it from correctness verdicts.
- Learning progress accepts client-supplied completion percentages; the UI should not represent that as validated quiz mastery until server-side answer evaluation exists.
- Interview voice input relies on browser speech recognition availability and only has a fallback alert; support and permission behavior should be tested across target browsers.
- Job freshness is based on `fetchedAt`; seeded listings can appear current even though that timestamp may reflect seed/import time rather than employer posting time. The UI should expose source and freshness plainly.

## Technical debt and missing functionality

- There are two ATS/scoring implementations (`server/services/ats.ts`, `server/services/scoring.ts`, and `src/server/lib/resume.ts`); the active route imports the latter. Consolidate or document intentional differences.
- The older Python/FastAPI prototype remains under `backend/` with a separate configuration and tests. README says it is historical, but no archived boundary or maintenance policy prevents confusion.
- Activity history is stored as general analytics events rather than a typed application status timeline. Several dashboards derive “activity” from update/create timestamps, which can count the same record repeatedly over time.
- Market data lacks an external source and historical snapshots. Job refresh and expiry need scheduled production operation and monitoring.
- Learning quiz payloads are stored, but an evaluation endpoint that validates answers was not found in the inspected learning router.
- Export and account deletion exist, but retention, backup erasure, deletion observability, and access-token revocation semantics need an explicit privacy design.
- CI runs typecheck, tests, build, and Docker build, which is a positive baseline. It does not run browser E2E, migration/seed checks, accessibility checks, or live-provider contract tests.

## Production-readiness assessment

**Not production-ready.** The app has a sound MVP skeleton and verified local core APIs, but important operations and trust claims need more work. Before a real public launch, resolve session revocation, eliminate shared-environment weak secret defaults, test malformed uploads and provider failures, establish migration/backup/restore procedures, verify scheduled job ingestion, add browser E2E and accessibility coverage, and make AI/market/score limitations visible to users.

## Prioritized pending tasks

Effort is a rough engineering estimate for one experienced developer, excluding provider procurement and external review.

| Priority | Exact issue | Why it matters | Likely files / modules | Expected outcome | Dependencies | Effort |
|---|---|---|---|---|---|---:|
| **P0** | Make logout-all invalidate current access JWTs immediately. | Runtime check proved revoked session bearer token still works. | `src/server/auth.ts`, `src/server/routes/auth.routes.ts`, auth tests, schema if session version is persisted | Old tokens fail after revocation; regression test covers current and other sessions. | Choose revocation model | 1–2 days |
| **P0** | Require strong secrets in all remotely accessible environments. | Known dev fallback can sign valid JWTs if preview/staging is misconfigured. | `src/server/config.ts`, deployment environment, startup checks | Shared environments fail closed without secret; local setup remains documented. | Identify deployment environments | 0.5–1 day |
| **P0** | Verify real resume upload and extraction on representative PDFs. | Core resume feature was not exercised; heuristic fallback can misparse sections. | `src/server/routes/resume.routes.ts`, `src/server/lib/resume.ts`, resume tests | Fixture-backed tests cover text PDFs, layouts, invalid/malformed files, persistence, and score stability. | Add legally safe synthetic fixtures | 2–4 days |
| **P0** | Add browser E2E coverage for signup through major workflows. | API success does not prove a new user can navigate and complete the product. | `tests/`, CI workflow, frontend routes/pages | Automated browser flow tests registration, session persistence, application tracking, DSA, resume, interview failure/success UX. | Select browser test runner | 3–5 days |
| **P1** | Verify and harden Gemini integration behavior. | AI features were not exercised; model output and quota/error behavior remain unknown. | `src/server/services/ai.service.ts`, AI routes, schemas, tests | Validated output contracts, bounded timeouts, stable errors, prompt-injection tests, provider contract smoke test. | Provider account/key and budget policy | 3–6 days |
| **P1** | Validate live job ingestion, freshness, and lifecycle. | Current browse path can rely on a small seeded catalog; ingestion was not tested. | `src/server/services/job-ingestion.ts`, `scripts/ingest-jobs.ts`, job routes, CI/ops | Verified source sync, deduplication, expiry, timestamps, source labels, monitoring and a scheduled runbook. | Provider credentials/terms and scheduler | 2–4 days |
| **P1** | Implement server-validated learning quiz evaluation. | Current progress can be set by client percentage and quiz score. | `src/server/routes/learning.routes.ts`, Prisma learning models, frontend learning page | Server checks submitted answers and persists validated quiz outcome and lesson progress. | Define quiz answer schema/scoring | 2–4 days |
| **P1** | Add durable application status history and verify CRUD persistence. | Current analytics events are not a typed, queryable application timeline; update/delete not smoke-tested. | `prisma/schema.prisma`, migration, `applications.routes.ts`, repositories, UI | Users can audit each status transition; update/delete and cross-user authorization have E2E coverage. | Migration plan | 2–3 days |
| **P1** | Establish production operations: backups, restore drill, migrations, monitoring, and incident runbook. | Docker and CI builds do not establish data recovery or live service health. | Docker/deployment config, CI, docs, hosting environment | Reproducible deploy and restore with health alerts, secret management, migration gating, and rollback steps. | Hosting target and database provider | 4–7 days |
| **P1** | Add rate-limit and proxy behavior tests for deployment topology. | Current one-hop proxy trust must match actual hosting or IP throttling may be wrong. | `server.ts`, `src/server/security.ts`, CI/tests | Verified trusted proxy configuration and meaningful per-IP/per-user throttles. | Hosting proxy topology | 1–2 days |
| **P2** | Unify DSA catalog and scoring implementations. | Duplicate catalogs and ATS logic risk inconsistent user results. | DSA data/routes and ATS modules | One source of truth with contract and rubric tests. | Decide canonical implementations | 2–3 days |
| **P2** | Add transparent freshness and data provenance to jobs/market screens. | Seed/catalog data should not read as verified live market intelligence. | `src/server/routes/jobs.routes.ts`, `src/pages/Jobs.jsx`, `src/pages/MarketIntelligence.jsx` | Source, last sync, sample size, and limits are visible; unsupported trend claims removed. | Job source decision | 1–3 days |
| **P2** | Complete responsive/accessibility review and fix findings. | Source review cannot establish keyboard, contrast, screen-reader, or mobile behavior. | All `src/pages`, shared components, CSS, CI | Keyboard and screen-reader paths, responsive breakpoints, labels/focus/errors pass a documented audit. | Browser/device matrix | 3–6 days |
| **P3** | Define archival/maintenance policy for Python prototype and historical docs. | Parallel stacks and stale audit claims confuse contributors. | `backend/`, `README.md`, `docs/` | Historical code is clearly archived or removed in a separately authorized cleanup; docs match current behavior. | Product decision | 0.5–1 day |

## Final verdict

1. **Is CareerForge currently working? — PARTIALLY.** The local server, database connection, build, and several core authenticated API flows worked in isolation.
2. **Can a new user register and use its main features successfully? — PARTIALLY.** Registration/login and several persisted APIs were verified; a full browser journey and resume/AI journeys were not.
3. **Which features are genuinely functional? — PARTIALLY VERIFIED.** Signup/login/current-user lookup, seeded job listing, application creation, DSA progress write, roadmap/learning reads, data export, and account deletion worked against the isolated database. Automated auth/feature route suites passed.
4. **Which features are only partially implemented? — PARTIALLY.** Resume parsing/scoring, job freshness/matching, DSA review, roadmap/learning, application timeline, and market intelligence each lack validation, completeness, or live-source evidence described above.
5. **Which features are broken or missing? — PARTIALLY / NOT VERIFIED.** `logout-all` does not immediately revoke access tokens (verified defect). No server-validated quiz evaluation was found. Live AI and provider-backed job ingestion remain unverified.
6. **Is it suitable to showcase on a resume? — YES, with honest framing.** It is a substantial full-stack MVP with a real schema, routes, test suite, CI, and working local flows. Avoid claiming validated ATS accuracy, real-time market data, or production-grade session revocation.
7. **Is it ready for a real-world demonstration? — PARTIALLY.** A local demo of core flows is viable with database and seed setup; avoid promising PDF/AI outcomes until those paths are exercised and make provider limitations clear.
8. **Is it production-ready? — NO.** Session revocation, deployment secrets, integration validation, operational recovery, and browser/accessibility QA remain.
9. **What are the 10 most important remaining tasks?** The ten P0/P1 rows above: immediate token revocation; strong shared-environment secrets; PDF fixtures and parser validation; browser E2E; Gemini hardening; live job ingestion verification; server-side quiz scoring; application history and CRUD verification; production operations/restore; proxy and rate-limit validation.
10. **Approximately how much development effort is required? — About 3–6 weeks for one experienced full-stack engineer** to complete the P0/P1 work and a focused production-readiness pass. A broader product-quality effort including accessibility, market data sourcing, and UX refinement could take longer.

## Follow-up remediation completed

After the initial audit, the following code changes were made and verified:

- Added `User.sessionVersion` and included it in signed access tokens. Logout-all now transactionally removes refresh tokens and increments the version. The former access token was rejected immediately in an isolated live API check.
- Added a migration for session versions, persisted learning quiz scores, and application status history. Existing application rows receive a backfilled initial status entry.
- Added transactional application status history writes for creation and status changes; API responses and data exports include that history. A live create → update → list check returned two history entries.
- Moved quiz grading to the server, removed answer keys from the learning catalog response, validated lesson IDs, and derived completion percentage from persisted resource lessons. Seed data now includes an assessment. A live quiz request was graded and persisted.
- Replaced the known development JWT fallback with a cryptographically random ephemeral local key when no secret is configured. Production still requires a configured secret and now rejects secrets shorter than 32 bytes.
- Added a 30-second Gemini HTTP timeout and disabled nested SDK retries so the service's bounded retry logic controls attempts. AI provider errors returned to clients are now generic; logs omit raw provider messages and candidate content.
- Pinned `@google/genai` to the tested `^2.19.0` range.
- Set the supported Node engine to 20+, moved the Tailwind Vite plugin to development dependencies, updated esbuild, and pinned `qs` to a patched version. `npm audit fix` removed the critical Vite/proxy advisories and several high-severity transitive advisories. **The lockfile audit still reports four high advisories in Prisma 6 CLI/config transitive packages**; the production Docker image removes Prisma CLI/config and their helper packages after generating the client. A Prisma major upgrade remains a separate, compatibility-sensitive task.
- Hardened the Docker image to install scripts serially, omit development dependencies, run as the non-root `node` user, remove build-only Prisma CLI packages, and exclude historical/development folders from the build context.
- Added regression tests for immediate token revocation, quiz answer hiding/grading, progress validation, status history API shape, and ownership-aware deletion.

**Follow-up verification:** `npm test` passed 54/54 tests across six files; `npm run typecheck` and `npm run build` passed. The Docker image built successfully; it runs as UID 1000, loads Prisma Client without the Prisma CLI, and the production-mode container returned `health: ok`, `database: connected`, and `ready: ready` against a fresh disposable PostgreSQL instance. Both migrations and seed succeeded there. Live synthetic API checks confirmed token revocation, quiz answer hiding and grading, and application history persistence. Disposable databases and containers were removed afterward.

Added `tests/resume-upload.test.ts` with a generated synthetic text PDF through the actual authenticated upload route, plus malformed and non-PDF cases. Added [the production release and recovery runbook](PRODUCTION_RUNBOOK.md) for deployment settings, backup/restore drills, migration order, health checks, rollback constraints, and incident handling.

## Follow-up after release-readiness request

- Created and validated a custom-format PostgreSQL backup at `.data/careerforge-pre-migration-20270101.dump` (85,906 bytes). Restored it to a separate database, checked the restored user and migration tables, and removed only the temporary restore-drill database.
- Applied `20261231000000_session_revocation_and_application_history` to the configured local `careerforge` database. The committed migration is now applied there; production-host migration state is still unknown.
- Verified Gemini with one minimal generation request (HTTP 200).
- Diagnosed Jooble's first request (HTTP 403): the integration searched India through the US `jooble.org` API endpoint. Changed the integration to the India-specific `in.jooble.org` endpoint and updated setup guidance. A live India endpoint check returned HTTP 200 and 30 results. The application ingestion script then migrated an isolated database and imported 50 listings; that disposable database was removed. Added a regression test for the regional endpoint and persisted ingestion wiring.
- Current checks: 54/54 automated tests passed, typecheck passed, and production build passed. Rebuilt the production Docker image with the Jooble fix and started it against the migrated local database; `/api/ready` returned `{"status":"ready"}`. The configured hosting target remains unspecified, so its TLS, proxy, alerts, secrets, production database, and deployment pipeline could not be checked.

Remaining release blockers include parser evaluation against representative resume layouts, browser-level E2E and accessibility coverage, and deployment-specific proxy, monitoring, backup/restore, and release-runbook execution on the actual host. Gemini and Jooble connectivity were verified here, but deployment-host credentials and provider behavior in that host remain unverified. No production deployment was attempted.
