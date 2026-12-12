import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { pool } from "../src/db.js";
import { getNightlyAvailability } from "../src/inventory.js";

const BASE = process.env.TEST_API_URL || "http://127.0.0.1:14011";

async function findAvailableStay() {
  const candidates = await pool.query(
    `SELECT ri.room_type_id, ri.inventory_date, rt.total_rooms
     FROM room_inventory ri
     JOIN room_types rt ON rt.id = ri.room_type_id
     JOIN properties p ON p.id = rt.property_id
     WHERE rt.is_active = TRUE
       AND p.is_active = TRUE
       AND ri.inventory_date >= CURRENT_DATE + 30
       AND ri.inventory_date <= CURRENT_DATE + 180
       AND ri.available_units > 0
     ORDER BY ri.inventory_date, ri.room_type_id
     LIMIT 300`
  );

  for (const candidate of candidates.rows) {
    const roomTypeId = candidate.room_type_id;
        const rawInventoryDate = candidate.inventory_date;
    const checkIn = rawInventoryDate instanceof Date
      ? rawInventoryDate.toISOString().slice(0, 10)
      : String(rawInventoryDate).slice(0, 10);

    if (!/^\d{4}-\d{2}-\d{2}$/.test(checkIn)) {
      throw new Error(
        `Invalid inventory_date returned by PostgreSQL: ${String(rawInventoryDate)}`
      );
    }

    const checkoutDate = new Date(`${checkIn}T00:00:00.000Z`);
    checkoutDate.setUTCDate(checkoutDate.getUTCDate() + 1);
    const checkOut = checkoutDate.toISOString().slice(0, 10);

    const availability = await getNightlyAvailability(
      pool,
      roomTypeId,
      checkIn,
      checkOut,
      Number(candidate.total_rooms)
    );

    if (availability.availableRooms >= 1) {
      return {
        roomTypeId,
        checkIn,
        checkOut,
        availableRooms: availability.availableRooms,
        totalRooms: Number(candidate.total_rooms)
      };
    }
  }

  throw new Error("No future one-night stay with available inventory was found.");
}

async function createHold(payload, key) {
  return fetch(`${BASE}/api/v1/inventory-holds`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Idempotency-Key": key
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(20000)
  });
}

async function releaseTestHolds(ids) {
  if (!ids.length) return;

  await pool.query(
    `UPDATE inventory_holds
     SET status = 'released'
     WHERE id = ANY($1::uuid[])
       AND status = 'active'`,
    [ids]
  );
}

function holdPayload(stay, quantity = 1) {
  return {
    roomTypeId: stay.roomTypeId,
    checkIn: stay.checkIn,
    checkOut: stay.checkOut,
    quantity
  };
}

test("Concurrent inventory holds cannot overbook the final available room", async () => {
  const stay = await findAvailableStay();
  const createdIds = [];

  try {
    const setupQuantity = stay.availableRooms - 1;

    if (setupQuantity > 0) {
      const setupResponse = await createHold(
        holdPayload(stay, setupQuantity),
        randomUUID()
      );

      const setupBody = await setupResponse.json();

      assert.equal(
        setupResponse.status,
        201,
        `Inventory setup failed: ${JSON.stringify(setupBody)}`
      );

      assert.ok(setupBody.data?.id);
      createdIds.push(setupBody.data.id);
    }

    const remaining = await getNightlyAvailability(
      pool,
      stay.roomTypeId,
      stay.checkIn,
      stay.checkOut,
      stay.totalRooms
    );

    assert.equal(
      remaining.availableRooms,
      1,
      "Test setup must leave exactly one available room."
    );

    const responses = await Promise.all([
      createHold(holdPayload(stay), randomUUID()),
      createHold(holdPayload(stay), randomUUID())
    ]);

    const bodies = await Promise.all(
      responses.map(response => response.json())
    );

    for (let i = 0; i < responses.length; i++) {
      if (responses[i].status === 201 && bodies[i]?.data?.id) {
        createdIds.push(bodies[i].data.id);
      }
    }

    const statuses = responses.map(response => response.status).sort();

    assert.deepEqual(
      statuses,
      [201, 409],
      `Expected one success and one conflict. Received ${statuses.join(", ")}. Bodies: ${JSON.stringify(bodies)}`
    );

    const finalAvailability = await getNightlyAvailability(
      pool,
      stay.roomTypeId,
      stay.checkIn,
      stay.checkOut,
      stay.totalRooms
    );

    assert.equal(finalAvailability.availableRooms, 0);

    assert.ok(
      finalAvailability.nights.every(night => night.available >= 0),
      "Inventory must never become negative."
    );
  } finally {
    await releaseTestHolds(createdIds);
  }
});

test("Concurrent identical idempotency keys return the same hold instead of creating duplicates", async () => {
  const stay = await findAvailableStay();
  const key = randomUUID();
  const createdIds = [];

  try {
    const responses = await Promise.all([
      createHold(holdPayload(stay), key),
      createHold(holdPayload(stay), key)
    ]);

    const bodies = await Promise.all(
      responses.map(response => response.json())
    );

    for (const body of bodies) {
      if (body?.data?.id) createdIds.push(body.data.id);
    }

    assert.ok(
      responses.every(response => [200, 201].includes(response.status)),
      `Unexpected HTTP statuses: ${responses.map(response => response.status).join(", ")}. Bodies: ${JSON.stringify(bodies)}`
    );

    assert.ok(bodies[0]?.data?.id);
    assert.equal(bodies[0].data.id, bodies[1].data.id);

    const count = await pool.query(
      `SELECT COUNT(*)::int AS count
       FROM inventory_holds
       WHERE idempotency_key = $1`,
      [key]
    );

    assert.equal(count.rows[0].count, 1);
  } finally {
    await releaseTestHolds([...new Set(createdIds)]);
  }
});

test("Reusing a hold idempotency key with a different payload is rejected", async () => {
  const stay = await findAvailableStay();
  const key = randomUUID();
  let createdId = null;

  try {
    const first = await createHold(holdPayload(stay, 1), key);
    const firstBody = await first.json();
    createdId = firstBody?.data?.id;

    assert.equal(
      first.status,
      201,
      `Initial hold failed: ${JSON.stringify(firstBody)}`
    );

    const second = await createHold(holdPayload(stay, 2), key);
    const secondBody = await second.json();

    assert.equal(second.status, 409);
    assert.equal(secondBody?.error?.code, "IDEMPOTENCY_CONFLICT");
  } finally {
    if (createdId) await releaseTestHolds([createdId]);
  }
});

test.after(async () => {
  await pool.end();
});
