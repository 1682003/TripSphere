import { z } from "zod";

const inputSchema = z.object({
  roomTypeId: z.string().uuid(),
  checkIn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }),
  checkOut: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }),
  rooms: z.number().int().min(1).max(20).default(1)
}).refine((value) => value.checkOut > value.checkIn, {
  message: "Check-out must be after check-in."
});

export function validateInventoryQuery(input) {
  return inputSchema.safeParse(input);
}

export async function getInventorySnapshot(queryable, input) {
  const parsed = validateInventoryQuery(input);

  if (!parsed.success) {
    const error = new Error("Invalid inventory query.");
    error.code = "INVENTORY_VALIDATION_ERROR";
    error.status = 400;
    throw error;
  }

  const { roomTypeId, checkIn, checkOut, rooms } = parsed.data;

  const result = await queryable.query(
    `SELECT
       COUNT(*)::int AS nights,
       MIN(available_units)::int AS minimum_available,
       MIN(total_units)::int AS minimum_total,
       BOOL_AND(available_units >= $4) AS available
     FROM room_inventory
     WHERE room_type_id = $1
       AND inventory_date >= $2::date
       AND inventory_date < $3::date`,
    [roomTypeId, checkIn, checkOut, rooms]
  );

  const row = result.rows[0];

  const expectedNights = Math.round(
    (Date.parse(`${checkOut}T00:00:00Z`) -
      Date.parse(`${checkIn}T00:00:00Z`)) / 86400000
  );

  const complete = Number(row.nights) === expectedNights;

  return {
    provider: "tripsphere-postgres-inventory",
    mode: "local-authoritative",
    roomTypeId,
    checkIn,
    checkOut,
    requestedRooms: rooms,
    nights: Number(row.nights),
    complete,
    available: complete && row.available === true,
    minimumAvailable: row.minimum_available === null
      ? 0
      : Number(row.minimum_available),
    minimumTotal: row.minimum_total === null
      ? 0
      : Number(row.minimum_total)
  };
}
