-- PostgreSQL Row-Level Security (RLS) Multi-Tenant Isolation Layer
-- Run after initial Prisma migrations when enforcing database-level tenant boundaries.
-- Application transactions set: SELECT set_config('app.current_organization_id', '<org-uuid>', true);

DO $$
DECLARE
  tbl TEXT;
  tenant_tables TEXT[] := ARRAY[
    'branches',
    'users',
    'sessions',
    'audit_logs',
    'organization_subscriptions',
    'members',
    'member_notes',
    'member_activities',
    'membership_plans',
    'memberships',
    'membership_freezes',
    'membership_transfers',
    'invoices',
    'invoice_items',
    'invoice_sequences',
    'organization_tax_settings',
    'payments',
    'payment_allocations',
    'refunds',
    'attendance',
    'member_qr_credentials',
    'attendance_settings',
    'attendance_audit_logs',
    'leads',
    'lead_assignments',
    'follow_ups',
    'lead_activities',
    'lead_trials',
    'lead_score_history',
    'message_templates',
    'campaigns',
    'whatsapp_connections',
    'whatsapp_templates',
    'whatsapp_consents',
    'whatsapp_messages',
    'whatsapp_webhook_events',
    'automations',
    'automation_executions',
    'automation_logs',
    'scheduled_notifications',
    'background_job_records',
    'staff',
    'staff_activities',
    'trainers',
    'trainer_availabilities',
    'trainer_assignments',
    'exercises',
    'workout_plans',
    'workout_days',
    'workout_exercises',
    'workout_plan_assignments',
    'workout_progress',
    'diet_plans',
    'diet_meals',
    'diet_food_items',
    'diet_plan_assignments',
    'fitness_assessments',
    'classes',
    'class_sessions',
    'class_bookings',
    'class_attendances',
    'expenses',
    'inventory_products',
    'equipment',
    'notifications',
    'ai_conversations',
    'ai_messages',
    'ai_insights',
    'churn_risk_assessments',
    'revenue_forecasts',
    'ai_recommendations',
    'business_health_snapshots',
    'ai_usage_logs'
  ];
BEGIN
  FOREACH tbl IN ARRAY tenant_tables LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_policy ON %I;', tbl);
    EXECUTE format(
      'CREATE POLICY tenant_isolation_policy ON %I
         USING ("organizationId" = NULLIF(current_setting(''app.current_organization_id'', true), '''')::uuid)
         WITH CHECK ("organizationId" = NULLIF(current_setting(''app.current_organization_id'', true), '''')::uuid);',
      tbl
    );
  END LOOP;
END $$;
