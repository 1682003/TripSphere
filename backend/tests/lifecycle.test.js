import test from "node:test";
import assert from "node:assert/strict";

const BASE = process.env.TEST_API_URL || "http://127.0.0.1:14011";

test("Cancellation rejects missing guest verification details", async () => {
  const response = await fetch(
    `${BASE}/api/v1/reservations/00000000-0000-0000-0000-000000000000/cancel`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({})
    }
  );

  assert.equal(response.status, 400);
  const body = await response.json();
  assert.equal(body.error.code, "VALIDATION_ERROR");
});

test("Refund rejects missing guest verification details", async () => {
  const response = await fetch(
    `${BASE}/api/v1/reservations/00000000-0000-0000-0000-000000000000/refund`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({})
    }
  );

  assert.equal(response.status, 400);
  const body = await response.json();
  assert.equal(body.error.code, "VALIDATION_ERROR");
});

test("Itinerary requires booking reference and guest email", async () => {
  const response = await fetch(
    `${BASE}/api/v1/reservations/00000000-0000-0000-0000-000000000000/itinerary`
  );

  assert.equal(response.status, 400);
  const body = await response.json();
  assert.equal(body.error.code, "VALIDATION_ERROR");
});