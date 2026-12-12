import test from "node:test";
import assert from "node:assert/strict";

const base = process.env.TEST_API_URL || "http://127.0.0.1:14011";
const unique = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const email = `security-${unique}@example.test`;
const password = "TripSphere-Secure-Test-2026!";

let cookieJar = "";

function cookieValue(name, source = cookieJar) {
  const item = source.split(";").map(value => value.trim())
    .find(value => value.startsWith(`${name}=`));
  return item ? item.slice(name.length + 1) : "";
}

async function request(path, options = {}) {
  const headers = {
    "content-type": "application/json",
    ...(cookieJar ? { cookie: cookieJar } : {}),
    ...(options.headers || {})
  };

  const csrf = cookieValue("ts_csrf");
  if (csrf && !headers["X-CSRF-Token"] && !headers["x-csrf-token"]) {
    headers["X-CSRF-Token"] = decodeURIComponent(csrf);
  }

  const response = await fetch(`${base}${path}`, {
    ...options,
    headers
  });

  const setCookies = typeof response.headers.getSetCookie === "function"
    ? response.headers.getSetCookie()
    : [response.headers.get("set-cookie")].filter(Boolean);

  for (const item of setCookies) {
    const pair = item.split(";")[0];
    const name = pair.split("=")[0];
    const value = pair.split("=").slice(1).join("=");

    const existing = cookieJar.split(";").map(v => v.trim())
      .filter(v => v && !v.startsWith(`${name}=`));

    if (!/Max-Age=0/i.test(item) && value) existing.push(pair);
    cookieJar = existing.join("; ");
  }

  let body = {};
  try {
    body = await response.json();
  } catch {}

  return { response, body, setCookies };
}

test("registration creates traveler and sets HttpOnly refresh cookie", async () => {
  cookieJar = "";
  const result = await request("/api/v1/auth/register", {
    method: "POST",
    body: JSON.stringify({
      fullName: "Security Test User",
      email,
      password,
      role: "platform_admin"
    })
  });

  assert.equal(result.response.status, 201);
  assert.equal(result.body.data.user.role, "traveler");
  assert.ok(result.body.data.accessToken);
  assert.equal(result.body.data.refreshToken, undefined);
  assert.ok(result.body.data.csrfToken);
  assert.ok(result.setCookies.some(value => /ts_refresh=.*HttpOnly/i.test(value)));
  assert.ok(result.setCookies.some(value => /ts_csrf=/i.test(value)));
});

test("weak password registration is rejected", async () => {
  const { response } = await request("/api/v1/auth/register", {
    method: "POST",
    body: JSON.stringify({
      fullName: "Weak Password",
      email: `weak-${unique}@example.test`,
      password: "123"
    })
  });
  assert.equal(response.status, 400);
});

test("duplicate email registration is rejected", async () => {
  const { response } = await request("/api/v1/auth/register", {
    method: "POST",
    body: JSON.stringify({
      fullName: "Duplicate User",
      email,
      password
    })
  });
  assert.equal(response.status, 409);
});

test("login returns access token and rotates browser session cookies", async () => {
  const result = await request("/api/v1/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password })
  });
  assert.equal(result.response.status, 200);
  assert.ok(result.body.data.accessToken);
  assert.equal(result.body.data.refreshToken, undefined);
  assert.ok(cookieValue("ts_refresh"));
  assert.ok(cookieValue("ts_csrf"));
});

test("incorrect password is rejected", async () => {
  const { response } = await request("/api/v1/auth/login", {
    method: "POST",
    body: JSON.stringify({
      email,
      password: "Definitely-Wrong-Password!"
    })
  });
  assert.equal(response.status, 401);
});

test("current account requires bearer authentication", async () => {
  const previous = cookieJar;
  cookieJar = "";
  const { response } = await request("/api/v1/auth/me");
  cookieJar = previous;
  assert.equal(response.status, 401);
});

test("traveler can access own profile", async () => {
  const login = await request("/api/v1/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password })
  });

  const token = login.body.data.accessToken;
  const { response, body } = await request("/api/v1/auth/me", {
    headers: { authorization: `Bearer ${token}` }
  });

  assert.equal(response.status, 200);
  assert.equal(body.data.user.role, "traveler");
  assert.equal(body.data.user.email, email);
});

test("traveler is denied platform admin endpoint", async () => {
  const login = await request("/api/v1/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password })
  });

  const { response } = await request("/api/v1/admin/users", {
    headers: { authorization: `Bearer ${login.body.data.accessToken}` }
  });
  assert.equal(response.status, 403);
});

test("refresh rotation requires CSRF and replaces refresh cookie", async () => {
  const login = await request("/api/v1/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password })
  });

  const oldRefresh = cookieValue("ts_refresh");
  const oldCsrf = decodeURIComponent(cookieValue("ts_csrf"));
  assert.ok(oldRefresh);
  assert.ok(oldCsrf);

  const rotated = await request("/api/v1/auth/refresh", {
    method: "POST",
    headers: { "X-CSRF-Token": oldCsrf },
    body: JSON.stringify({})
  });

  assert.equal(rotated.response.status, 200);
  assert.ok(rotated.body.data.accessToken);
  assert.equal(rotated.body.data.refreshToken, undefined);
  assert.notEqual(cookieValue("ts_refresh"), oldRefresh);

  // CSRF cookie rotates together with the refresh token.
  // Replay the old refresh token using the CURRENT valid CSRF token.
  const currentCsrf = decodeURIComponent(cookieValue("ts_csrf"));
  assert.ok(currentCsrf);
  assert.notEqual(currentCsrf, oldCsrf);

  const replay = await request("/api/v1/auth/refresh", {
    method: "POST",
    headers: {
      cookie: `ts_refresh=${oldRefresh}; ts_csrf=${encodeURIComponent(currentCsrf)}`,
      "X-CSRF-Token": currentCsrf
    },
    body: JSON.stringify({})
  });

  assert.equal(replay.response.status, 401);
});

test("refresh rejects missing CSRF token", async () => {
  const login = await request("/api/v1/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password })
  });

  const { response } = await request("/api/v1/auth/refresh", {
    method: "POST",
    headers: { "X-CSRF-Token": "invalid-csrf-token" },
    body: JSON.stringify({})
  });

  assert.equal(response.status, 403);
});

test("logout revokes refresh cookie session", async () => {
  await request("/api/v1/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password })
  });

  const token = cookieValue("ts_refresh");
  const csrf = decodeURIComponent(cookieValue("ts_csrf"));

  const logout = await request("/api/v1/auth/logout", {
    method: "POST",
    headers: { "X-CSRF-Token": csrf },
    body: JSON.stringify({})
  });

  assert.equal(logout.response.status, 200);

  const replay = await request("/api/v1/auth/refresh", {
    method: "POST",
    headers: {
      cookie: `ts_refresh=${token}; ts_csrf=${encodeURIComponent(csrf)}`,
      "X-CSRF-Token": csrf
    },
    body: JSON.stringify({})
  });

  assert.equal(replay.response.status, 401);
});