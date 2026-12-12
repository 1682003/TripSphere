import { Router } from "express";
import { z } from "zod";
import { pool } from "../db.js";
import { authenticate, requireRoles } from "./auth.js";
import {
  verifyPaymentSignature
} from "../integrations/payment.js";
import {
  mockGeocode
} from "../integrations/maps.js";
import {
  getInventorySnapshot
} from "../integrations/inventory.js";
import {
  enqueueEmail,
  dispatchMockEmailBatch
} from "../integrations/email.js";

const router = Router();

function toMinorUnits(value) {
  const raw = String(value).trim();

  if (!/^\d+(?:\.\d{1,2})?$/.test(raw)) {
    return null;
  }

  const [whole, fraction = ""] = raw.split(".");
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
}

function samePaymentEvent(existing, incoming) {
  const saved = existing.payload || {};

  return existing.event_type === incoming.eventType &&
    String(saved.reservationId) === String(incoming.reservationId) &&
    toMinorUnits(saved.amount) !== null &&
    toMinorUnits(saved.amount) === toMinorUnits(incoming.amount) &&
    String(saved.currency || "").toUpperCase() === incoming.currency.toUpperCase() &&
    String(saved.providerReference || "") === String(incoming.providerReference || "");
}

const callbackSchema = z.object({
  eventId: z.string().trim().min(8).max(120),
  eventType: z.enum(["payment.captured", "payment.failed"]),
  reservationId: z.string().uuid(),
  amount: z.union([z.string().trim().min(1).max(30), z.number().finite()]).refine((value) => { const minor = toMinorUnits(value); return minor !== null && minor > 0n; }),
  currency: z.string().trim().length(3),
  providerReference: z.string().trim().min(3).max(150).optional()
});

function fail(res, req, status, code, message) {
  return res.status(status).json({
    error: { code, message },
    requestId: req.requestId
  });
}

router.post("/integrations/payment/callback", async (req, res, next) => {
  const parsed = callbackSchema.safeParse(req.body);

  if (!parsed.success) {
    return fail(res, req, 400, "INVALID_PAYMENT_EVENT",
      "Payment callback payload is invalid.");
  }

  let signatureValid = false;

  try {
    signatureValid = verifyPaymentSignature(
      req.body,
      req.headers["x-tripsphere-signature"]
    );
  } catch {
    return fail(res, req, 503, "PAYMENT_WEBHOOK_NOT_CONFIGURED",
      "Payment callback verification is not configured.");
  }

  if (!signatureValid) {
    return fail(res, req, 401, "INVALID_PAYMENT_SIGNATURE",
      "Payment callback signature verification failed.");
  }

  const event = parsed.data;
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const eventInsert = await client.query(
      `INSERT INTO integration_events (
         provider, event_id, event_type, payload
       )
       VALUES ('sandbox', $1, $2, $3::jsonb)
       ON CONFLICT (provider, event_id) DO NOTHING
       RETURNING event_id`,
      [event.eventId, event.eventType, JSON.stringify(event)]
    );

    if (!eventInsert.rowCount) {
      const existingResult = await client.query(
        `SELECT event_type, payload
         FROM integration_events
         WHERE provider = 'sandbox' AND event_id = $1
         FOR UPDATE`,
        [event.eventId]
      );

      if (!existingResult.rowCount ||
          !samePaymentEvent(existingResult.rows[0], event)) {
        await client.query("ROLLBACK");

        return fail(res, req, 409, "PAYMENT_EVENT_ID_REUSED",
          "The provider event ID was already used with a different payload.");
      }

      await client.query("COMMIT");

      return res.json({
        data: {
          accepted: true,
          duplicate: true,
          eventId: event.eventId
        },
        requestId: req.requestId
      });
    }

    const reservationResult = await client.query(
      `SELECT *
       FROM reservations
       WHERE id = $1
       FOR UPDATE`,
      [event.reservationId]
    );

    if (!reservationResult.rowCount) {
      await client.query("ROLLBACK");
      return fail(res, req, 404, "RESERVATION_NOT_FOUND",
        "Reservation was not found.");
    }

    const reservation = reservationResult.rows[0];

    const paymentResult = await client.query(
      `SELECT *
       FROM payment_transactions
       WHERE reservation_id = $1
         AND provider = 'sandbox'
       ORDER BY created_at DESC
       LIMIT 1
       FOR UPDATE`,
      [reservation.id]
    );

    if (!paymentResult.rowCount) {
      await client.query("ROLLBACK");
      return fail(res, req, 404, "PAYMENT_NOT_FOUND",
        "Sandbox payment transaction was not found.");
    }

    const payment = paymentResult.rows[0];

    if (
      toMinorUnits(event.amount) === null ||
      toMinorUnits(payment.amount) === null ||
      toMinorUnits(event.amount) !== toMinorUnits(payment.amount) ||
      event.currency.toUpperCase() !== payment.currency.trim().toUpperCase()
    ) {
      await client.query("ROLLBACK");
      return fail(res, req, 409, "PAYMENT_AMOUNT_MISMATCH",
        "Callback amount or currency does not match the payment.");
    }

    if (payment.status === "captured" || reservation.status === "confirmed") {
      await client.query(
        `UPDATE integration_events
         SET processed_at = NOW()
         WHERE provider = 'sandbox' AND event_id = $1`,
        [event.eventId]
      );

      await client.query("COMMIT");

      return res.json({
        data: {
          accepted: true,
          alreadyProcessed: true,
          reservationStatus: reservation.status,
          paymentStatus: payment.status
        },
        requestId: req.requestId
      });
    }

    if (payment.status !== "pending" && payment.status !== "authorized") {
      await client.query("ROLLBACK");
      return fail(res, req, 409, "PAYMENT_STATE_CONFLICT",
        "Payment is not in a callback-compatible state.");
    }

    if (reservation.status !== "pending") {
      await client.query("ROLLBACK");
      return fail(res, req, 409, "RESERVATION_STATE_CONFLICT",
        "Reservation is not awaiting payment.");
    }

    if (event.eventType === "payment.failed") {
      await client.query(
        `UPDATE payment_transactions
         SET status = 'failed',
             provider_payload = provider_payload || $2::jsonb,
             updated_at = NOW()
         WHERE id = $1`,
        [payment.id, JSON.stringify({
          callbackEventId: event.eventId,
          callbackStatus: "failed"
        })]
      );

      await client.query(
        `UPDATE reservations
         SET status = 'failed', updated_at = NOW()
         WHERE id = $1`,
        [reservation.id]
      );

      await client.query(
        `UPDATE inventory_holds
         SET status = 'released'
         WHERE id = $1 AND status = 'active'`,
        [reservation.hold_id]
      );
    } else {
      const hold = await client.query(
        `UPDATE inventory_holds
         SET status = 'converted'
         WHERE id = $1
           AND status = 'active'
           AND expires_at > NOW()
         RETURNING id`,
        [reservation.hold_id]
      );

      if (!hold.rowCount) {
        await client.query(
          `UPDATE payment_transactions
           SET status = 'failed',
               provider_payload = provider_payload || $2::jsonb,
               updated_at = NOW()
           WHERE id = $1`,
          [payment.id, JSON.stringify({
            callbackEventId: event.eventId,
            reason: "hold_expired"
          })]
        );

        await client.query(
          `UPDATE reservations
           SET status = 'failed', updated_at = NOW()
           WHERE id = $1`,
          [reservation.id]
        );

        await client.query(
          `UPDATE inventory_holds
           SET status = 'expired'
           WHERE id = $1 AND status = 'active'`,
          [reservation.hold_id]
        );

        await client.query(
          `UPDATE integration_events
           SET processed_at = NOW()
           WHERE provider = 'sandbox' AND event_id = $1`,
          [event.eventId]
        );

        await client.query("COMMIT");

        return fail(res, req, 409, "HOLD_EXPIRED",
          "Payment callback received after inventory hold expiration.");
      }

      await client.query(
        `UPDATE payment_transactions
         SET status = 'captured',
             provider_reference = COALESCE(
               provider_reference,
               $2
             ),
             provider_payload = provider_payload || $3::jsonb,
             updated_at = NOW()
         WHERE id = $1`,
        [
          payment.id,
          event.providerReference || `SANDBOX-CALLBACK-${event.eventId}`,
          JSON.stringify({
            callbackEventId: event.eventId,
            callbackStatus: "captured",
            sandbox: true,
            realPayment: false
          })
        ]
      );

      await client.query(
        `UPDATE reservations
         SET status = 'confirmed', updated_at = NOW()
         WHERE id = $1`,
        [reservation.id]
      );

      const guestResult = await client.query(
        `SELECT email FROM guests WHERE id = $1`,
        [reservation.guest_id]
      );

      if (!guestResult.rowCount || !guestResult.rows[0].email) {
        await client.query("ROLLBACK");

        return fail(res, req, 409, "GUEST_EMAIL_UNAVAILABLE",
          "Reservation confirmation email cannot be queued.");
      }

      await enqueueEmail(client, {
        reservationId: reservation.id,
        recipient: guestResult.rows[0].email,
        subject: "TripSphere reservation payment confirmed",
        body: `Reservation ${reservation.booking_reference} has been confirmed by the sandbox payment callback. No real payment was collected.`
      });
    }

    await client.query(
      `UPDATE integration_events
       SET processed_at = NOW()
       WHERE provider = 'sandbox' AND event_id = $1`,
      [event.eventId]
    );

    await client.query(
      `INSERT INTO audit_logs (
         entity_type, entity_id, action, metadata, request_id
       )
       VALUES (
         'reservation', $1, 'payment_callback_processed', $2::jsonb, $3
       )`,
      [
        reservation.id,
        JSON.stringify({
          eventId: event.eventId,
          eventType: event.eventType,
          provider: "sandbox"
        }),
        req.requestId
      ]
    );

    await client.query("COMMIT");

    return res.json({
      data: {
        accepted: true,
        duplicate: false,
        eventId: event.eventId,
        reservationStatus: event.eventType === "payment.captured"
          ? "confirmed"
          : "failed",
        paymentStatus: event.eventType === "payment.captured"
          ? "captured"
          : "failed",
        sandbox: true
      },
      requestId: req.requestId
    });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    next(error);
  } finally {
    client.release();
  }
});

router.get("/integrations/maps/geocode", (req, res) => {
  try {
    const result = mockGeocode(req.query.q);

    return res.json({
      data: result,
      requestId: req.requestId
    });
  } catch {
    return fail(res, req, 400, "INVALID_LOCATION",
      "Provide a location between 2 and 120 characters.");
  }
});

router.get("/integrations/inventory/:roomTypeId", async (req, res, next) => {
  try {
    const result = await getInventorySnapshot(pool, {
      roomTypeId: req.params.roomTypeId,
      checkIn: req.query.checkIn,
      checkOut: req.query.checkOut,
      rooms: Number(req.query.rooms || 1)
    });

    return res.json({
      data: result,
      requestId: req.requestId
    });
  } catch (error) {
    if (error.code === "INVENTORY_VALIDATION_ERROR") {
      return fail(res, req, 400, error.code, error.message);
    }

    next(error);
  }
});

router.post(
  "/integrations/email/mock-dispatch",
  authenticate,
  requireRoles("platform_admin"),
  async (req, res, next) => {
  try {
    const result = await dispatchMockEmailBatch(pool, req.body?.limit);

    return res.json({
      data: result,
      requestId: req.requestId
    });
  } catch (error) {
    next(error);
  }
});

router.post(
  "/integrations/email/queue",
  authenticate,
  requireRoles("platform_admin"),
  async (req, res, next) => {
  const schema = z.object({
    recipient: z.string().email().max(255),
    subject: z.string().trim().min(1).max(200),
    body: z.string().trim().min(1).max(10000)
  });

  const parsed = schema.safeParse(req.body);

  if (!parsed.success) {
    return fail(res, req, 400, "INVALID_EMAIL_REQUEST",
      "Email recipient, subject or body is invalid.");
  }

  try {
    const result = await enqueueEmail(pool, parsed.data);

    return res.status(202).json({
      data: result,
      requestId: req.requestId
    });
  } catch (error) {
    next(error);
  }
});

export default router;
