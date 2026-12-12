import { test, expect } from "@playwright/test";

const properties = [
  {
    id: "a12-property-1",
    name: "Indore Garden Hotel",
    city: "Indore",
    country: "India",
    description: "A comfortable synthetic test property.",
    starting_price: 1800,
    rating: 4.2,
    image_url: "https://example.com/hotel.jpg",
  },
  {
    id: "a12-property-2",
    name: "Mumbai City Suites",
    city: "Mumbai",
    country: "India",
    description: "A synthetic city property.",
    starting_price: 6500,
    rating: 4.8,
    image_url: "https://example.com/mumbai.jpg",
  },
  {
    id: "a12-property-3",
    name: "Indore Premium Stay",
    city: "Indore",
    country: "India",
    description: "Another synthetic test property.",
    starting_price: 8500,
    rating: 4.7,
    image_url: "https://example.com/premium.jpg",
  },
];

async function mockProperties(page, rows = properties) {
  await page.route("**/api/v1/properties**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data: rows }),
    });
  });
}

test("01 - homepage renders core TripSphere content", async ({ page }) => {
  await page.goto("/");

  await expect(
    page.getByRole("heading", { name: /find a stay/i })
  ).toBeVisible();

  await expect(
    page.getByRole("navigation", { name: "Main navigation" })
  ).toBeVisible();

  await expect(
    page.getByRole("link", { name: /tripSphere/i }).first()
  ).toBeVisible();

  await expect(
    page.getByRole("button", { name: "Search stays" })
  ).toBeVisible();
});

test("02 - main navigation opens search and account pages", async ({ page }) => {
  await page.goto("/");

  await page.getByRole("navigation", { name: "Main navigation" })
    .getByRole("link", { name: "Explore stays" })
    .click();

  await expect(page).toHaveURL(/\/search$/);
  await expect(
    page.getByRole("heading", { name: "Explore properties" })
  ).toBeVisible();

  await page.goto("/");

  await page.getByRole("navigation", { name: "Main navigation" })
    .getByRole("link", { name: "My account" })
    .click();

  await expect(page).toHaveURL(/\/account$/);
  await expect(
    page.getByRole("heading", { name: "Your TripSphere account" })
  ).toBeVisible();
});

test("03 - search rejects an empty destination", async ({ page }) => {
  await page.goto("/");

  await page.getByRole("button", { name: "Search stays" }).click();

  await expect(
    page.locator(".form-error[role=alert], .error-state[role=alert]")
  ).toContainText("Please enter a destination.");

  await expect(page).toHaveURL("/");
});

test("04 - search rejects invalid date ranges", async ({ page }) => {
  await page.goto("/");

  await page.getByLabel("Where are you going?").fill("Indore");
  await page.getByLabel("Check-in").fill("2027-02-10");
  await page.getByLabel("Check-out").fill("");

  await page.getByRole("button", { name: "Search stays" }).click();

  await expect(page.locator(".form-error[role=alert], .error-state[role=alert]"))
    .toContainText("Please select a check-out date.");

  await expect(page).toHaveURL("/");
});

test("05 - search displays properties and applies price and rating filters", async ({ page }) => {
  await mockProperties(page);

  await page.goto("/search?destination=Indore");

  await expect(
    page.getByRole("heading", { name: "Explore properties" })
  ).toBeVisible();

  await expect(page.getByText("2 properties")).toBeVisible();
  await expect(page.getByText("Indore Garden Hotel")).toBeVisible();
  await expect(page.getByText("Indore Premium Stay")).toBeVisible();
  await expect(page.getByText("Mumbai City Suites")).toHaveCount(0);

  await page.getByLabel("Maximum nightly price").selectOption("2000");

  await expect(page.getByText("1 properties")).toBeVisible();
  await expect(page.getByText("Indore Garden Hotel")).toBeVisible();

  await page.getByRole("button", { name: "Reset filters" }).click();

  await expect(page.getByText("2 properties")).toBeVisible();
});

test("06 - search displays a useful API failure state", async ({ page }) => {
  await page.route("**/api/v1/properties**", async (route) => {
    await route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({
        error: { message: "Synthetic service unavailable." },
      }),
    });
  });

  await page.goto("/search");

  await expect(page.locator(".form-error[role=alert], .error-state[role=alert]"))
    .toContainText("We couldn't load properties.");

  await expect(page.locator(".form-error[role=alert], .error-state[role=alert]"))
    .toContainText("Synthetic service unavailable.");
});

test("07 - property detail validates dates before checkout navigation", async ({ page }) => {
  await page.route("**/api/v1/properties/a12-property-1", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        data: properties[0],
      }),
    });
  });

  await page.route("**/api/v1/room-types**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        data: [
          {
            id: "a12-room-1",
            property_id: "a12-property-1",
            name: "Standard Room",
            capacity: 2,
            price_per_night: 1800,
          },
        ],
      }),
    });
  });

  await page.goto("/properties/a12-property-1");

  await expect(
    page.getByRole("heading", { name: "Indore Garden Hotel", exact: true })
  ).toBeVisible();

  await page.getByRole("button", { name: "Continue to checkout" }).click();

  await expect(page.locator(".form-error[role=alert], .error-state[role=alert]"))
    .toContainText("Choose valid check-in and check-out dates.");

  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);

  const nextDay = new Date(tomorrow);
  nextDay.setDate(nextDay.getDate() + 1);

  const format = (date) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  };

  await page.getByLabel("Check-in").fill(format(tomorrow));
  await page.getByLabel("Check-out").fill(format(nextDay));

  await page.getByRole("button", { name: "Continue to checkout" }).click();

  await expect(page).toHaveURL(/\/checkout\?/);
});

test("08 - checkout refuses incomplete stay details", async ({ page }) => {
  await page.goto("/checkout");

  await expect(
    page.getByRole("heading", { name: "Booking checkout" })
  ).toBeVisible();

  await page.getByLabel("Full name").fill("Synthetic Traveler");
  await page.getByLabel("Email address").fill("traveler@example.test");
  await page.getByLabel("Contact number").fill("9876543210");

  await page.getByRole("button", { name: "Create reservation" }).click();

  await expect(page.locator(".form-error[role=alert], .error-state[role=alert]"))
    .toContainText("Stay details are incomplete.");

  await expect(page.getByText("Sandbox payment only")).toBeVisible();
});

test("09 - registration handles a successful synthetic API response", async ({ page }) => {
  await page.route("**/api/v1/auth/register", async (route) => {
    await route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify({
        data: {
          user: {
            id: "a12-test-user",
            fullName: "Synthetic Traveler",
            email: "traveler@example.test",
            role: "traveler",
          },
          accessToken: "synthetic-test-token",
          tokenType: "Bearer",
          expiresIn: 900,
          csrfToken: "synthetic-csrf",
        },
      }),
    });
  });

  await page.goto("/account");

  await page.getByRole("button", { name: "Register" }).click();

  await page.getByLabel("Full name").fill("Synthetic Traveler");
  await page.locator("#auth-email").fill("traveler@example.test");
  await page.getByLabel("Password").fill("SyntheticPassword123!");

  await page.getByRole("button", { name: "Create account" }).click();

  await expect(
    page.getByRole("heading", { name: "Welcome back" })
  ).toBeVisible();

  await expect(page.getByRole("complementary").getByText("traveler@example.test")).toBeVisible();

  await expect(page.getByRole("status"))
    .toContainText("Your traveler account has been created.");
});

test("10 - manager portal rejects an unauthenticated visitor", async ({ page }) => {
  await page.goto("/manager");

  await expect(
    page.getByRole("heading", { name: "Property manager portal" })
  ).toBeVisible();

  await expect(page.locator(".form-error[role=alert], .error-state[role=alert]"))
    .toContainText("authorized property manager account");
});