-- FitLedger M1 Migration: PostgreSQL Row Level Security (Defense-in-Depth),
-- Audit Log Immutability Trigger, and Nullable-Branch Partial Unique Indexes.

-- 1. Session-context helper for RLS
CREATE OR REPLACE FUNCTION app_current_account_id() RETURNS text AS $$
BEGIN
  RETURN NULLIF(current_setting('app.current_account_id', true), '');
END;
$$ LANGUAGE plpgsql STABLE;

-- 2. Partial unique indexes for global (branch_id IS NULL) settings and access rules
CREATE UNIQUE INDEX IF NOT EXISTS settings_account_global_unique
  ON "settings" ("account_id", "namespace")
  WHERE "branch_id" IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS access_rules_account_global_unique
  ON "access_rules" ("account_id")
  WHERE "branch_id" IS NULL;

-- 3. Immutable audit log enforcement (append-only)
CREATE OR REPLACE FUNCTION prevent_audit_log_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs are immutable and cannot be modified or deleted';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_audit_logs_immutable ON "audit_logs";
CREATE TRIGGER trg_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON "audit_logs"
  FOR EACH ROW
  EXECUTE FUNCTION prevent_audit_log_mutation();

-- 4. Enable & Force RLS on all tables containing `account_id`
DO $$
DECLARE
  tbl RECORD;
  global_read_tables text[] := ARRAY['exercises', 'food_items', 'announcements', 'feature_flags'];
BEGIN
  FOR tbl IN
    SELECT c.table_name
    FROM information_schema.columns c
    JOIN information_schema.tables t
      ON t.table_schema = c.table_schema AND t.table_name = c.table_name
    WHERE c.table_schema = 'public'
      AND t.table_type = 'BASE TABLE'
      AND c.column_name = 'account_id'
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl.table_name);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tbl.table_name);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_policy ON %I', tbl.table_name);
    EXECUTE format('DROP POLICY IF EXISTS tenant_read_policy ON %I', tbl.table_name);
    EXECUTE format('DROP POLICY IF EXISTS tenant_write_policy ON %I', tbl.table_name);

    IF tbl.table_name = ANY(global_read_tables) THEN
      EXECUTE format(
        'CREATE POLICY tenant_read_policy ON %I FOR SELECT USING (current_setting(''app.bypass_rls'', true) = ''on'' OR account_id IS NULL OR account_id = app_current_account_id())',
        tbl.table_name
      );
      EXECUTE format(
        'CREATE POLICY tenant_write_policy ON %I FOR ALL USING (current_setting(''app.bypass_rls'', true) = ''on'' OR account_id = app_current_account_id()) WITH CHECK (current_setting(''app.bypass_rls'', true) = ''on'' OR account_id = app_current_account_id())',
        tbl.table_name
      );
    ELSE
      EXECUTE format(
        'CREATE POLICY tenant_isolation_policy ON %I USING (current_setting(''app.bypass_rls'', true) = ''on'' OR account_id = app_current_account_id()) WITH CHECK (current_setting(''app.bypass_rls'', true) = ''on'' OR account_id = app_current_account_id())',
        tbl.table_name
      );
    END IF;
  END LOOP;
END $$;

