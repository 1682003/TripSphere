import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("home page exposes destination search and travel modules", () => {
  const source = read("app/page.tsx");

  assert.match(source, /PropertySearch/);
  assert.match(source, /Explore properties/);
  assert.match(source, /Property manager portal/);
});

test("search page uses backend property API and filters", () => {
  const source = read("app/search/page.tsx");

  assert.match(source, /getProperties/);
  assert.match(source, /minimumRating/);
  assert.match(source, /maxPrice/);
  assert.match(source, /price-low/);
  assert.match(source, /role="alert"/);
});

test("property details page supports room selection and dates", () => {
  const source = read("app/properties/[id]/page.tsx");

  assert.match(source, /getProperty/);
  assert.match(source, /getRoomTypes/);
  assert.match(source, /type="date"/);
  assert.match(source, /selectedRoom/);
  assert.match(source, /\/checkout/);
});

test("checkout validates traveler information and creates sandbox reservations", () => {
  const source = read("app/checkout/page.tsx");

  assert.match(source, /traveler-name/);
  assert.match(source, /traveler-email/);
  assert.match(source, /traveler-phone/);
  assert.match(source, /Check-out must be after check-in/);
  assert.match(source, /createBooking/);
  assert.match(source, /paySandbox/);
  assert.match(source, /idempotency/i);
});

test("guest booking lookup and manager portal pages exist", () => {
  const account = read("app/account/page.tsx");
  assert.match(account, /Your booking/);
  assert.match(account, /lookupBooking/);
  assert.match(account, /Guest lookup is not user authentication/);
  assert.match(read("app/manager/page.tsx"), /PROPERTY DIRECTORY/);
});

test("API client uses the existing TripSphere backend routes", () => {
  const source = read("lib/api.ts");

  assert.match(source, /\/api\/v1\/properties/);
  assert.match(source, /\/api\/v1\/room-types/);
});

