import express from "express";
import cors from "cors";
import helmet from "helmet";
import pinoHttp from "pino-http";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { pool, checkDatabase } from "./db.js";

const app = express();
const PORT = Number(process.env.PORT || 4000);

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

app.get("/health", async (req, res) => {
  try {
    const db = await checkDatabase();
    res.json({
      status: "healthy",
      service: "tripsphere-booking-api",
      database: "connected",
      timestamp: db.database_time
    });
  } catch (error) {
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
      "/api/v1/properties",
      "/api/v1/properties/:id",
      "/api/v1/room-types",
      "/api/v1/meta"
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

const propertyQuerySchema = z.object({
  city: z.string().trim().max(100).optional(),
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
  minRating: z.coerce.number().min(0).max(5).optional()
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

    const result = await pool.query(
      `SELECT
         p.id, p.name, p.slug, p.description, p.property_type,
         p.city, p.country, p.address, p.star_rating,
         p.average_rating, p.review_count,
         COALESCE(
           MIN(r.base_price),
           0
         ) AS starting_price,
         COALESCE(
           json_agg(
             json_build_object(
               'id', r.id,
               'name', r.name,
               'maxGuests', r.max_guests,
               'price', r.base_price,
               'currency', r.currency,
               'amenities', r.amenities
             )
           ) FILTER (WHERE r.id IS NOT NULL),
           '[]'
         ) AS rooms
       FROM properties p
       LEFT JOIN room_types r ON r.property_id = p.id AND r.is_active = TRUE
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
      [city || null, q || null, minRating ?? null, limit, offset]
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
      [city || null, q || null, minRating ?? null]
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
       LEFT JOIN room_types r ON r.property_id = p.id AND r.is_active = TRUE
       WHERE p.id = $1 AND p.is_active = TRUE
       GROUP BY p.id`,
      [req.params.id]
    );

    if (!result.rowCount) {
      return res.status(404).json({
        error: { code: "PROPERTY_NOT_FOUND", message: "Property not found." },
        requestId: req.requestId
      });
    }

    res.json({ data: result.rows[0], requestId: req.requestId });
  } catch (error) {
    next(error);
  }
});

app.get("/api/v1/room-types", async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT r.*, p.name AS property_name, p.city
       FROM room_types r
       JOIN properties p ON p.id = r.property_id
       WHERE r.is_active = TRUE AND p.is_active = TRUE
       ORDER BY r.base_price ASC
       LIMIT 100`
    );
    res.json({ data: result.rows, requestId: req.requestId });
  } catch (error) {
    next(error);
  }
});

app.use((req, res) => {
  res.status(404).json({
    error: { code: "NOT_FOUND", message: "The requested resource was not found." },
    requestId: req.requestId
  });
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
