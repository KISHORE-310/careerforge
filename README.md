# CareerForge AI

CareerForge AI is a full-stack career toolkit MVP for resume feedback, job discovery, application tracking, learning progress, DSA practice, and AI-assisted interview preparation. Its scoring and market signals are advisory and depend on the available catalog and configured providers.

---

## Architecture & Technology Stack

The active application is a full-stack TypeScript application:

- **Backend Runtime**: Node.js 20+ with TypeScript and [Express](server.ts)
- **Frontend SPA**: React 19 + [Vite](vite.config.js) + Tailwind CSS v4 + Framer Motion + Lucide React + Recharts
- **Database & ORM**: PostgreSQL 16 managed via [Prisma ORM](prisma/schema.prisma) with typed repository pattern abstractions
- **AI Engine**: Google Gemini API via `@google/genai` (default: `gemini-2.5-flash`) for resume parsing, code feedback, career coach responses, application documents, and mock interviews. These features require a working provider key; the roadmap is rules-based.
- **Testing**: [Vitest](vitest.config.ts) + Supertest (50 automated tests across 5 test suites)
- **Security & Hardening**:
  - JWT access tokens validated against the user record and a session version; logout-all invalidates existing access and refresh tokens
  - Atomic refresh token rotation in database transactions (`prisma.$transaction`)
  - Bcrypt password hashing; data export explicitly scrubs `passwordHash`
  - Helmet security headers, CORS origin verification, and rate limiting
  - Protected runtime observability (`/metrics`) secured via `METRICS_TOKEN`

> [!NOTE]
> The `backend/` directory preserves an earlier Python FastAPI + MongoDB prototype for historical reference. The active production platform runs on Express + Prisma + React.

---

## Key Features

1. **ATS Resume Evaluation & Scoring**
   - High-throughput PDF text extraction and structured parsing.
   - PDF text extraction with a local heuristic parser when Gemini is unavailable.
   - Deterministic completeness rubric with actionable strengths, weaknesses, and structural recommendations. The rubric has not been validated against an external ATS benchmark.

2. **Unified Job Matching Engine**
   - Heuristic match scores compare stored job details with candidate skills and profile data.
   - Seeded listings are catalog examples. Jooble ingestion is optional and must be configured and scheduled for live updates.
   - Anonymous visitors receive clear `"Sign in to calculate"` prompts without fabricated placeholder scores.

3. **DSA Practice Tracker & AI Code Lab**
   - Curated problem sets across core interview patterns (Arrays & Two Pointers, Sliding Window, Monotonic Stack, Trees, Graphs, Dynamic Programming).
   - Server-side Gemini code feedback discussing time/space complexity, edge cases, and code quality. It does not execute or test submitted code.
   - Persisted candidate progress and mastery velocity tracking.

4. **Dynamic Career Roadmaps & Learning Hub**
   - Generates rules-based roadmaps from candidate roles and saved skills.
   - Seeded learning units with persisted lesson progress and server-graded assessments.

5. **Application Pipeline & Funnel Tracking**
   - Kanban-style pipeline tracking across application stages (*Wishlist*, *Applied*, *Screening*, *Interview*, *Offer*, *Rejected*).
   - Server-side skill alignment calculation and persisted status history.

6. **Interactive AI Mock Interviews**
   - Real-time technical interview simulator with role-specific questions and follow-ups.
   - Post-session multi-dimensional evaluations (technical depth, communication, problem-solving).

7. **Macro Market Intelligence**
   - Catalog-derived top-paying skill signals based on stored job salary and skill fields.
   - Market-wide trends, demand indices, and salary percentiles require an external data source and are not currently provided.

8. **Data Portability and Account Controls**
   - Authenticated JSON data export (`GET /api/settings/export`) omits password hashes.
   - Account deletion and session revocation controls. Legal compliance depends on deployment, retention, and operational practices beyond this codebase.

---

## Directory Structure

```text
careerforge/
├── start.ts                  # Runtime entrypoint — binds port, loads Vite (dev) or serves dist/ (prod)
├── server.ts                 # Express app factory — registers all routes and middleware (no port binding)
├── vite.config.js            # Vite configuration with Windows cache locking fix
├── vitest.config.ts          # Vitest test runner configuration
├── package.json              # Project dependencies, build, and test scripts
├── docker-compose.yml        # PostgreSQL 16 container definition
├── docs/                     # Architectural, audit, and planning documentation
│   ├── AUDIT.md              # Production readiness audit
│   ├── AUDIT_FINDINGS.md     # Security & correctness findings
│   ├── AUDIT_REMEDIATION_PLAN.md # Step-by-step remediation plan
│   └── IMPLEMENTATION_PLAN.md    # Multi-phase roadmap
├── prisma/
│   ├── schema.prisma         # Relational database schema
│   ├── migrations/           # Committed Prisma migration history
│   └── seed.ts               # Database seed script (jobs, companies, catalogs)
├── src/
│   ├── server/               # Modular Express backend
│   │   ├── routes/           # Domain API routers (auth, resume, jobs, dsa, coach, etc.)
│   │   ├── services/         # AIService (Gemini) and matching engine
│   │   ├── security.ts       # Helmet, CORS, and rate limiting middleware
│   │   ├── auth.ts           # JWT authentication and session validation
│   │   └── config.ts         # Environment validation
│   ├── db/                   # Prisma client singleton and repository abstraction
│   ├── pages/                # React pages (Dashboard, Resume, Jobs, DSA, Interviews, etc.)
│   ├── components/           # UI components, error boundaries, and Recharts charts
│   ├── hooks/                # Custom hooks (DSA progress, auth state)
│   └── services/api.js       # Client API client with auth handling
├── tests/                    # Automated test suites (54 tests)
│   ├── auth-api.test.ts      # Session validation, demo token rejection tests
│   ├── feature-routes.test.ts# Applications, DSA, Coach, Interviews API tests
│   ├── resume-score.test.ts  # ATS scoring rubric validation
│   ├── job-ingestion.test.ts # Job aggregator integration tests
│   └── frontend-api.test.js  # Frontend client contract tests
└── scripts/
    └── ingest-jobs.ts        # External job ingestion script
```

---

## Getting Started

### Prerequisites
- **Node.js**: v20.0.0 or higher
- **Docker**: Docker Desktop or Docker engine (for PostgreSQL)
- **Google Gemini API Key**: [Google AI Studio](https://aistudio.google.com/) (platform operates in fallback mode if omitted)

### 1. Environment Setup

Copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

Configure your variables in `.env`:

```env
# Database & Authentication
DATABASE_URL=postgresql://careerforge:careerforge@localhost:5432/careerforge
JWT_SECRET=replace-with-a-random-secret-of-at-least-32-bytes
PORT=3000
NODE_ENV=development

# Google Gemini AI Key
GEMINI_API_KEY=your_gemini_api_key_here
GEMINI_MODEL=gemini-2.5-flash

# Optional: Live Job Aggregator & Metrics
JOOBLE_API_KEY=
METRICS_TOKEN=internal_secret_metrics_token
```

Generate a production secret with `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`. Local development can omit it, which creates a temporary process-only key and logs users out after a server restart.

### 2. Start PostgreSQL Database

Launch the PostgreSQL container using Docker Compose:

```bash
docker compose up -d
```

### 3. Initialize Database & Seed Catalog

```bash
# Install Node dependencies
npm install

# Deploy committed migrations to database
npm run db:migrate

# Seed curated jobs, companies, DSA problems, and learning modules
npm run db:seed
```

### 4. Start Development Server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## Testing & Quality Assurance

The repository contains unit and API route tests. These do not replace browser end-to-end, accessibility, live-provider, or production database tests.

```bash
# Run the complete test suite (54 tests, 6 test suites)
npm test

# Run tests in watch mode during development
npm run test:watch

# Verify TypeScript compilation with zero errors
npm run typecheck

# Verify frontend and backend production build
npm run build
```

---

## Production Build & Launch

Read [the production release and recovery runbook](docs/PRODUCTION_RUNBOOK.md) before deploying. It covers secrets, database backup/restore, migration sequencing, health checks, and rollback constraints.

```bash
# 1. Build frontend (Vite) + server bundle (esbuild)
npm run build

# 2. Apply pending migrations to production database
npx prisma migrate deploy

# 3. Start production server (reads NODE_ENV, DATABASE_URL, JWT_SECRET, etc. from environment)
npm start

# 4. Smoke-test health endpoints
curl http://localhost:3000/health   # → { "status": "ok", "database": "connected" }
curl http://localhost:3000/ready    # → { "status": "ready" }

# 5. Verify /metrics is locked (should return 401 without token)
curl http://localhost:3000/metrics
# Authenticated access:
curl -H "Authorization: Bearer $METRICS_TOKEN" http://localhost:3000/metrics
```

> **Server architecture:** `start.ts` is the runtime entrypoint — it dynamically loads the Vite dev middleware in development and serves the pre-built `dist/` in production. `server.ts` is the pure Express app factory (no port binding) and is safe to import in tests without spawning Vite.

---

## Core API Reference

| Method | Endpoint | Description | Auth Required |
| :--- | :--- | :--- | :--- |
| `GET` | `/health`, `/api/health` | System and database health status | No |
| `GET` | `/ready`, `/api/ready` | Kubernetes/container readiness probe | No |
| `GET` | `/metrics`, `/api/metrics` | Process uptime, memory, and request counters | Token (`METRICS_TOKEN`) |
| `POST` | `/api/auth/signup` | Register new user account | No |
| `POST` | `/api/auth/login` | Authenticate user & issue JWT + refresh cookie | No |
| `POST` | `/api/auth/refresh` | Atomically rotate refresh token and issue new session | Cookie / Body |
| `GET` | `/api/auth/me` | Retrieve current authenticated user | Yes |
| `GET` | `/api/profile` | Retrieve candidate profile and preferences | Yes |
| `POST` | `/api/upload-resume` | Upload PDF resume for ATS parsing & scoring | Yes |
| `GET` | `/api/jobs` | Search & filter jobs with match scores | Optional |
| `GET` | `/api/jobs/:id` | Job details with skill fit analysis | Optional (null if anon) |
| `GET` | `/api/applications` | Retrieve user job application pipeline | Yes |
| `POST` | `/api/applications` | Track new job application | Yes |
| `GET` | `/api/dsa/catalog` | Curated DSA problem catalog | No |
| `GET` | `/api/dsa/progress` | Fetch DSA topic progress & solved status | Yes |
| `POST` | `/api/coding/review` | AI code review evaluating complexity & edge cases | Yes |
| `GET` | `/api/interviews` | List mock interview practice sessions | Yes |
| `POST` | `/api/interviews/start` | Start interactive AI interview session | Yes |
| `POST` | `/api/interviews/:id/complete` | Conclude interview and compute evaluation report | Yes |
| `GET` | `/api/roadmap` | Personalized 30/60/90-day career roadmap | Yes |
| `GET` | `/api/learning` | Curated learning modules and practice quizzes | Yes |
| `GET` | `/api/settings/export` | Export account data without password hashes | Yes |
| `GET` | `/api/market` | Market trends, skill premiums & salary distributions | No |

---

## License

MIT
