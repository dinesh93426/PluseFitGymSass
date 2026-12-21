Act as a Senior Backend Engineer and DevOps Engineer.

I have completed a full production readiness audit of my VYQORA SaaS application.

The audit identified several critical issues.

Your task is to fix these issues without rebuilding or redesigning the application.

PROJECT: d:\GYM SAS

PHASE 1 – BACKEND STARTUP FIX

Inspect backend/package.json and backend/tsconfig.json.

Current problem:
TypeScript generates dist/src/server.js, but the start script references dist/server.js.

Fix:
- Correct the main entry.
- Correct the production start command.
- Verify the production build.
- Verify the generated server file exists.
- Ensure Prisma migrations run correctly before server startup.

PHASE 2 – DATABASE MIGRATION

Inspect the existing migration:

20261221100000_email_delivery_log_member_dedupe

Verify that these columns exist in the live database:

- memberId
- membershipId
- dedupeKey

Check migration history before applying anything.

IMPORTANT:
- Never drop production tables.
- Never delete customer data.
- Never use prisma db push to overwrite production schema.
- Take a database backup before applying migrations.
- Check for migration conflicts.
- Apply migrations only after confirming the correct production database connection.

PHASE 3 – EMAIL SYSTEM

Current situation:
- Resend is integrated.
- Custom domain is not available.
- Render Free blocks outbound SMTP.
- Gmail SMTP therefore cannot be used from the current Render Free backend.

Requirements:
- Keep Resend integration.
- Inspect alternative HTTPS email API providers.
- Identify providers that support the required sender verification without purchasing a domain, if available.
- Do not assume Gmail SMTP works on Render Free.
- Keep email provider configuration modular.
- Preserve existing renewal templates and delivery logs.
- Do not report successful email delivery without actual provider confirmation.

PHASE 4 – RENDER CONFIGURATION

Inspect render.yaml.

Check:
- EMAIL_PROVIDER
- RESEND_API_KEY
- RESEND_FROM_EMAIL
- REDIS_URL
- NODE_ENV
- JWT_ACCESS_SECRET
- JWT_REFRESH_SECRET
- ENCRYPTION_KEY

Ensure API and worker services have the required environment variables.

Do not expose credentials.

PHASE 5 – REDIS AND WORKERS

Verify:
- BullMQ configuration.
- Automation worker.
- WhatsApp worker.
- Redis connection.
- Worker health.
- Job retry handling.
- Duplicate job prevention.

Prepare the correct deployment instructions for Render.

PHASE 6 – PRODUCTION SECURITY

Verify:
- NODE_ENV=production.
- COOKIE_SECURE=true.
- COOKIE_SAME_SITE=none.
- Strong JWT secrets.
- Encryption key.
- CORS configuration.
- Authentication.
- Multi-tenant isolation.

Do not weaken existing security.

PHASE 7 – FINAL TESTING

Run:
- Backend TypeScript compilation.
- Frontend TypeScript compilation.
- Production build.
- Email integration tests.
- API tests where possible.
- Prisma migration checks.

Do not claim tests passed unless executed.

IMPORTANT EXECUTION RULES:

1. Do not rebuild the project.
2. Do not change the existing UI.
3. Do not delete existing features.
4. Do not modify unrelated modules.
5. Do not overwrite production data.
6. Do not automatically deploy changes.
7. Ask for confirmation before destructive operations or production database changes.

FINAL OUTPUT:

Generate a report containing:
- Bugs fixed.
- Files modified.
- Database changes.
- Tests executed.
- Tests passed.
- Tests failed.
- Render configuration required.
- Manual actions required.
- Remaining production blockers.

Work carefully and prioritize data safety.