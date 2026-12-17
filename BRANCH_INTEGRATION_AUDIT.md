# Branch Integration Audit

## Root Cause

The branch API and Prisma model were already present, but the branch creation UI only performed an optimistic Zustand upsert. It did not reliably refresh the authoritative accessible-branch list after creation, so the visible list could diverge from PostgreSQL. The branch save and status flows now refresh the authenticated branch list and re-hydrate tenant data after the API confirms success.

The backend test runner was also blocked in this workspace by an invalid `AI_MAX_RETRIES` environment value (`2-bbn`). It has been corrected to `2`.

## Database Models Changed

- Existing `Branch` model was retained; no duplicate branch model was created.
- Branch codes remain unique by `(organizationId, code)`.
- Added composite index: `(organizationId, deletedAt, status)`.
- Existing business models continue to use `organizationId` and branch relationships where present.

## Prisma Migrations

- Added `0022_branch_archival_index`.
- Existing branch rows are not modified or deleted.
- Soft archival is implemented with `deletedAt` and `status = INACTIVE`.

## APIs Created or Modified

- `POST /api/v1/branches`: derives organization from authenticated context and creates persisted branch.
- `GET /api/v1/branches/accessible`: returns only branches authorized for the authenticated user.
- `PATCH /api/v1/branches/:branchId`: updates authorized branch fields.
- `DELETE /api/v1/branches/:branchId?confirm=true`: safely archives an empty branch after dependency checks.
- Frontend branch save/status flows now refresh server state before showing success.

## Branch-wise Modules

The existing Prisma and API modules use organization and branch scoping for members, memberships, plans, payments, invoices, attendance, staff, trainers, expenses, CRM, WhatsApp, classes, fitness records, and analytics. Frontend branch selectors pass the selected branch and rehydrate tenant data.

Organization-wide concepts such as gym owner accounts, subscriptions, organization settings, integrations, and shared templates remain organization-scoped.

## Storage

No private object-storage provider was integrated in this change. The current repository does not contain an upload provider implementation or private upload credential configuration. The intended prefix is:
`fitboat/organizations/{organizationId}/branches/{branchId}/{category}/`.

## Permission Implementation

Backend authentication derives organization and branch assignments from the verified JWT user record. Branch access is enforced with `requireBranchAccess`; cross-organization and unauthorized branch requests are rejected.

## Data Migration Results

- No existing customer rows were deleted or automatically reassigned.
- Existing branch records remain unchanged.
- The new archival index is non-destructive.
- Records without a confirmed branch relationship are not randomly assigned.

## Automated Test Results

- Backend TypeScript type-check passes.
- Frontend Next.js production build passes.
- Backend integration suite now starts, but the database-backed tests cannot complete because the configured Neon PostgreSQL host is unreachable from this environment.
- Prisma migration deployment was attempted and failed with `P1001` (`Can't reach database server`) rather than by an application or migration error.

## Remaining Configuration Requirements

- Set valid cloud PostgreSQL `DATABASE_URL` and `DIRECT_URL`.
- Set valid production JWT and encryption secrets.
- Configure a storage provider and credentials only if private file uploads are needed.
- Run `npx prisma migrate deploy` in the backend deployment environment.
