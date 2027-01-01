# Production release and recovery runbook

This runbook covers a deployment of the Node/Express application and PostgreSQL. Set the commands and secret names to match the selected host. Do not use the local `docker-compose.yml` credentials for a public deployment.

## Required deployment settings

Configure these in the host's secret manager or environment settings:

- `NODE_ENV=production`
- `DATABASE_URL` for the production PostgreSQL database, with TLS settings required by the provider
- `JWT_SECRET` containing at least 32 random bytes; keep it stable across replicas and restarts
- `PORT` if the host does not use the default `3000`
- `FRONTEND_URL` and `EXTRA_CORS_ORIGINS` for the exact browser origins that should be allowed
- `METRICS_TOKEN` if the protected metrics endpoint will be scraped
- `GEMINI_API_KEY` and `JOOBLE_API_KEY` only when those provider-backed features are enabled

Do not put production secrets in `.env`, source control, image build arguments, or CI logs. The app can start without optional provider keys, but the associated provider-backed features will be unavailable.

## Pre-release checks

1. Confirm the deploy commit and inspect its diff.
2. Run `npm ci`, `npm run typecheck`, `npm test`, and `npm run build` in CI.
3. Build the container from the same commit and scan the image with the organization's image scanner.
4. Confirm that a recent database backup exists and that a restore was tested in a separate database.
5. Confirm the database connection is reachable from the deployment and that `DATABASE_URL` targets the intended database.
6. Verify the proxy topology and configure Express `trust proxy` to match the host. Do not expose the app directly when trusting forwarded client IP headers from an untrusted network.
7. Review provider quotas and billing limits before enabling AI or job ingestion.

## Database backup and restore drill

Use the PostgreSQL provider's managed backup facility when available. For a manual logical backup from a trusted operator workstation:

```bash
pg_dump --format=custom --no-owner --file=careerforge-$(date -u +%Y%m%dT%H%M%SZ).dump "$DATABASE_URL"
```

Restore only into a separate, empty recovery database first:

```bash
pg_restore --no-owner --clean --if-exists --dbname="$RESTORE_DATABASE_URL" careerforge-backup.dump
```

After restore, check migration state with `npx prisma migrate status`, start an application instance against the restored database, and verify `/api/ready`, login, a user-scoped read, export, and account deletion using a disposable test account. Record the backup timestamp, restore duration, and any gaps. Never use the restore command against production as a routine release step.

## Release sequence

1. Take or verify a fresh pre-release backup.
2. Deploy the immutable image built from the reviewed commit.
3. Apply migrations once, from a controlled release job using the same commit and production `DATABASE_URL`:

   ```bash
   npx prisma migrate deploy
   ```

4. Start or roll out the application replicas. Do not run `prisma migrate dev` in production.
5. Check `/api/health` and `/api/ready`; readiness must report a connected database.
6. Check authenticated login, `/api/auth/me`, application listing, and data export using a disposable account. Check `/metrics` without a token returns 401 and with the configured token returns 200.
7. Review application logs and host metrics for startup errors, elevated 4xx/5xx rates, database pool saturation, memory pressure, and provider throttling.
8. Confirm scheduled job ingestion is configured separately and record its last successful sync. The app does not establish a production scheduler by itself.

## Rollback and incident response

- If the new image fails before migrations, route traffic back to the last known-good image and investigate.
- If a migration has already run, do not assume the previous image is compatible. Review the migration and deploy a forward-fix or a tested database restore plan. The current migration is additive, but production data restoration remains an operator decision.
- For suspected credential exposure, rotate provider keys and `JWT_SECRET`. A JWT secret change invalidates access tokens, but refresh tokens are random database-backed credentials; also revoke all refresh-token rows and increment every user's session version before reopening traffic. Communicate the forced re-login to users.
- For account-specific access concerns, use the authenticated logout-all control and verify the user's prior access token is rejected.
- Preserve request IDs and sanitized logs. Never attach raw resumes, provider prompts, tokens, or database URLs to incident tickets.

## Known release limitations

- No hosting target is defined in this repository, so host-specific proxy, TLS, autoscaling, alerting, secrets, and backup settings must be reviewed before launch.
- CI currently verifies typecheck, unit/API tests, build, and Docker image build. Browser E2E and accessibility automation are not configured.
- Provider contracts, quotas, and live job ingestion need credentials and an approved spend policy for a deployment smoke test.
- Resume extraction has a synthetic text-PDF regression test, but its heuristic parser is not validated against a representative layout benchmark and does not guarantee accurate section extraction.
