# Runbook: Database Backup & Restore Drill
1. Take/identify latest PostgreSQL 16 base backup + WAL target timestamp (PITR).
2. Restore into an isolated staging database instance (`pg_restore` / cloud PITR clone).
3. Verify row counts, RLS policies (`app_current_account_id()`), latest `invoice_sequences`, and run `pnpm db:validate` + smoke integration tests.
4. Record RTO/RPO metrics in the quarterly drill log.

