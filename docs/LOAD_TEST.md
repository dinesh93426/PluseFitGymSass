# Load Testing & Performance Targets (M13)

## Targets (Section 2.13 & Section 9)
- Member list (50k–100k members): **p95 < 300 ms**
- Member search (`q` by name/phone/code): **p95 < 200 ms**
- Concurrency target: **500 concurrent staff** / peak check-in bursts

## Indexes & Query Design Verified
- Composite B-tree indexes in `packages/db/prisma/schema.prisma`:
  - `members(account_id, branch_id, status)`
  - `members(account_id, phone)` (unique)
  - `members(account_id, member_code)` (unique)
  - `members(account_id, full_name)`
  - `memberships(account_id, branch_id, status, end_date)`
  - `attendances(account_id, member_id, check_in_at)` & `(account_id, branch_id, check_in_at)`
- Cursor pagination (`cursor + take: limit + 1`) avoids `OFFSET` degradation on 50k–100k+ tables.

## Running k6 Against Staging
```bash
k6 run -e API_URL=https://staging-api.fitledger.io/v1 -e BEARER_TOKEN=$TOKEN infra/load/k6-smoke.js
```

> **Note**: `k6` binary is not installed in the current Windows local environment; script and thresholds are committed in `infra/load/k6-smoke.js` for staging execution prior to production cutover.

