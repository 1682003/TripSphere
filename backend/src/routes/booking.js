import { getNightlyAvailability } from "../inventory.js";
import { Router } from "express";
import { pool } from "../db.js";
import { z } from "zod";
const router = Router();
const dateOK = (s) => {
if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
const d = new Date(`${s}T00:00:00Z`);
return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
};
const stayOK = (a, b) => dateOK(a) && dateOK(b) && b > a &&
(Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000 <= 365;
const error = (res, req, status, code, message) =>
res.status(status).json({ error: { code, message }, requestId: req.requestId });
const querySchema = z.object({
roomTypeId: z.string().uuid(),
checkIn: z.string().refine(dateOK),
checkOut: z.string().refine(dateOK),
rooms: z.coerce.number().int().min(1).max(20).default(1)
});
router.get("/availability", async (req, res, next) => {
  try {
    const v = querySchema.safeParse(req.query);
    if (!v.success) return error(res, req, 400, "VALIDATION_ERROR", "Invalid availability query.");
    const { roomTypeId, checkIn, checkOut, rooms } = v.data;
    if (!stayOK(checkIn, checkOut) || checkIn < new Date().toISOString().slice(0, 10)) {
      return error(res, req, 400, "INVALID_STAY_DATES", "Choose a future stay of 1 to 365 nights.");
    }
    const room = await pool.query(
      `SELECT r.id, r.name, r.property_id, r.total_rooms, r.base_price, r.currency,
              p.name AS property_name
       FROM room_types r
       JOIN properties p ON p.id = r.property_id
       WHERE r.id = $1 AND r.is_active = TRUE AND p.is_active = TRUE`,
      [roomTypeId]
    );
    if (!room.rowCount) return error(res, req, 404, "ROOM_NOT_FOUND", "Room type not found.");
    const nightlyAvailability = await getNightlyAvailability(
      pool, roomTypeId, checkIn, checkOut, room.rows[0].total_rooms
    );
    const availableRooms = nightlyAvailability.availableRooms;
    return res.json({
      data: {
        roomTypeId,
        roomName: room.rows[0].name,
        propertyId: room.rows[0].property_id,
        propertyName: room.rows[0].property_name,
        checkIn,
        checkOut,
        requestedRooms: rooms,
        available: availableRooms >= rooms,
        availableRooms,
        dates: nightlyAvailability.nights,
        nights: nightlyAvailability.nights.length,
        pricePerNight: room.rows[0].base_price,
        currency: room.rows[0].currency
      },
      requestId: req.requestId
    });
  } catch (e) {
    next(e);
  }
});
function dateOnly(value) {
  if (value instanceof Date) {
    return value.toISOString().slice(0, 10);
  }
  return String(value).slice(0, 10);
}
const holdSchema = z.object({
roomTypeId: z.string().uuid(), checkIn: z.string().refine(dateOK),
checkOut: z.string().refine(dateOK), quantity: z.coerce.number().int().min(1).max(20).default(1),
guestId: z.string().uuid().optional()
});
router.post("/inventory-holds", async (req, res, next) => {
const v = holdSchema.safeParse(req.body);
if (!v.success) return error(res, req, 400, "VALIDATION_ERROR", "Invalid inventory hold details.");
const { roomTypeId, checkIn, checkOut, quantity, guestId } = v.data;
const key = String(req.get("Idempotency-Key") || req.body.idempotencyKey || "").trim();
if (key.length < 8 || key.length > 200)
return error(res, req, 400, "IDEMPOTENCY_KEY_REQUIRED", "Provide an idempotency key of 8 to 200 characters.");
if (!stayOK(checkIn, checkOut) || checkIn < new Date().toISOString().slice(0, 10))
return error(res, req, 400, "INVALID_STAY_DATES", "Choose a future stay of 1 to 365 nights.");
const c = await pool.connect();
try {
await c.query("BEGIN");
await c.query(
"SELECT pg_advisory_xact_lock(hashtext($1))",
[`tripsphere-hold-idempotency:${key}`]
);
const old = await c.query(
`SELECT id,room_type_id,check_in,check_out,quantity,status,expires_at
FROM inventory_holds WHERE idempotency_key=$1`, [key]);
if (old.rowCount) {
const previous = old.rows[0];
const sameRequest =
previous.room_type_id === roomTypeId &&
dateOnly(previous.check_in) === checkIn &&
dateOnly(previous.check_out) === checkOut &&
Number(previous.quantity) === Number(quantity);
await c.query("COMMIT");
if (!sameRequest) {
return error(res, req, 409, "IDEMPOTENCY_CONFLICT",
"Idempotency key was already used for a different hold request.");
}
return res.status(200).json({
data: previous,
idempotentReplay: true,
requestId: req.requestId
});
}
await c.query("SELECT pg_advisory_xact_lock(hashtext($1))", [roomTypeId]);
const room = await c.query(
"SELECT id,total_rooms FROM room_types WHERE id=$1 AND is_active=TRUE FOR UPDATE", [roomTypeId]);
if (!room.rowCount) {
await c.query("ROLLBACK");
return error(res, req, 404, "ROOM_NOT_FOUND", "Room type not found.");
}
if (guestId) {
const g = await c.query("SELECT id FROM guests WHERE id=$1", [guestId]);
if (!g.rowCount) {
await c.query("ROLLBACK");
return error(res, req, 404, "GUEST_NOT_FOUND", "Guest not found.");
}
}
await c.query(
`UPDATE inventory_holds
 SET status = 'expired'
 WHERE room_type_id = $1
   AND status = 'active'
   AND expires_at <= NOW()
   AND check_in < $3::date
   AND check_out > $2::date`,
[roomTypeId, checkIn, checkOut]
);
const nightlyAvailability = await getNightlyAvailability(
      c, roomTypeId, checkIn, checkOut, room.rows[0].total_rooms
    );

    if (nightlyAvailability.availableRooms < quantity) {
      await c.query("ROLLBACK");
      return error(res, req, 409, "ROOMS_UNAVAILABLE", "Not enough rooms are available for these dates.");
    }
    const created = await c.query(
`INSERT INTO inventory_holds(room_type_id,guest_id,check_in,check_out,quantity,status,expires_at,idempotency_key)
VALUES($1,$2,$3,$4,$5,'active',NOW()+INTERVAL '15 minutes',$6)
RETURNING id,room_type_id,guest_id,check_in,check_out,quantity,status,expires_at,idempotency_key`,
[roomTypeId, guestId || null, checkIn, checkOut, quantity, key]);
await c.query(
`INSERT INTO audit_logs(entity_type,entity_id,action,metadata,request_id)
VALUES('inventory_hold',$1,'inventory_hold_created',$2::jsonb,$3)`,
[created.rows[0].id, JSON.stringify({ roomTypeId, quantity, checkIn, checkOut }), req.requestId]);
await c.query("COMMIT");
return res.status(201).json({ data: created.rows[0], requestId: req.requestId });
} catch (e) {
await c.query("ROLLBACK").catch(() => {});
if (e.code === "23505") return error(res, req, 409, "IDEMPOTENCY_CONFLICT", "Idempotency key already used.");
next(e);
} finally { c.release(); }
});
export default router;
