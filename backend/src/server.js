import express from "express";
import cors from "cors";
import helmet from "helmet";
import pinoHttp from "pino-http";
import { randomUUID, randomBytes } from "node:crypto";
import { z } from "zod";
import { pool, checkDatabase } from "./db.js";

const app = express();
const PORT = Number(process.env.PORT || 4000);
const PRICING_URL =
  process.env.PRICING_SERVICE_URL || "http://pricing-service:8001";

app.disable("x-powered-by");

app.use(helmet());

app.use(cors({
  origin: (process.env.CORS_ORIGIN || "http://localhost:13311").split(","),
  credentials: true
}));

app.use(express.json({ limit: "1mb" }));

app.use((req, res, next) => {
  req.requestId = req.headers["x-request-id"]?.toString() || randomUUID();
  res.setHeader("X-Request-ID", req.requestId);
  next();
});

app.use(pinoHttp({
  genReqId: (req) => req.requestId
}));

function apiError(res, status, code, message, requestId) {
  return res.status(status).json({
    error: { code, message },
    requestId
  });
}

function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;

  const parsed = new Date(`${value}T00:00:00.000Z`);

  return !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value;
}

function nightsBetween(checkIn, checkOut) {
  return Math.round(
    (new Date(`${checkOut}T00:00:00Z`) -
      new Date(`${checkIn}T00:00:00Z`)) / 86400000
  );
}

const propertyQuerySchema = z.object({
  city: z.string().trim().max(100).optional(),
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
  minRating: z.coerce.number().min(0).max(5).optional()
});

app.get("/health", async (req, res) => {
  try {
    const db = await checkDatabase();

    res.json({
      status: "healthy",
      service: "tripsphere-booking-api",
      database: "connected",
      timestamp: db.database_time
    });
  } catch {
    res.status(503).json({
      status: "unhealthy",
      service: "tripsphere-booking-api",
      database: "unavailable"
    });
  }
});

app.get("/api/v1", (req, res) => {
  res.json({
    name: "TripSphere API",
    version: "1.0.0",
    endpoints: [
      "/health",
      "/api/v1/meta",
      "/api/v1/properties",
      "/api/v1/properties/:id",
      "/api/v1/room-types",
      "/api/v1/reservations",
      "/api/v1/reservations/:id/sandbox-payment",
      "/api/v1/reservations/lookup"
    ]
  });
});

app.get("/api/v1/meta", (req, res) => {
  res.json({
    platform: "TripSphere",
    version: "1.0.0",
    currency: "INR",
    environment: process.env.NODE_ENV || "development"
  });
});

app.get("/api/v1/properties", async (req, res, next) => {
  try {
    const parsed = propertyQuerySchema.safeParse(req.query);

    if (!parsed.success) {
      return res.status(400).json({
        error: {
          code: "VALIDATION_ERROR",
          message: "Invalid search parameters.",
          details: parsed.error.issues
        },
        requestId: req.requestId
      });
    }

    const { city, q, page, limit, minRating } = parsed.data;
    const offset = (page - 1) * limit;

    const filters = [
      city || null,
      q || null,
      minRating ?? null
    ];

    const result = await pool.query(
      `SELECT
         p.id, p.name, p.slug, p.description, p.property_type,
         p.city, p.country, p.address, p.star_rating,
         p.average_rating, p.review_count,
         COALESCE(MIN(r.base_price), 0) AS starting_price,
         COALESCE(
           json_agg(
             json_build_object(
               'id', r.id,
               'name', r.name,
               'description', r.description,
               'maxGuests', r.max_guests,
               'price', r.base_price,
               'currency', r.currency,
               'amenities', r.amenities
             )
           ) FILTER (WHERE r.id IS NOT NULL),
           '[]'
         ) AS rooms
       FROM properties p
       LEFT JOIN room_types r
         ON r.property_id = p.id AND r.is_active = TRUE
       WHERE p.is_active = TRUE
         AND ($1::text IS NULL OR LOWER(p.city) = LOWER($1))
         AND (
           $2::text IS NULL OR
           p.name ILIKE '%' || $2 || '%' OR
           p.city ILIKE '%' || $2 || '%' OR
           p.description ILIKE '%' || $2 || '%'
         )
         AND ($3::numeric IS NULL OR p.average_rating >= $3)
       GROUP BY p.id
       ORDER BY p.average_rating DESC, p.review_count DESC
       LIMIT $4 OFFSET $5`,
      [...filters, limit, offset]
    );

    const count = await pool.query(
      `SELECT COUNT(*)::int AS total
       FROM properties p
       WHERE p.is_active = TRUE
         AND ($1::text IS NULL OR LOWER(p.city) = LOWER($1))
         AND (
           $2::text IS NULL OR
           p.name ILIKE '%' || $2 || '%' OR
           p.city ILIKE '%' || $2 || '%' OR
           p.description ILIKE '%' || $2 || '%'
         )
         AND ($3::numeric IS NULL OR p.average_rating >= $3)`,
      filters
    );

    res.json({
      data: result.rows,
      pagination: {
        page,
        limit,
        total: count.rows[0].total,
        totalPages: Math.ceil(count.rows[0].total / limit)
      },
      requestId: req.requestId
    });
  } catch (error) {
    next(error);
  }
});

app.get("/api/v1/properties/:id", async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT
        p.*,
        COALESCE(
          json_agg(
            json_build_object(
              'id', r.id,
              'name', r.name,
              'description', r.description,
              'maxGuests', r.max_guests,
              'bedDescription', r.bed_description,
              'price', r.base_price,
              'currency', r.currency,
              'totalRooms', r.total_rooms,
              'amenities', r.amenities
            )
          ) FILTER (WHERE r.id IS NOT NULL),
          '[]'
        ) AS rooms
       FROM properties p
       LEFT JOIN room_types r
         ON r.property_id = p.id AND r.is_active = TRUE
       WHERE p.id = $1 AND p.is_active = TRUE
       GROUP BY p.id`,
      [req.params.id]
    );

    if (!result.rowCount) {
      return apiError(
        res, 404, "PROPERTY_NOT_FOUND",
        "Property not found.", req.requestId
      );
    }

    res.json({ data: result.rows[0], requestId: req.requestId });
  } catch (error) {
    next(error);
  }
});

app.get("/api/v1/room-types", async (req, res, next) => {
  try {
    const propertyId = req.query.propertyId
      ? String(req.query.propertyId)
      : null;

    const result = await pool.query(
      `SELECT
         r.*,
         r.base_price AS price_per_night,
         r.max_guests AS max_occupancy,
         p.name AS property_name,
         p.city
       FROM room_types r
       JOIN properties p ON p.id = r.property_id
       WHERE r.is_active = TRUE
         AND p.is_active = TRUE
         AND ($1::uuid IS NULL OR r.property_id = $1)
       ORDER BY r.base_price ASC
       LIMIT 100`,
      [propertyId]
    );

    res.json({ data: result.rows, requestId: req.requestId });
  } catch (error) {
    next(error);
  }
});

const bookingSchema = z.object({
  propertyId: z.string().uuid(),
  roomTypeId: z.string().uuid(),
  checkIn: z.string().refine(validDate, "Invalid check-in date"),
  checkOut: z.string().refine(validDate, "Invalid check-out date"),
  guests: z.coerce.number().int().min(1).max(100),
  rooms: z.coerce.number().int().min(1).max(20).default(1),
  guest: z.object({
    fullName: z.string().trim().min(2).max(150),
    email: z.string().trim().email().max(255),
    phone: z.string().trim().min(8).max(40)
  })
});

app.post("/api/v1/reservations", async (req, res, next) => {
  const parsed = bookingSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: "Booking details are invalid.",
        details: parsed.error.issues
      },
      requestId: req.requestId
    });
  }

  const input = parsed.data;
  const idempotencyKey =
    String(req.headers["idempotency-key"] || req.body.idempotencyKey || "")
      .trim();

  if (idempotencyKey.length < 8 || idempotencyKey.length > 200) {
    return apiError(
      res, 400, "IDEMPOTENCY_KEY_REQUIRED",
      "Provide an idempotency key between 8 and 200 characters.",
      req.requestId
    );
  }

  if (input.checkOut <= input.checkIn) {
    return apiError(
      res, 400, "INVALID_STAY_DATES",
      "Check-out must be after check-in.",
      req.requestId
    );
  }

  const nights = nightsBetween(input.checkIn, input.checkOut);

  if (nights < 1 || nights > 365) {
    return apiError(
      res, 400, "INVALID_STAY_LENGTH",
      "Stay length must be between 1 and 365 nights.",
      req.requestId
    );
  }

  if (new Date(`${input.checkIn}T00:00:00Z`) <
      new Date(new Date().toISOString().slice(0, 10) + "T00:00:00Z")) {
    return apiError(
      res, 400, "CHECK_IN_IN_PAST",
      "Check-in cannot be in the past.",
      req.requestId
    );
  }

  const existing = await pool.query(
    `SELECT
       r.id, r.booking_reference, r.status,
       r.total_amount, r.currency,
       r.check_in, r.check_out,
       r.rooms_count, r.guests_count,
       p.name AS property_name,
       rt.name AS room_name
     FROM reservations r
     JOIN properties p ON p.id = r.property_id
     JOIN room_types rt ON rt.id = r.room_type_id
     WHERE r.idempotency_key = $1`,
    [idempotencyKey]
  );

  if (existing.rowCount) {
    return res.status(200).json({
      data: existing.rows[0],
      idempotentReplay: true,
      requestId: req.requestId
    });
  }

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // Serialize bookings for the same room type.
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtext($1))",
      [input.roomTypeId]
    );

    const duplicate = await client.query(
      `SELECT id, booking_reference, status, total_amount, currency
       FROM reservations
       WHERE idempotency_key = $1`,
      [idempotencyKey]
    );

    if (duplicate.rowCount) {
      await client.query("COMMIT");
      return res.status(200).json({
        data: duplicate.rows[0],
        idempotentReplay: true,
        requestId: req.requestId
      });
    }

    const roomResult = await client.query(
      `SELECT
         r.id, r.property_id, r.name,
         r.max_guests, r.base_price, r.currency,
         r.total_rooms
       FROM room_types r
       JOIN properties p ON p.id = r.property_id
       WHERE r.id = $1
         AND r.property_id = $2
         AND r.is_active = TRUE
         AND p.is_active = TRUE
       FOR UPDATE OF r`,
      [input.roomTypeId, input.propertyId]
    );

    if (!roomResult.rowCount) {
      await client.query("ROLLBACK");
      return apiError(
        res, 404, "ROOM_NOT_FOUND",
        "The selected room is unavailable.", req.requestId
      );
    }

    const room = roomResult.rows[0];

    if (input.guests > room.max_guests * input.rooms) {
      await client.query("ROLLBACK");
      return apiError(
        res, 400, "GUEST_CAPACITY_EXCEEDED",
        "The selected rooms cannot accommodate this number of guests.",
        req.requestId
      );
    }

    await client.query(
      `UPDATE inventory_holds
       SET status = 'expired'
       WHERE status = 'active' AND expires_at <= NOW()`
    );

    const occupiedResult = await client.query(
      `SELECT
         COALESCE((
           SELECT SUM(h.quantity)
           FROM inventory_holds h
           WHERE h.room_type_id = $1
             AND h.status = 'active'
             AND h.expires_at > NOW()
             AND h.check_in < $3::date
             AND h.check_out > $2::date
         ), 0)
         +
         COALESCE((
           SELECT SUM(r.rooms_count)
           FROM reservations r
           WHERE r.room_type_id = $1
             AND r.status IN ('confirmed','checked_in','completed')
             AND r.check_in < $3::date
             AND r.check_out > $2::date
         ), 0) AS occupied`,
      [room.id, input.checkIn, input.checkOut]
    );

    const occupied = Number(occupiedResult.rows[0].occupied);
    const available = Number(room.total_rooms) - occupied;

    if (available < input.rooms) {
      await client.query("ROLLBACK");
      return apiError(
        res, 409, "ROOMS_UNAVAILABLE",
        "Not enough rooms are available for these dates.",
        req.requestId
      );
    }

    const pricingResponse = await fetch(
      `${PRICING_URL}/api/v1/pricing/calculate`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(8000),
        body: JSON.stringify({
          nightly_rate: String(room.base_price),
          nights,
          rooms: input.rooms,
          guests: input.guests,
          currency: room.currency,
          tax_percent: 12
        })
      }
    );

    if (!pricingResponse.ok) {
      throw new Error("Pricing service rejected the booking calculation.");
    }

    const pricing = await pricingResponse.json();

    const guestResult = await client.query(
      `INSERT INTO guests (full_name, email, phone)
       VALUES ($1, LOWER($2), $3)
       RETURNING id`,
      [
        input.guest.fullName,
        input.guest.email,
        input.guest.phone
      ]
    );

    const guestId = guestResult.rows[0].id;
    const holdId = randomUUID();

    await client.query(
      `INSERT INTO inventory_holds (
         id, room_type_id, guest_id,
         check_in, check_out, quantity,
         status, expires_at, idempotency_key
       )
       VALUES (
         $1, $2, $3, $4, $5, $6,
         'active', NOW() + INTERVAL '15 minutes', $7
       )`,
      [
        holdId, room.id, guestId,
        input.checkIn, input.checkOut,
        input.rooms, idempotencyKey
      ]
    );

    const bookingReference =
      "TS-" + randomBytes(5).toString("hex").toUpperCase();

    const reservationResult = await client.query(
      `INSERT INTO reservations (
         booking_reference, guest_id,
         property_id, room_type_id,
         check_in, check_out,
         guests_count, rooms_count,
         currency, subtotal, taxes,
         total_amount, status,
         hold_id, idempotency_key
       )
       VALUES (
         $1, $2, $3, $4, $5, $6,
         $7, $8, $9, $10, $11,
         $12, 'pending', $13, $14
       )
       RETURNING *`,
      [
        bookingReference,
        guestId,
        room.property_id,
        room.id,
        input.checkIn,
        input.checkOut,
        input.guests,
        input.rooms,
        room.currency,
        pricing.taxable_amount,
        pricing.taxes,
        pricing.total_amount,
        holdId,
        idempotencyKey
      ]
    );

    const reservation = reservationResult.rows[0];

    await client.query(
      `INSERT INTO payment_transactions (
         reservation_id, provider,
         amount, currency, status,
         idempotency_key, provider_payload
       )
       VALUES ($1, 'sandbox', $2, $3, 'pending', $4, $5::jsonb)`,
      [
        reservation.id,
        pricing.total_amount,
        room.currency,
        `payment-${idempotencyKey}`,
        JSON.stringify({
          mode: "sandbox",
          message: "No real payment was collected."
        })
      ]
    );

    await client.query(
      `INSERT INTO notifications (
         guest_id, channel, recipient, subject, body, status
       )
       VALUES (
         $1, 'email', $2, $3, $4, 'pending'
       )`.replace("guest_id", "user_id"),
      [
        null,
        input.guest.email,
        "TripSphere booking created",
        `Booking ${bookingReference} is pending sandbox payment.`
      ]
    );

    await client.query(
      `INSERT INTO audit_logs (
         entity_type, entity_id, action,
         metadata, request_id
       )
       VALUES (
         'reservation', $1, 'reservation_created',
         $2::jsonb, $3
       )`,
      [
        reservation.id,
        JSON.stringify({
          bookingReference,
          rooms: input.rooms,
          nights,
          paymentMode: "sandbox"
        }),
        req.requestId
      ]
    );

    await client.query("COMMIT");

    res.status(201).json({
      data: {
        id: reservation.id,
        bookingReference,
        status: "pending",
        paymentStatus: "pending",
        propertyName: null,
        roomName: room.name,
        checkIn: input.checkIn,
        checkOut: input.checkOut,
        guests: input.guests,
        rooms: input.rooms,
        currency: room.currency,
        pricing: {
          baseAmount: pricing.base_amount,
          taxes: pricing.taxes,
          totalAmount: pricing.total_amount
        },
        holdExpiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString()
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

app.post("/api/v1/reservations/:id/sandbox-payment", async (req, res, next) => {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const reservationResult = await client.query(
      `SELECT *
       FROM reservations
       WHERE id = $1
       FOR UPDATE`,
      [req.params.id]
    );

    if (!reservationResult.rowCount) {
      await client.query("ROLLBACK");
      return apiError(
        res, 404, "RESERVATION_NOT_FOUND",
        "Reservation not found.", req.requestId
      );
    }

    const reservation = reservationResult.rows[0];

    if (reservation.status === "confirmed") {
      await client.query("COMMIT");
      return res.json({
        data: {
          bookingReference: reservation.booking_reference,
          status: "confirmed",
          paymentStatus: "captured",
          sandbox: true,
          replay: true
        },
        requestId: req.requestId
      });
    }

    if (reservation.status !== "pending") {
      await client.query("ROLLBACK");
      return apiError(
        res, 409, "RESERVATION_NOT_PAYABLE",
        "This reservation cannot be paid.", req.requestId
      );
    }

    const paymentResult = await client.query(
      `UPDATE payment_transactions
       SET status = 'captured',
           provider_reference = COALESCE(
             provider_reference,
             'SANDBOX-' || $2
           ),
           updated_at = NOW(),
           provider_payload = provider_payload ||
             '{"sandbox":true,"realPayment":false}'::jsonb
       WHERE reservation_id = $1
         AND status IN ('pending','authorized')
       RETURNING id`,
      [reservation.id, reservation.booking_reference]
    );

    if (!paymentResult.rowCount) {
      await client.query("ROLLBACK");
      return apiError(
        res, 409, "PAYMENT_NOT_AVAILABLE",
        "No payable sandbox transaction exists.", req.requestId
      );
    }

    const holdResult = await client.query(
      `UPDATE inventory_holds
       SET status = 'converted'
       WHERE id = $1
         AND status = 'active'
         AND expires_at > NOW()
       RETURNING id`,
      [reservation.hold_id]
    );

    if (!holdResult.rowCount) {
      await client.query(
        `UPDATE payment_transactions
         SET status = 'failed', updated_at = NOW()
         WHERE reservation_id = $1`,
        [reservation.id]
      );

      await client.query(
        `UPDATE reservations
         SET status = 'failed', updated_at = NOW()
         WHERE id = $1`,
        [reservation.id]
      );

      await client.query("COMMIT");

      return apiError(
        res, 409, "HOLD_EXPIRED",
        "The room hold expired. Please create a new reservation.",
        req.requestId
      );
    }

    await client.query(
      `UPDATE reservations
       SET status = 'confirmed', updated_at = NOW()
       WHERE id = $1`,
      [reservation.id]
    );

    await client.query(
      `INSERT INTO audit_logs (
         entity_type, entity_id, action,
         metadata, request_id
       )
       VALUES (
         'reservation', $1, 'sandbox_payment_captured',
         '{"sandbox":true,"realPayment":false}'::jsonb, $2
       )`,
      [reservation.id, req.requestId]
    );

    await client.query("COMMIT");

    res.json({
      data: {
        bookingReference: reservation.booking_reference,
        status: "confirmed",
        paymentStatus: "captured",
        sandbox: true,
        message: "Sandbox payment simulated. No real money was charged."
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

const lookupSchema = z.object({
  email: z.string().trim().email().max(255),
  bookingReference: z.string().trim().min(5).max(30)
});

app.post("/api/v1/reservations/lookup", async (req, res, next) => {
  try {
    const parsed = lookupSchema.safeParse(req.body);

    if (!parsed.success) {
      return apiError(
        res, 400, "VALIDATION_ERROR",
        "A valid email and booking reference are required.",
        req.requestId
      );
    }

    const result = await pool.query(
      `SELECT
         r.booking_reference,
         r.status,
         r.check_in,
         r.check_out,
         r.guests_count,
         r.rooms_count,
         r.currency,
         r.subtotal,
         r.taxes,
         r.total_amount,
         r.created_at,
         p.name AS property_name,
         p.city,
         rt.name AS room_name,
         g.full_name,
         g.email,
         pt.status AS payment_status
       FROM reservations r
       JOIN guests g ON g.id = r.guest_id
       JOIN properties p ON p.id = r.property_id
       JOIN room_types rt ON rt.id = r.room_type_id
       LEFT JOIN payment_transactions pt
         ON pt.reservation_id = r.id
       WHERE LOWER(g.email) = LOWER($1)
         AND UPPER(r.booking_reference) = UPPER($2)`,
      [parsed.data.email, parsed.data.bookingReference]
    );

    if (!result.rowCount) {
      return apiError(
        res, 404, "BOOKING_NOT_FOUND",
        "No booking matched the supplied email and reference.",
        req.requestId
      );
    }

    res.json({
      data: result.rows[0],
      requestId: req.requestId
    });
  } catch (error) {
    next(error);
  }
});

app.use((req, res) => {
  apiError(
    res, 404, "NOT_FOUND",
    "The requested resource was not found.",
    req.requestId
  );
});

app.use((error, req, res, next) => {
  console.error("API error:", {
    requestId: req.requestId,
    message: error.message
  });

  res.status(500).json({
    error: {
      code: "INTERNAL_SERVER_ERROR",
      message: "An unexpected server error occurred."
    },
    requestId: req.requestId
  });
});

const server = app.listen(PORT, "0.0.0.0", () => {
  console.log(`TripSphere API listening on port ${PORT}`);
});

async function shutdown(signal) {
  console.log(`${signal} received. Shutting down.`);

  server.close(async () => {
    await pool.end();
    process.exit(0);
  });

  setTimeout(() => process.exit(1), 10000).unref();
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
