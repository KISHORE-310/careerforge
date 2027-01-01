# Feature verification status

Checked 2027-01-01 against the local repository, the existing Vitest suite, and a disposable local browser/database session. This is a verification snapshot, not a claim that every possible input, browser, provider, or production deployment was tested.

## Results

| Feature | Status | Evidence and limits |
| --- | --- | --- |
| Signup and onboarding | **Core flow passed** | Created a disposable account in the UI and completed all four onboarding steps. Profile/skills persisted and appeared on the dashboard. Short-screen layout issue fixed in this pass; needs a repeat browser check at 100% zoom. |
| Login, sessions, logout-all | **API tested** | Auth tests cover signed sessions, missing/legacy tokens, metrics auth, and immediate access-token revocation after logout-all. Full login/logout browser journey not repeated in this pass. |
| Dashboard and readiness | **Smoke checked; estimate limitations** | Dashboard loaded with the newly onboarded profile. Readiness is a product estimate derived from available profile/activity data, not real-time calibration. |
| Jobs and matching | **API tested; page smoke checked** | Seeded/provider listings loaded; ingestion normalization and India Jooble endpoint are covered by tests and were live checked previously. Listing availability and freshness depend on provider sync. Match scores are estimates, not verified hiring outcomes. |
| Application tracking | **API tested** | Tests cover listing, creation, validation, status history, deletion, and cross-user ownership checks. Full Kanban/browser CRUD journey not repeated. |
| Resume upload and scoring | **API tested; parser remains limited** | Synthetic text PDF, malformed PDF, non-PDF rejection, and score behavior have tests. Representative multi-column/scan-heavy resumes, extraction quality, and OCR remain unverified. UI upload limit now matches the 5 MB server cap. |
| Learning and assessments | **API tested** | Tests verify answer keys are hidden, fabricated lesson IDs rejected, and server-side assessment grading persisted. Browser quiz journey not repeated. |
| DSA tracker and code review | **API tested** | Tests cover catalog, progress read/write/reset, authenticated code review, and invalid/empty submissions. External coding-platform sync is not verified. |
| Interviews | **API tested** | Tests cover session list, start, ownership, messages, evaluation, and persisted outcome. Live provider-dependent interview UX was not re-run end to end here. |
| Career coach | **API tested** | Tests cover profile-context chat, empty input rejection, and authentication. Live provider response quality is not established by route tests. |
| Skills and roadmap | **Partially checked** | Pages/routes exist; recommendation and profile behavior are not covered by a complete browser journey. “Market percentile” claims were removed because no licensed benchmark source is connected. |
| Market intelligence | **Honest unavailable state** | UI explicitly reports salary benchmarks and market trends unavailable without a verified data provider. |
| Companies, profile, settings, application AI | **Not fully verified** | Routes/screens exist, but there is no full feature-specific browser test suite for all controls, persistence, failure states, and accessibility. |
| Export, privacy, account deletion | **Partial API coverage** | Data export and account deletion were smoke-checked in the prior audit; deletion ownership and settings contracts have automated coverage. Cross-browser downloads and all privacy edge cases remain unverified. |
| Hosting, TLS, proxy, alerts, production provider credentials | **Not verified** | No production hosting target was provided. Local readiness does not establish deployed behavior. |

## Automated checks run for this snapshot

- `npm test`: **54/54 passed**, across 6 test files.
- `npm run typecheck`: passed.
- `npm run build`: passed; Vite generated the production client and esbuild generated the server bundle.
- `git diff --check`: passed (Git only printed a line-ending normalization notice for `src/pages/Skills.jsx`).

## Remaining work, in priority order

1. Add browser E2E coverage for signup/login, onboarding at mobile and desktop sizes, resume upload/review, job-to-application flow, learning quiz, DSA, interview, settings, and error/empty states.
2. Run keyboard, screen-reader, contrast, and responsive checks across every page. The onboarding choice buttons now expose `aria-pressed`; this is not a complete accessibility audit.
3. Evaluate resume extraction against a consented fixture set that includes multi-column, uncommon fonts, and scanned PDFs; decide whether OCR is in scope.
4. Verify provider availability, rate limits, freshness, and failure UX from the actual deployment network. Job ingestion requires a scheduled production run and operational monitoring.
5. Complete the host-specific deployment, secrets, proxy/rate-limit, alerting, backup/restore, and rollback checks in `PRODUCTION_RUNBOOK.md`.
6. Resolve or accept the remaining Prisma CLI/transitive dependency advisories through a tested dependency upgrade plan.

