BEGIN;

DO $$
DECLARE
    v_room UUID;
    v_start DATE;
    v_end DATE;
    v_before INTEGER;
    v_after INTEGER;
    v_hold UUID;
    v_reservation RECORD;
    v_res_before INTEGER;
    v_res_after INTEGER;
BEGIN
    -- TEST A: HOLD CREATION AND RELEASE
    SELECT room_type_id, inventory_date
    INTO v_room, v_start
    FROM room_inventory
    WHERE inventory_date >= CURRENT_DATE + 30
      AND available_units >= 1
    ORDER BY inventory_date
    LIMIT 1;

    IF v_room IS NULL THEN
        RAISE EXCEPTION 'TEST A FAILED: No available inventory date found.';
    END IF;

    v_end := v_start + 2;

    SELECT available_units
    INTO v_before
    FROM room_inventory
    WHERE room_type_id = v_room
      AND inventory_date = v_start;

    INSERT INTO inventory_holds (
        room_type_id,
        guest_id,
        check_in,
        check_out,
        quantity,
        status,
        expires_at,
        idempotency_key
    )
    VALUES (
        v_room,
        NULL,
        v_start,
        v_end,
        1,
        'active',
        NOW() + INTERVAL '15 minutes',
        'regression-' || gen_random_uuid()::TEXT
    )
    RETURNING id INTO v_hold;

    SELECT available_units
    INTO v_after
    FROM room_inventory
    WHERE room_type_id = v_room
      AND inventory_date = v_start;

    IF v_after <> v_before - 1 THEN
        RAISE EXCEPTION
            'TEST A FAILED: Hold did not decrement inventory. Before %, after %',
            v_before, v_after;
    END IF;

    UPDATE inventory_holds
    SET status = 'released'
    WHERE id = v_hold
      AND status = 'active';

    SELECT available_units
    INTO v_after
    FROM room_inventory
    WHERE room_type_id = v_room
      AND inventory_date = v_start;

    IF v_after <> v_before THEN
        RAISE EXCEPTION
            'TEST A FAILED: Released hold did not restore inventory. Expected %, got %',
            v_before, v_after;
    END IF;

    RAISE NOTICE 'PASS: Hold creation decrements and release restores inventory.';

    -- TEST B: CONFIRMED RESERVATION CANCELLATION
    SELECT
        id,
        room_type_id,
        check_in,
        check_out,
        rooms_count
    INTO v_reservation
    FROM reservations
    WHERE status = 'confirmed'
      AND check_in >= CURRENT_DATE
    ORDER BY check_in
    LIMIT 1;

    IF FOUND THEN
        SELECT available_units
        INTO v_res_before
        FROM room_inventory
        WHERE room_type_id = v_reservation.room_type_id
          AND inventory_date = v_reservation.check_in;

        UPDATE reservations
        SET status = 'cancelled',
            updated_at = NOW()
        WHERE id = v_reservation.id;

        SELECT available_units
        INTO v_res_after
        FROM room_inventory
        WHERE room_type_id = v_reservation.room_type_id
          AND inventory_date = v_reservation.check_in;

        IF v_res_after <> v_res_before + v_reservation.rooms_count THEN
            RAISE EXCEPTION
                'TEST B FAILED: Cancellation did not restore inventory. Before %, after %',
                v_res_before, v_res_after;
        END IF;

        RAISE NOTICE 'PASS: Confirmed reservation cancellation restores inventory.';
    ELSE
        RAISE NOTICE 'SKIP: No future confirmed reservation available for cancellation test.';
    END IF;
END;
$$;

ROLLBACK;