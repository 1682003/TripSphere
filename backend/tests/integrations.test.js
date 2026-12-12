import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { pool } from "../src/db.js";

import {
  createPaymentSignature,
  verifyPaymentSignature
} from "../src/integrations/payment.js";

import {
  normalizeLocation,
  mockGeocode
} from "../src/integrations/maps.js";

import {
  validateInventoryQuery
} from "../src/integrations/inventory.js";

const BASE = process.env.TEST_API_URL || "http://127.0.0.1:14011";
const secret = process.env.PAYMENT_WEBHOOK_SECRET;

async function findStay() {
  const candidates = await pool.query(
    `SELECT ri.room_type_id, ri.inventory_date, rt.property_id
     FROM room_inventory ri
     JOIN room_types rt ON rt.id = ri.room_type_id
     JOIN properties p ON p.id = rt.property_id
     WHERE ri.available_units > 0
       AND rt.is_active = TRUE
       AND p.is_active = TRUE
       AND ri.inventory_date >= CURRENT_DATE + 35
     ORDER BY ri.inventory_date, ri.room_type_id
     LIMIT 100`
  );

  for (const candidate of candidates.rows) {
    const raw = candidate.inventory_date;
    const checkIn = raw instanceof Date
      ? raw.toISOString().slice(0, 10)
      : String(raw).slice(0, 10);

    const checkoutDate = new Date(`${checkIn}T00:00:00.000Z`);
    checkoutDate.setUTCDate(checkoutDate.getUTCDate() + 1);
    const checkOut = checkoutDate.toISOString().slice(0, 10);

    const secondNight = await pool.query(
      `SELECT available_units
       FROM room_inventory
       WHERE room_type_id = $1 AND inventory_date = $2::date`,
      [candidate.room_type_id, checkOut]
    );

    if (secondNight.rowCount && Number(secondNight.rows[0].available_units) > 0) {
      return {
        roomTypeId: candidate.room_type_id,
        propertyId: candidate.property_id,
        checkIn,
        checkOut
      };
    }
  }

  throw new Error("No suitable future inventory was found for A08 callback tests.");
}

async function createPendingReservation(label) {
  const stay = await findStay();
  const unique = randomUUID();

  const response = await fetch(`${BASE}/api/v1/reservations`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Idempotency-Key": randomUUID()
    },
    body: JSON.stringify({
      propertyId: stay.propertyId,
      roomTypeId: stay.roomTypeId,
      checkIn: stay.checkIn,
      checkOut: stay.checkOut,
      guests: 1,
      rooms: 1,
      guest: {
        fullName: `A08 ${label}`,
        email: `a08-${unique}@example.test`,
        phone: "+919999999999"
      }
    })
  });

  const body = await response.json();

  assert.equal(response.status, 201, JSON.stringify(body));

  const reservationId = body.data.id;

  const result = await pool.query(
    `SELECT r.id, r.status, r.hold_id, r.booking_reference,
            pt.amount, pt.currency, pt.status AS payment_status,
            pt.id AS payment_id
     FROM reservations r
     JOIN payment_transactions pt
       ON pt.reservation_id = r.id AND pt.provider = 'sandbox'
     WHERE r.id = $1
     ORDER BY pt.created_at DESC
     LIMIT 1`,
    [reservationId]
  );

  assert.equal(result.rowCount, 1);
  assert.equal(result.rows[0].status, "pending");
  assert.ok(result.rows[0].hold_id);

  return result.rows[0];
}

async function callback(payload, signatureOverride) {
  const signature = signatureOverride ??
    createPaymentSignature(payload, secret);

  const response = await fetch(`${BASE}/api/v1/integrations/payment/callback`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-TripSphere-Signature": signature
    },
    body: JSON.stringify(payload)
  });

  let body = {};
  try {
    body = await response.json();
  } catch {}

  return { response, body };
}

test("A08 payment signature deterministic and verified", () => {
  const payload = {
    eventId: "event-12345678",
    eventType: "payment.captured"
  };

  const signature = createPaymentSignature(payload, secret);

  assert.equal(signature, createPaymentSignature(payload, secret));
  assert.equal(verifyPaymentSignature(payload, signature, secret), true);
});

test("A08 payment signature rejects changed, malformed and missing signatures", () => {
  const payload = {
    eventId: "event-12345678",
    eventType: "payment.captured"
  };

  const signature = createPaymentSignature(payload, secret);

  assert.equal(verifyPaymentSignature({
    ...payload,
    eventType: "payment.failed"
  }, signature, secret), false);

  assert.equal(verifyPaymentSignature(payload, "invalid", secret), false);
  assert.equal(verifyPaymentSignature(payload, undefined, secret), false);
});

test("A08 geocoder normalizes known locations and does not invent coordinates", () => {
  assert.equal(normalizeLocation("  New   Delhi  "), "New Delhi");
  assert.throws(() => normalizeLocation(" "), RangeError);

  const known = mockGeocode("Indore");
  assert.equal(known.mode, "mock");
  assert.equal(known.matched, true);
  assert.equal(known.result.city, "Indore");

  const unknown = mockGeocode("Unknown Destination XYZ");
  assert.equal(unknown.matched, false);
  assert.equal(unknown.result, null);
});

test("A08 inventory validation rejects invalid IDs, dates and room quantities", () => {
  const valid = {
    roomTypeId: "123e4567-e89b-42d3-a456-426614174000",
    checkIn: "2027-01-10",
    checkOut: "2027-01-13",
    rooms: 2
  };

  assert.equal(validateInventoryQuery(valid).success, true);
  assert.equal(validateInventoryQuery({ ...valid, roomTypeId: "bad" }).success, false);
  assert.equal(validateInventoryQuery({ ...valid, checkIn: "2027-02-31" }).success, false);
  assert.equal(validateInventoryQuery({ ...valid, checkOut: "2027-01-01" }).success, false);
  assert.equal(validateInventoryQuery({ ...valid, rooms: 99 }).success, false);
});

test("A08 callback rejects invalid payload, invalid signature, missing reservation and amount mismatch", async () => {
  const invalid = await callback({
    eventId: "invalid-event-123",
    eventType: "not-a-real-event",
    reservationId: randomUUID(),
    amount: "1.00",
    currency: "INR"
  });

  assert.equal(invalid.response.status, 400);

  const reservation = await createPendingReservation("negative-callback");
  const eventId = `a08-invalid-${randomUUID()}`;

  const payload = {
    eventId,
    eventType: "payment.captured",
    reservationId: reservation.id,
    amount: String(reservation.amount),
    currency: reservation.currency.trim()
  };

  const badSignature = await callback(payload, "bad-signature");
  assert.equal(badSignature.response.status, 401);

  const missing = await callback({
    ...payload,
    eventId: `a08-missing-${randomUUID()}`,
    reservationId: randomUUID()
  });

  assert.equal(missing.response.status, 404);

  const mismatch = await callback({
    ...payload,
    eventId: `a08-mismatch-${randomUUID()}`,
    amount: "999999.99"
  });

  assert.equal(mismatch.response.status, 409);
  assert.equal(mismatch.body.error.code, "PAYMENT_AMOUNT_MISMATCH");

  const unchanged = await pool.query(
    `SELECT status FROM reservations WHERE id = $1`,
    [reservation.id]
  );

  assert.equal(unchanged.rows[0].status, "pending");
});

test("A08 captured callback confirms reservation, converts hold and is idempotent", async () => {
  const reservation = await createPendingReservation("captured-callback");

  const payload = {
    eventId: `a08-captured-${randomUUID()}`,
    eventType: "payment.captured",
    reservationId: reservation.id,
    amount: String(reservation.amount),
    currency: reservation.currency.trim(),
    providerReference: `A08-${randomUUID()}`
  };

  const first = await callback(payload);

  assert.equal(first.response.status, 200);
  assert.equal(first.body.data.accepted, true);
  assert.equal(first.body.data.reservationStatus, "confirmed");

  const state = await pool.query(
    `SELECT r.status AS reservation_status,
            pt.status AS payment_status,
            ih.status AS hold_status,
            ie.processed_at,
            (SELECT COUNT(*)::int FROM notifications n
             WHERE n.reservation_id = r.id AND n.channel = 'email') AS email_count
     FROM reservations r
     JOIN payment_transactions pt ON pt.reservation_id = r.id
     JOIN inventory_holds ih ON ih.id = r.hold_id
     JOIN integration_events ie
       ON ie.provider = 'sandbox' AND ie.event_id = $2
     WHERE r.id = $1
     ORDER BY pt.created_at DESC
     LIMIT 1`,
    [reservation.id, payload.eventId]
  );

  assert.equal(state.rows[0].reservation_status, "confirmed");
  assert.equal(state.rows[0].payment_status, "captured");
  assert.equal(state.rows[0].hold_status, "converted");
  assert.ok(state.rows[0].processed_at);
  assert.equal(Number(state.rows[0].email_count), 1);

  const duplicate = await callback(payload);

  assert.equal(duplicate.response.status, 200);
  assert.equal(duplicate.body.data.duplicate, true);

  const reused = await callback({
    ...payload,
    amount: "1.00"
  });

  assert.equal(reused.response.status, 409);
  assert.equal(reused.body.error.code, "PAYMENT_EVENT_ID_REUSED");

  const count = await pool.query(
    `SELECT COUNT(*)::int AS count
     FROM notifications
     WHERE reservation_id = $1 AND channel = 'email'`,
    [reservation.id]
  );

  assert.equal(Number(count.rows[0].count), 1);
});

test("A08 failed payment callback fails reservation and releases hold", async () => {
  const reservation = await createPendingReservation("failed-callback");

  const payload = {
    eventId: `a08-failed-${randomUUID()}`,
    eventType: "payment.failed",
    reservationId: reservation.id,
    amount: String(reservation.amount),
    currency: reservation.currency.trim()
  };

  const result = await callback(payload);

  assert.equal(result.response.status, 200);
  assert.equal(result.body.data.reservationStatus, "failed");

  const state = await pool.query(
    `SELECT r.status AS reservation_status,
            pt.status AS payment_status,
            ih.status AS hold_status
     FROM reservations r
     JOIN payment_transactions pt ON pt.reservation_id = r.id
     JOIN inventory_holds ih ON ih.id = r.hold_id
     WHERE r.id = $1
     ORDER BY pt.created_at DESC
     LIMIT 1`,
    [reservation.id]
  );

  assert.equal(state.rows[0].reservation_status, "failed");
  assert.equal(state.rows[0].payment_status, "failed");
  assert.equal(state.rows[0].hold_status, "released");
});

test("A08 captured callback after hold expiration fails safely and expires hold", async () => {
  const reservation = await createPendingReservation("expired-hold");

  await pool.query(
    `UPDATE inventory_holds
     SET expires_at = NOW() - INTERVAL '1 minute'
     WHERE id = $1 AND status = 'active'`,
    [reservation.hold_id]
  );

  const payload = {
    eventId: `a08-expired-${randomUUID()}`,
    eventType: "payment.captured",
    reservationId: reservation.id,
    amount: String(reservation.amount),
    currency: reservation.currency.trim()
  };

  const result = await callback(payload);

  assert.equal(result.response.status, 409);
  assert.equal(result.body.error.code, "HOLD_EXPIRED");

  const state = await pool.query(
    `SELECT r.status AS reservation_status,
            pt.status AS payment_status,
            ih.status AS hold_status
     FROM reservations r
     JOIN payment_transactions pt ON pt.reservation_id = r.id
     JOIN inventory_holds ih ON ih.id = r.hold_id
     WHERE r.id = $1
     ORDER BY pt.created_at DESC
     LIMIT 1`,
    [reservation.id]
  );

  assert.equal(state.rows[0].reservation_status, "failed");
  assert.equal(state.rows[0].payment_status, "failed");
  assert.equal(state.rows[0].hold_status, "expired");
});

test("A08 email queue and dispatch endpoints enforce authentication and admin role", async () => {
  for (const path of [
    "/api/v1/integrations/email/mock-dispatch",
    "/api/v1/integrations/email/queue"
  ]) {
    const anonymous = await fetch(`${BASE}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        recipient: "a08@example.test",
        subject: "A08",
        body: "Authorization test"
      })
    });

    assert.equal(anonymous.status, 401);
  }

  const unique = randomUUID();
  const email = `a08-auth-${unique}@example.test`;

  const registration = await fetch(`${BASE}/api/v1/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      fullName: "A08 Authorization Test",
      email,
      password: "TripSphere-A08-Test-2026!"
    })
  });

  const registered = await registration.json();

  assert.equal(registration.status, 201);
  assert.ok(registered.data.accessToken);

  for (const path of [
    "/api/v1/integrations/email/mock-dispatch",
    "/api/v1/integrations/email/queue"
  ]) {
    const traveler = await fetch(`${BASE}${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${registered.data.accessToken}`
      },
      body: JSON.stringify({
        recipient: "a08@example.test",
        subject: "A08",
        body: "Authorization test"
      })
    });

    assert.equal(traveler.status, 403);
  }
});