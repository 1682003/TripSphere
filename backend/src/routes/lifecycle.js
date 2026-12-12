import { Router } from "express";
import { pool } from "../db.js";
import { z } from "zod";

const router = Router();

const credentials = z.object({
  bookingReference: z.string().trim().min(4).max(30),
  email: z.string().trim().email().max(255)
});

const cancelSchema = credentials.extend({
  reason: z.string().trim().max(500).optional()
});

const fail = (res, req, status, code, message) =>
  res.status(status).json({
    error: { code, message },
    requestId: req.requestId
  });

async function findOwnedReservation(queryable, id, bookingReference, email, lock = false) {
  const result = await queryable.query(
    `SELECT r.id, r.booking_reference, r.property_id,
            r.check_in, r.check_out, r.guests_count, r.rooms_count,
            r.currency, r.subtotal, r.taxes, r.total_amount, r.status,
            r.hold_id, g.full_name AS guest_name, g.email AS guest_email,
            p.name AS property_name, p.city AS property_city,
            rt.name AS room_name,
            pay.id AS payment_id, pay.amount AS payment_amount,
            pay.currency AS payment_currency, pay.status AS payment_status,
            pay.provider AS payment_provider
     FROM reservations r
     JOIN guests g ON g.id = r.guest_id
     JOIN properties p ON p.id = r.property_id
     JOIN room_types rt ON rt.id = r.room_type_id
     LEFT JOIN LATERAL (
       SELECT * FROM payment_transactions
       WHERE reservation_id = r.id
       ORDER BY created_at DESC LIMIT 1
     ) pay ON TRUE
     WHERE r.id = $1
       AND r.booking_reference = $2
       AND LOWER(g.email) = LOWER($3)
     ${lock ? "FOR UPDATE OF r" : ""}`,
    [id, bookingReference, email]
  );

  return result.rows[0] || null;
}

async function activePolicy(queryable, propertyId) {
  const result = await queryable.query(
    `SELECT id, name, rules
     FROM cancellation_policies
     WHERE is_active = TRUE
       AND (property_id = $1 OR property_id IS NULL)
     ORDER BY (property_id = $1) DESC
     LIMIT 1`,
    [propertyId]
  );

  return result.rows[0] || null;
}

// CANCEL RESERVATION
router.post("/reservations/:id/cancel", async (req, res, next) => {
  const parsed = cancelSchema.safeParse(req.body);

  if (!parsed.success) {
    return fail(res, req, 400, "VALIDATION_ERROR",
      "A valid booking reference and guest email are required.");
  }

  if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) {
    return fail(res, req, 400, "INVALID_RESERVATION_ID",
      "Reservation ID must be a UUID.");
  }

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const booking = await findOwnedReservation(
      client,
      req.params.id,
      parsed.data.bookingReference,
      parsed.data.email,
      true
    );

    if (!booking) {
      await client.query("ROLLBACK");
      return fail(res, req, 404, "BOOKING_NOT_FOUND",
        "No booking matched the supplied reservation ID and guest details.");
    }

    if (booking.status === "cancelled") {
      await client.query("COMMIT");
      return res.json({
        data: {
          reservationId: booking.id,
          status: "cancelled",
          alreadyCancelled: true
        },
        requestId: req.requestId
      });
    }

    if (!["pending", "confirmed"].includes(booking.status)) {
      await client.query("ROLLBACK");
      return fail(res, req, 409, "RESERVATION_NOT_CANCELLABLE",
        "This reservation status cannot be cancelled.");
    }

    let refundPercent = 0;

    if (booking.payment_status === "captured") {
      const policy = await activePolicy(client, booking.property_id);
      const configured = Number(policy?.rules?.refund_percent);

      if (
        !policy ||
        !Number.isFinite(configured) ||
        configured < 0 ||
        configured > 100
      ) {
        await client.query("ROLLBACK");
        return fail(res, req, 409, "POLICY_NOT_CONFIGURED",
          "A valid cancellation policy with refund_percent (0-100) is not configured. No changes were made.");
      }

      refundPercent = configured;
    }

    await client.query(
      `UPDATE reservations
       SET status = 'cancelled', updated_at = NOW()
       WHERE id = $1`,
      [booking.id]
    );

    if (booking.hold_id) {
      await client.query(
        `UPDATE inventory_holds
         SET status = 'released'
         WHERE id = $1 AND status = 'active'`,
        [booking.hold_id]
      );
    }

    await client.query(
      `INSERT INTO audit_logs
       (entity_type, entity_id, action, metadata, request_id)
       VALUES ('reservation', $1, 'reservation_cancelled', $2::jsonb, $3)`,
      [
        booking.id,
        JSON.stringify({
          reason: parsed.data.reason || "Guest requested cancellation",
          refundPercent,
          paymentStatus: booking.payment_status || "none"
        }),
        req.requestId
      ]
    );

    await client.query("COMMIT");

    return res.json({
      data: {
        reservationId: booking.id,
        bookingReference: booking.booking_reference,
        status: "cancelled",
        refundPercent,
        refundRequiresSeparateSandboxRequest:
          booking.payment_status === "captured"
      },
      requestId: req.requestId
    });
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    next(e);
  } finally {
    client.release();
  }
});

// SANDBOX REFUND — DOES NOT MOVE REAL MONEY
router.post("/reservations/:id/refund", async (req, res, next) => {
  const parsed = credentials.safeParse(req.body);

  if (!parsed.success) {
    return fail(res, req, 400, "VALIDATION_ERROR",
      "A valid booking reference and guest email are required.");
  }

  if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) {
    return fail(res, req, 400, "INVALID_RESERVATION_ID",
      "Reservation ID must be a UUID.");
  }

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const booking = await findOwnedReservation(
      client,
      req.params.id,
      parsed.data.bookingReference,
      parsed.data.email,
      true
    );

    if (!booking) {
      await client.query("ROLLBACK");
      return fail(res, req, 404, "BOOKING_NOT_FOUND",
        "Booking was not found.");
    }

    if (booking.status !== "cancelled") {
      await client.query("ROLLBACK");
      return fail(res, req, 409, "RESERVATION_NOT_CANCELLED",
        "A refund can only be requested for a cancelled reservation.");
    }

    if (!booking.payment_id || booking.payment_status !== "captured") {
      await client.query("ROLLBACK");
      return fail(res, req, 409, "CAPTURED_PAYMENT_NOT_FOUND",
        "No captured payment is available for refund.");
    }

    const existing = await client.query(
      `SELECT id, amount, status, provider_reference
       FROM refunds
       WHERE payment_id = $1
       ORDER BY created_at DESC
       LIMIT 1`,
      [booking.payment_id]
    );

    if (existing.rowCount) {
      await client.query("COMMIT");
      return res.json({
        data: {
          refund: existing.rows[0],
          idempotentReplay: true,
          sandbox: true
        },
        requestId: req.requestId
      });
    }

    const policy = await activePolicy(client, booking.property_id);
    const refundPercent = Number(policy?.rules?.refund_percent);

    if (
      !policy ||
      !Number.isFinite(refundPercent) ||
      refundPercent < 0 ||
      refundPercent > 100
    ) {
      await client.query("ROLLBACK");
      return fail(res, req, 409, "POLICY_NOT_CONFIGURED",
        "A valid cancellation policy with refund_percent (0-100) is not configured. No refund was created.");
    }

    const amount = (
      Number(booking.payment_amount) * refundPercent / 100
    ).toFixed(2);

    if (Number(amount) <= 0) {
      await client.query("COMMIT");
      return res.json({
        data: {
          reservationId: booking.id,
          refundAmount: "0.00",
          status: "not_refundable",
          refundPercent,
          sandbox: true
        },
        requestId: req.requestId
      });
    }

    const refund = await client.query(
      `INSERT INTO refunds
       (payment_id, amount, status, provider_reference, reason)
       VALUES ($1, $2, 'sandbox_processed', $3, $4)
       RETURNING id, payment_id, amount, status, provider_reference, created_at`,
      [
        booking.payment_id,
        amount,
        `sandbox-refund-${booking.payment_id}`,
        "Policy-based sandbox refund"
      ]
    );

    if (Number(amount) >= Number(booking.payment_amount)) {
      await client.query(
        `UPDATE payment_transactions
         SET status = 'refunded', updated_at = NOW()
         WHERE id = $1`,
        [booking.payment_id]
      );
    }

    await client.query(
      `INSERT INTO audit_logs
       (entity_type, entity_id, action, metadata, request_id)
       VALUES ('refund', $1, 'sandbox_refund_processed', $2::jsonb, $3)`,
      [
        refund.rows[0].id,
        JSON.stringify({
          reservationId: booking.id,
          refundPercent,
          amount,
          sandbox: true
        }),
        req.requestId
      ]
    );

    await client.query("COMMIT");

    return res.status(201).json({
      data: {
        refund: refund.rows[0],
        refundPercent,
        sandbox: true,
        realPaymentProviderUsed: false
      },
      requestId: req.requestId
    });
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    next(e);
  } finally {
    client.release();
  }
});

// GUEST ITINERARY
router.get("/reservations/:id/itinerary", async (req, res, next) => {
  const parsed = credentials.safeParse(req.query);

  if (!parsed.success) {
    return fail(res, req, 400, "VALIDATION_ERROR",
      "Provide bookingReference and guest email to retrieve an itinerary.");
  }

  if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) {
    return fail(res, req, 400, "INVALID_RESERVATION_ID",
      "Reservation ID must be a UUID.");
  }

  try {
    const booking = await findOwnedReservation(
      pool,
      req.params.id,
      parsed.data.bookingReference,
      parsed.data.email
    );

    if (!booking) {
      return fail(res, req, 404, "BOOKING_NOT_FOUND",
        "Booking was not found.");
    }

    return res.json({
      data: {
        reservationId: booking.id,
        bookingReference: booking.booking_reference,
        status: booking.status,
        property: {
          name: booking.property_name,
          city: booking.property_city
        },
        room: booking.room_name,
        stay: {
          checkIn: booking.check_in,
          checkOut: booking.check_out,
          nights: Math.round(
            (new Date(booking.check_out) - new Date(booking.check_in)) / 86400000
          )
        },
        travelers: booking.guests_count,
        rooms: booking.rooms_count,
        guest: {
          name: booking.guest_name,
          email: booking.guest_email
        },
        price: {
          subtotal: booking.subtotal,
          taxes: booking.taxes,
          total: booking.total_amount,
          currency: booking.currency
        },
        payment: booking.payment_id ? {
          provider: booking.payment_provider,
          status: booking.payment_status,
          currency: booking.payment_currency
        } : null
      },
      requestId: req.requestId
    });
  } catch (e) {
    next(e);
  }
});

export default router;