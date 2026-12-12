import { Router } from "express";
import { pool } from "../db.js";
import {
  randomBytes,
  createHash,
  createHmac,
  timingSafeEqual,
  scrypt as scryptCallback
} from "node:crypto";
import { promisify } from "node:util";
import { z } from "zod";

const router = Router();
const scrypt = promisify(scryptCallback);

const ACCESS_TTL_SECONDS = 15 * 60;
const REFRESH_TTL_DAYS = 7;
const PASSWORD_KEY_LENGTH = 64;

const registerSchema = z.object({
  fullName: z.string().trim().min(2).max(150),
  email: z.string().trim().email().max(255),
  password: z.string().min(12).max(128)
});

const loginSchema = z.object({
  email: z.string().trim().email().max(255),
  password: z.string().min(1).max(128)
});

const refreshSchema = z.object({
  refreshToken: z.string().min(40).max(200)
});

const secret = () => {
  const value = process.env.JWT_ACCESS_SECRET || "";

  if (Buffer.byteLength(value, "utf8") < 32) {
    throw new Error("JWT_ACCESS_SECRET must contain at least 32 bytes.");
  }

  return value;
};

const hashToken = (value) =>
  createHash("sha256").update(value).digest("hex");

const safeEqual = (a, b) => {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));

  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
};

async function hashPassword(password) {
  const salt = randomBytes(16);
  const derived = await scrypt(password, salt, PASSWORD_KEY_LENGTH, {
    N: 16384,
    r: 8,
    p: 1,
    maxmem: 64 * 1024 * 1024
  });

  return `scrypt$16384$8$1$${salt.toString("hex")}$${Buffer.from(derived).toString("hex")}`;
}

async function verifyPassword(password, stored) {
  try {
    const parts = String(stored).split("$");

    if (parts.length !== 6 || parts[0] !== "scrypt") return false;
    if (parts[1] !== "16384" || parts[2] !== "8" || parts[3] !== "1") return false;

    const salt = Buffer.from(parts[4], "hex");
    const expected = Buffer.from(parts[5], "hex");

    if (salt.length !== 16 || expected.length !== PASSWORD_KEY_LENGTH) return false;

    const actual = await scrypt(password, salt, PASSWORD_KEY_LENGTH, {
      N: 16384,
      r: 8,
      p: 1,
      maxmem: 64 * 1024 * 1024
    });

    return safeEqual(Buffer.from(actual).toString("hex"), expected.toString("hex"));
  } catch {
    return false;
  }
}

function signAccessToken(user) {
  const now = Math.floor(Date.now() / 1000);

  const header = Buffer.from(JSON.stringify({
    alg: "HS256",
    typ: "JWT"
  })).toString("base64url");

  const payload = Buffer.from(JSON.stringify({
    sub: user.id,
    role: user.role,
    iat: now,
    exp: now + ACCESS_TTL_SECONDS,
    iss: "tripsphere-api",
    aud: "tripsphere-client"
  })).toString("base64url");

  const unsigned = `${header}.${payload}`;
  const signature = createHmac("sha256", secret())
    .update(unsigned)
    .digest("base64url");

  return `${unsigned}.${signature}`;
}

function verifyAccessToken(token) {
  if (typeof token !== "string" || token.length > 4096) return null;

  const parts = token.split(".");
  if (parts.length !== 3) return null;

  const [headerPart, payloadPart, signaturePart] = parts;

  let header;
  let payload;

  try {
    header = JSON.parse(Buffer.from(headerPart, "base64url").toString("utf8"));
    payload = JSON.parse(Buffer.from(payloadPart, "base64url").toString("utf8"));
  } catch {
    return null;
  }

  if (header.alg !== "HS256" || header.typ !== "JWT") return null;

  const expected = createHmac("sha256", secret())
    .update(`${headerPart}.${payloadPart}`)
    .digest("base64url");

  if (!safeEqual(signaturePart, expected)) return null;

  const now = Math.floor(Date.now() / 1000);

  if (!payload.sub || !payload.exp || payload.exp <= now) return null;
  if (payload.iss !== "tripsphere-api") return null;
  if (payload.aud !== "tripsphere-client") return null;

  return payload;
}

function newRefreshToken() {
  return randomBytes(48).toString("base64url");
}

function publicUser(user) {
  return {
    id: user.id,
    fullName: user.full_name,
    email: user.email,
    role: user.role,
    createdAt: user.created_at
  };
}

function responseError(res, req, status, code, message) {
  return res.status(status).json({
    error: { code, message },
    requestId: req.requestId
  });
}

async function createRefreshSession(client, user, req) {
  const token = newRefreshToken();
  const tokenHash = hashToken(token);

  await client.query(
    `INSERT INTO refresh_tokens
      (user_id, token_hash, expires_at, user_agent, ip_address)
     VALUES
      ($1, $2, NOW() + ($3 * INTERVAL '1 day'), $4, $5)`,
    [
      user.id,
      tokenHash,
      REFRESH_TTL_DAYS,
      String(req.get("user-agent") || "").slice(0, 500),
      req.ip || null
    ]
  );

  return token;
}

const REFRESH_COOKIE = "ts_refresh";
const CSRF_COOKIE = "ts_csrf";

function cookieOptions(httpOnly) {
  return {
    httpOnly,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: httpOnly ? "/api/v1/auth" : "/",
    maxAge: REFRESH_TTL_DAYS * 86400 * 1000
  };
}

function readCookie(req, name) {
  const header = String(req.headers.cookie || "");
  const item = header.split(";").map(value => value.trim())
    .find(value => value.startsWith(`${name}=`));
  return item ? decodeURIComponent(item.slice(name.length + 1)) : "";
}

function csrfValid(req) {
  const cookieToken = readCookie(req, CSRF_COOKIE);
  const headerToken = String(req.headers["x-csrf-token"] || "");
  return Boolean(cookieToken && headerToken && safeEqual(cookieToken, headerToken));
}

function requireCsrf(req, res) {
  if (!csrfValid(req)) {
    responseError(
      res, req, 403, "CSRF_VALIDATION_FAILED",
      "A valid CSRF token is required for this session action."
    );
    return false;
  }
  return true;
}

function clearAuthCookies(res) {
  res.clearCookie(REFRESH_COOKIE, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/v1/auth"
  });
  res.clearCookie(CSRF_COOKIE, {
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/"
  });
}

function authResponse(user, refreshToken, res) {
  const csrfToken = randomBytes(32).toString("base64url");

  res.cookie(REFRESH_COOKIE, refreshToken, cookieOptions(true));
  res.cookie(CSRF_COOKIE, csrfToken, cookieOptions(false));

  return {
    data: {
      user: publicUser(user),
      accessToken: signAccessToken(user),
      tokenType: "Bearer",
      expiresIn: ACCESS_TTL_SECONDS,
      csrfToken,
      refreshExpiresIn: REFRESH_TTL_DAYS * 86400
    }
  };
}

// Lightweight per-process login throttling.
// For multi-instance production deployments, replace with shared Redis limits.
const attempts = new Map();

function loginRateLimit(req, res, next) {
  const key = `${req.ip || "unknown"}:${String(req.body?.email || "").toLowerCase()}`;
  const now = Date.now();
  const previous = attempts.get(key);

  if (!previous || now - previous.startedAt > 15 * 60 * 1000) {
    attempts.set(key, { startedAt: now, count: 1 });
    return next();
  }

  if (previous.count >= 10) {
    return responseError(
      res, req, 429, "LOGIN_RATE_LIMITED",
      "Too many login attempts. Try again later."
    );
  }

  previous.count += 1;
  return next();
}

export async function authenticate(req, res, next) {
  try {
    const header = String(req.headers.authorization || "");
    const match = header.match(/^Bearer\s+(.+)$/i);

    if (!match) {
      return responseError(res, req, 401, "AUTHENTICATION_REQUIRED",
        "A valid bearer access token is required.");
    }

    const claims = verifyAccessToken(match[1]);

    if (!claims) {
      return responseError(res, req, 401, "INVALID_ACCESS_TOKEN",
        "The access token is invalid or expired.");
    }

    const result = await pool.query(
      `SELECT id, full_name, email, role, is_active, created_at
       FROM users
       WHERE id = $1 AND is_active = TRUE`,
      [claims.sub]
    );

    if (!result.rowCount) {
      return responseError(res, req, 401, "ACCOUNT_UNAVAILABLE",
        "The account is unavailable.");
    }

    const user = result.rows[0];

    // Never trust a role supplied by the client or stale JWT claims.
    req.user = {
      id: user.id,
      fullName: user.full_name,
      email: user.email,
      role: user.role,
      createdAt: user.created_at
    };

    return next();
  } catch (error) {
    return next(error);
  }
}

export function requireRoles(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return responseError(res, req, 401, "AUTHENTICATION_REQUIRED",
        "Authentication is required.");
    }

    if (!allowedRoles.includes(req.user.role)) {
      return responseError(res, req, 403, "FORBIDDEN",
        "Your account does not have permission to perform this action.");
    }

    return next();
  };
}

// REGISTER â€” public registration always creates a traveler.
// Privileged roles cannot be selected through this endpoint.
router.post("/auth/register", async (req, res, next) => {
  const parsed = registerSchema.safeParse(req.body);

  if (!parsed.success) {
    return responseError(res, req, 400, "VALIDATION_ERROR",
      "Provide a name, valid email and password of at least 12 characters.");
  }

  const client = await pool.connect();

  try {
    const email = parsed.data.email.toLowerCase();
    const passwordHash = await hashPassword(parsed.data.password);

    await client.query("BEGIN");

    const inserted = await client.query(
      `INSERT INTO users (full_name, email, password_hash, role)
       VALUES ($1, $2, $3, 'traveler')
       RETURNING id, full_name, email, role, created_at`,
      [parsed.data.fullName, email, passwordHash]
    );

    const user = inserted.rows[0];
    const refreshToken = await createRefreshSession(client, user, req);

    await client.query(
      `INSERT INTO audit_logs
        (actor_id, entity_type, entity_id, action, metadata, request_id)
       VALUES ($1, 'user', $1, 'user_registered', $2::jsonb, $3)`,
      [
        user.id,
        JSON.stringify({ role: "traveler" }),
        req.requestId
      ]
    );

    await client.query("COMMIT");

    return res.status(201).json({
      ...authResponse(user, refreshToken, res),
      requestId: req.requestId
    });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});

    if (error.code === "23505") {
      return responseError(res, req, 409, "EMAIL_ALREADY_REGISTERED",
        "An account with this email already exists.");
    }

    return next(error);
  } finally {
    client.release();
  }
});

// LOGIN
router.post("/auth/login", loginRateLimit, async (req, res, next) => {
  const parsed = loginSchema.safeParse(req.body);

  if (!parsed.success) {
    return responseError(res, req, 400, "VALIDATION_ERROR",
      "Provide a valid email and password.");
  }

  const client = await pool.connect();

  try {
    const result = await client.query(
      `SELECT id, full_name, email, password_hash, role, is_active, created_at
       FROM users
       WHERE LOWER(email) = LOWER($1)
       LIMIT 1`,
      [parsed.data.email]
    );

    const user = result.rows[0];
    const valid = user
      ? await verifyPassword(parsed.data.password, user.password_hash)
      : false;

    if (!user || !valid || !user.is_active) {
      return responseError(res, req, 401, "INVALID_CREDENTIALS",
        "Email or password is incorrect.");
    }

    attempts.delete(`${req.ip || "unknown"}:${parsed.data.email.toLowerCase()}`);

    await client.query("BEGIN");

    const refreshToken = await createRefreshSession(client, user, req);

    await client.query(
      `INSERT INTO audit_logs
        (actor_id, entity_type, entity_id, action, metadata, request_id)
       VALUES ($1, 'user', $1, 'user_login', '{}'::jsonb, $2)`,
      [user.id, req.requestId]
    );

    await client.query("COMMIT");

    return res.json({
      ...authResponse(user, refreshToken, res),
      requestId: req.requestId
    });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    return next(error);
  } finally {
    client.release();
  }
});

// REFRESH â€” one-time rotation. Previous refresh token is revoked.
router.post("/auth/refresh", async (req, res, next) => {
  if (!requireCsrf(req, res)) return;

  const refreshToken = readCookie(req, REFRESH_COOKIE);
  const parsed = refreshSchema.safeParse({ refreshToken });

  if (!parsed.success) {
    clearAuthCookies(res);
    return responseError(res, req, 401, "INVALID_REFRESH_TOKEN",
      "A valid refresh session is required.");
  }

  const client = await pool.connect();

  try {
    const oldHash = hashToken(parsed.data.refreshToken);

    await client.query("BEGIN");

    const result = await client.query(
      `SELECT rt.id AS token_id, rt.user_id, rt.expires_at, rt.revoked_at,
              u.id, u.full_name, u.email, u.role, u.is_active, u.created_at
       FROM refresh_tokens rt
       JOIN users u ON u.id = rt.user_id
       WHERE rt.token_hash = $1
       FOR UPDATE OF rt`,
      [oldHash]
    );

    const row = result.rows[0];

    if (!row || row.revoked_at || new Date(row.expires_at) <= new Date() || !row.is_active) {
      await client.query("ROLLBACK");
      return responseError(res, req, 401, "REFRESH_TOKEN_REJECTED",
        "The refresh token is expired, revoked or invalid.");
    }

    const user = {
      id: row.user_id,
      full_name: row.full_name,
      email: row.email,
      role: row.role,
      created_at: row.created_at
    };

    const replacement = newRefreshToken();
    const replacementHash = hashToken(replacement);

    await client.query(
      `UPDATE refresh_tokens
       SET revoked_at = NOW(), replaced_by_token_hash = $2
       WHERE id = $1 AND revoked_at IS NULL`,
      [row.token_id, replacementHash]
    );

    await client.query(
      `INSERT INTO refresh_tokens
        (user_id, token_hash, expires_at, user_agent, ip_address)
       VALUES
        ($1, $2, NOW() + ($3 * INTERVAL '1 day'), $4, $5)`,
      [
        user.id,
        replacementHash,
        REFRESH_TTL_DAYS,
        String(req.get("user-agent") || "").slice(0, 500),
        req.ip || null
      ]
    );

    await client.query(
      `INSERT INTO audit_logs
        (actor_id, entity_type, entity_id, action, metadata, request_id)
       VALUES ($1, 'user', $1, 'refresh_token_rotated', '{}'::jsonb, $2)`,
      [user.id, req.requestId]
    );

    await client.query("COMMIT");

    return res.json({
      ...authResponse(user, replacement, res),
      requestId: req.requestId
    });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    return next(error);
  } finally {
    client.release();
  }
});

// LOGOUT â€” revokes the supplied refresh token.
router.post("/auth/logout", async (req, res, next) => {
  if (!requireCsrf(req, res)) return;

  const refreshToken = readCookie(req, REFRESH_COOKIE);
  const parsed = refreshSchema.safeParse({ refreshToken });

  if (!parsed.success) {
    clearAuthCookies(res);
    return res.json({
      data: { loggedOut: true },
      requestId: req.requestId
    });
  }

  try {
    await pool.query(
      `UPDATE refresh_tokens
       SET revoked_at = COALESCE(revoked_at, NOW())
       WHERE token_hash = $1`,
      [hashToken(parsed.data.refreshToken)]
    );

    clearAuthCookies(res);
    return res.json({
      data: { loggedOut: true },
      requestId: req.requestId
    });
  } catch (error) {
    return next(error);
  }
});

// CURRENT ACCOUNT
router.get("/auth/me", authenticate, (req, res) => {
  return res.json({
    data: { user: req.user },
    requestId: req.requestId
  });
});

// PROPERTY MANAGER â€” only properties assigned to the authenticated manager.
router.get(
  "/manager/properties",
  authenticate,
  requireRoles("property_manager", "platform_admin"),
  async (req, res, next) => {
    try {
      const result = await pool.query(
        `SELECT id, name, slug, city, country, star_rating, is_active
         FROM properties
         WHERE ($1::text = 'platform_admin' OR manager_id = $2)
         ORDER BY created_at DESC
         LIMIT 100`,
        [req.user.role, req.user.id]
      );

      return res.json({
        data: result.rows,
        requestId: req.requestId
      });
    } catch (error) {
      return next(error);
    }
  }
);

// PLATFORM ADMIN â€” never returns password hashes or refresh tokens.
router.get(
  "/admin/users",
  authenticate,
  requireRoles("platform_admin"),
  async (req, res, next) => {
    try {
      const result = await pool.query(
        `SELECT id, full_name, email, role, is_active, created_at
         FROM users
         ORDER BY created_at DESC
         LIMIT 200`
      );

      return res.json({
        data: result.rows,
        requestId: req.requestId
      });
    } catch (error) {
      return next(error);
    }
  }
);

export default router;