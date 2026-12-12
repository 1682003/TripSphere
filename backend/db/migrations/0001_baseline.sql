-- TripSphere existing database baseline.
-- This migration adopts the already-created schema without recreating it.
-- It refuses to mark the baseline as applied if the expected schema is absent.

DO $$
DECLARE
    actual_table_count INTEGER;
BEGIN
    SELECT COUNT(*)::INTEGER
    INTO actual_table_count
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_type = 'BASE TABLE'
      AND table_name <> 'schema_migrations';

    IF actual_table_count <> 13 THEN
        RAISE EXCEPTION
            'Baseline refused: expected 13 existing application tables, found %.',
            actual_table_count;
    END IF;

    IF to_regclass('public.properties') IS NULL
       OR to_regclass('public.room_types') IS NULL
       OR to_regclass('public.room_inventory') IS NULL
       OR to_regclass('public.rate_plans') IS NULL
       OR to_regclass('public.reservations') IS NULL
       OR to_regclass('public.inventory_holds') IS NULL
       OR to_regclass('public.payment_transactions') IS NULL
       OR to_regclass('public.cancellation_policies') IS NULL
       OR to_regclass('public.guests') IS NULL
       OR to_regclass('public.refunds') IS NULL
       OR to_regclass('public.audit_logs') IS NULL
       OR to_regclass('public.notifications') IS NULL
       OR to_regclass('public.users') IS NULL THEN
        RAISE EXCEPTION
            'Baseline refused: one or more required TripSphere tables are missing.';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'room_inventory'
          AND column_name = 'inventory_date'
          AND data_type = 'date'
    ) THEN
        RAISE EXCEPTION
            'Baseline refused: room_inventory.inventory_date is missing or has the wrong type.';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'reservations'
          AND column_name = 'rate_plan_id'
    ) THEN
        RAISE EXCEPTION
            'Baseline refused: reservations.rate_plan_id is missing.';
    END IF;

    RAISE NOTICE
        'TripSphere baseline preflight passed: % application tables verified.',
        actual_table_count;
END
$$;