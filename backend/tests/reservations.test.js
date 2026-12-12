import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const BASE = process.env.TEST_API_URL || "http://localhost:14011";

test("Guest reservation, idempotency, sandbox payment and lookup", async () => {
  const propertyResponse = await fetch(`${BASE}/api/v1/properties?limit=10`);
  assert.equal(propertyResponse.status, 200);

  const properties = await propertyResponse.json();
  assert.ok(properties.data.length > 0);

  const property = properties.data[0];
  const room = property.rooms?.[0];

  assert.ok(room, "Seed property should have a room");

  const checkInDate = new Date();
  checkInDate.setUTCDate(checkInDate.getUTCDate() + 30);

  const checkOutDate = new Date(checkInDate);
  checkOutDate.setUTCDate(checkOutDate.getUTCDate() + 2);

  const checkIn = checkInDate.toISOString().slice(0, 10);
  const checkOut = checkOutDate.toISOString().slice(0, 10);

  const email = `test-${randomUUID()}@example.test`;
  const key = randomUUID();

  const payload = {
    propertyId: property.id,
    roomTypeId: room.id,
    checkIn,
    checkOut,
    guests: 2,
    rooms: 1,
    guest: {
      fullName: "TripSphere Automated Test",
      email,
      phone: "+919999999999"
    }
  };

  const createResponse = await fetch(`${BASE}/api/v1/reservations`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Idempotency-Key": key
    },
    body: JSON.stringify(payload)
  });

  assert.equal(createResponse.status, 201);

  const created = await createResponse.json();
  assert.ok(created.data.id);
  assert.ok(created.data.bookingReference);
  assert.equal(created.data.status, "pending");
  assert.ok(Number(created.data.pricing.totalAmount) > 0);

  const replayResponse = await fetch(`${BASE}/api/v1/reservations`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Idempotency-Key": key
    },
    body: JSON.stringify(payload)
  });

  assert.equal(replayResponse.status, 200);

  const replay = await replayResponse.json();
  assert.equal(replay.data.id, created.data.id);
  assert.equal(replay.idempotentReplay, true);

  const paymentResponse = await fetch(
    `${BASE}/api/v1/reservations/${created.data.id}/sandbox-payment`,
    { method: "POST" }
  );

  assert.equal(paymentResponse.status, 200);

  const payment = await paymentResponse.json();
  assert.equal(payment.data.status, "confirmed");
  assert.equal(payment.data.sandbox, true);

  const lookupResponse = await fetch(
    `${BASE}/api/v1/reservations/lookup`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email,
        bookingReference: created.data.bookingReference
      })
    }
  );

  assert.equal(lookupResponse.status, 200);

  const lookup = await lookupResponse.json();
  assert.equal(lookup.data.status, "confirmed");
  assert.equal(lookup.data.payment_status, "captured");
});

test("Reservation rejects invalid stay dates", async () => {
  const response = await fetch(`${BASE}/api/v1/reservations`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Idempotency-Key": randomUUID()
    },
    body: JSON.stringify({
      propertyId: "00000000-0000-0000-0000-000000000001",
      roomTypeId: "00000000-0000-0000-0000-000000000002",
      checkIn: "2030-05-10",
      checkOut: "2030-05-09",
      guests: 2,
      rooms: 1,
      guest: {
        fullName: "Invalid Test",
        email: "invalid@example.test",
        phone: "+919999999999"
      }
    })
  });

  assert.equal(response.status, 400);
});

test("Reservation lookup rejects invalid input", async () => {
  const response = await fetch(`${BASE}/api/v1/reservations/lookup`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "invalid", bookingReference: "" })
  });

  assert.equal(response.status, 400);
});
