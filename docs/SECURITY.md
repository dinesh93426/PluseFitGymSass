# Security & Privacy Architecture

## 1. Multi-Tenant Isolation
- Every tenant-owned table includes `account_id`.
- Application layer enforces scoping via Prisma extension; PostgreSQL RLS (`app_current_account_id()`) serves as defense-in-depth.
- Automated cross-tenant isolation tests will run in CI starting in M1 and fail the build on any leak.

## 2. Authentication & Session Security
- Phone OTP (primary) with brute-force lockout (`maxAttempts = 5`, rate-limited per IP/phone) and optional email/password (Argon2id/scrypt).
- Short-lived JWT access tokens + rotating opaque/hashed refresh tokens stored in `sessions` with device metadata and instant revocation.
- Optional 2FA (TOTP) for Owner and Platform Admin roles.

## 3. Data Privacy (India DPDP Act & GCC Data Protection)
- **Explicit Consent**: `member_consents` logs purpose (`MARKETING`, `WHATSAPP`, `HEALTH_DATA`, `TERMS`), version, source, IP, and revocation timestamp.
- **Field-Level Encryption**: Sensitive ID proof numbers and medical notes are encrypted at rest before DB write using `FIELD_ENCRYPTION_KEY`.
- **Minimal PII in Logs**: Pino logger redacts `authorization`, `password`, `otp`, `token`, and raw phone/ID fields in production logs.
- **Data Subject Rights**: Self-serve / admin-triggered DPDP export and anonymization pipelines (implemented in M11/M13).

## 4. OWASP Top 10 Hardening
- Helmet security headers, strict CORS allowlists, `ValidationPipe` (`whitelist: true`, `forbidNonWhitelisted: true`), signed webhook HMAC verification, and parameterized Prisma queries.

