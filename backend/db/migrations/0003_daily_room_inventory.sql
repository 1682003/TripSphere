-- TripSphere migration 0003: transactional daily room inventory.
-- Existing reservations and holds remain the source events.
-- room_inventory is maintained as the per-night availability ledger.

CREATE OR REPLACE FUNCTION tripsphere_refresh_room_inventory(
    p_room_type_id UUID,
    p_start DATE,
    p_end DATE
)
RETURNS VOID
LANGUAGE plpgsql
AS $$
DECLARE
    v_capacity INTEGER;
BEGIN
    IF p_room_type_id IS NULL OR p_start IS NULL OR p_end IS NULL OR p_end <= p_start THEN
        RETURN;
    END IF;

    PERFORM pg_advisory_xact_lock(hashtext(p_room_type_id::TEXT));

    SELECT total_rooms
    INTO v_capacity
    FROM room_types
    WHERE id = p_room_type_id;

    IF NOT FOUND THEN
        RETURN;
    END IF;

    INSERT INTO room_inventory (
        room_type_id,
        inventory_date,
        total_units,
        available_units,
        version,
        updated_at
    )
    SELECT
        p_room_type_id,
        n.stay_date,
        v_capacity,
        GREATEST(
            0,
            v_capacity
            - COALESCE((
                SELECT SUM(h.quantity)
                FROM inventory_holds h
                WHERE h.room_type_id = p_room_type_id
                  AND h.status = 'active'
                  AND h.expires_at > NOW()
                  AND h.check_in <= n.stay_date
                  AND h.check_out > n.stay_date
            ), 0)
            - COALESCE((
                SELECT SUM(r.rooms_count)
                FROM reservations r
                WHERE r.room_type_id = p_room_type_id
                  AND r.status IN ('confirmed', 'checked_in', 'completed')
                  AND r.check_in <= n.stay_date
                  AND r.check_out > n.stay_date
            ), 0)
        )::INTEGER,
        1,
        NOW()
    FROM generate_series(
        p_start::TIMESTAMP,
        (p_end - 1)::TIMESTAMP,
        INTERVAL '1 day'
    ) AS n(stay_date)
    ON CONFLICT (room_type_id, inventory_date)
    DO UPDATE SET
        total_units = EXCLUDED.total_units,
        available_units = EXCLUDED.available_units,
        version = room_inventory.version + 1,
        updated_at = NOW();
END;
$$;

CREATE OR REPLACE FUNCTION tripsphere_sync_hold_inventory()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        PERFORM tripsphere_refresh_room_inventory(
            OLD.room_type_id, OLD.check_in, OLD.check_out
        );
        RETURN OLD;
    END IF;

    IF TG_OP = 'UPDATE' THEN
        PERFORM tripsphere_refresh_room_inventory(
            OLD.room_type_id, OLD.check_in, OLD.check_out
        );
    END IF;

    PERFORM tripsphere_refresh_room_inventory(
        NEW.room_type_id, NEW.check_in, NEW.check_out
    );

    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION tripsphere_sync_reservation_inventory()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        PERFORM tripsphere_refresh_room_inventory(
            OLD.room_type_id, OLD.check_in, OLD.check_out
        );
        RETURN OLD;
    END IF;

    IF TG_OP = 'UPDATE' THEN
        PERFORM tripsphere_refresh_room_inventory(
            OLD.room_type_id, OLD.check_in, OLD.check_out
        );
    END IF;

    PERFORM tripsphere_refresh_room_inventory(
        NEW.room_type_id, NEW.check_in, NEW.check_out
    );

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_inventory_hold_sync ON inventory_holds;

CREATE TRIGGER trg_inventory_hold_sync
AFTER INSERT OR UPDATE OR DELETE ON inventory_holds
FOR EACH ROW
EXECUTE FUNCTION tripsphere_sync_hold_inventory();

DROP TRIGGER IF EXISTS trg_reservation_inventory_sync ON reservations;

CREATE TRIGGER trg_reservation_inventory_sync
AFTER INSERT OR UPDATE OR DELETE ON reservations
FOR EACH ROW
EXECUTE FUNCTION tripsphere_sync_reservation_inventory();

-- Backfill a rolling 365-day window and extend it for existing stays.
DO $$
DECLARE
    v_room RECORD;
    v_end DATE;
BEGIN
    FOR v_room IN
        SELECT id FROM room_types
    LOOP
        SELECT GREATEST(
            CURRENT_DATE + 365,
            COALESCE((
                SELECT MAX(stay_end)
                FROM (
                    SELECT check_out AS stay_end
                    FROM reservations
                    WHERE room_type_id = v_room.id

                    UNION ALL

                    SELECT check_out AS stay_end
                    FROM inventory_holds
                    WHERE room_type_id = v_room.id
                ) stays
            ), CURRENT_DATE + 365)
        )
        INTO v_end;

        PERFORM tripsphere_refresh_room_inventory(
            v_room.id,
            CURRENT_DATE,
            v_end
        );
    END LOOP;
END;
$$;

CREATE INDEX IF NOT EXISTS idx_room_inventory_date
ON room_inventory(inventory_date, room_type_id);