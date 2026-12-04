-- FitLedger PostgreSQL 16 Initialization
-- Sets up extensions and session context helpers for Row Level Security (RLS) defense in depth.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Helper function used by RLS policies (applied in M1 migration) to read current tenant id
-- safely without throwing when unset.
CREATE OR REPLACE FUNCTION app_current_account_id() RETURNS text AS $$
BEGIN
  RETURN NULLIF(current_setting('app.current_account_id', true), '');
END;
$$ LANGUAGE plpgsql STABLE;

