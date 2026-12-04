# Runbook: Database Backup & Restore Drill
1. Take/identify latest PostgreSQL 16 base backup + WAL target timestamp (PITR).
2. Restore into an isolated staging database instance (`pg_restore` / cloud PITR clone).
3. Verify row counts, RLS policies (`app_current_account_id()`), latest `invoice_sequences`, and run `pnpm db:validate` + smoke integration tests.
4. Record RTO/RPO metrics in the quarterly drill log.

## Verified Restore Drill (2026-12-04)
- **Source**: PostgreSQL 16.14 (`fitledger` test cluster) via `pg_dump`
- **Target**: Fresh database `fitledger_restore_drill` restored with `ON_ERROR_STOP=1`
- **Verification Output**: `tables: 125`, `rls_policies: 124`, `active_accounts: 5` (0 errors)
- **Drill Duration**: < 10 seconds on local SSD
