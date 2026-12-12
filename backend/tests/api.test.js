import test from "node:test";
import assert from "node:assert/strict";

const BASE = process.env.TEST_API_URL || "http://127.0.0.1:14011";

test("API health endpoint returns a response", async () => {
  const response = await fetch(`${BASE}/health`);
  assert.ok([200, 503].includes(response.status));
  await response.text();
});

test("API metadata endpoint returns TripSphere information", async () => {
  const response = await fetch(`${BASE}/api/v1/meta`);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.platform, "TripSphere");
});

test("Property search rejects invalid page number", async () => {
  const response = await fetch(`${BASE}/api/v1/properties?page=0`);
  assert.equal(response.status, 400);
  await response.text();
});

test("Property search rejects excessive page size", async () => {
  const response = await fetch(`${BASE}/api/v1/properties?limit=1000`);
  assert.equal(response.status, 400);
  await response.text();
});

test("Unknown API route returns 404", async () => {
  const response = await fetch(`${BASE}/api/v1/not-a-real-route`);
  assert.equal(response.status, 404);
  await response.text();
});

