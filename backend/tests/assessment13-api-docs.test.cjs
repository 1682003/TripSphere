"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const directory = path.resolve(__dirname, "../../docs/api");

function readJson(file) {
  return JSON.parse(fs.readFileSync(path.join(directory, file), "utf8"));
}

test("Express OpenAPI specification is valid JSON and OpenAPI 3.1", () => {
  const spec = readJson("openapi-express.json");
  assert.equal(spec.openapi, "3.1.0");
  assert.ok(spec.info.title);
  assert.ok(Object.keys(spec.paths).length > 0);
});

test("Pricing and search OpenAPI specifications exist", () => {
  assert.equal(readJson("openapi-pricing.json").openapi, "3.1.0");
  assert.equal(readJson("openapi-search.json").openapi, "3.1.0");
});

test("Postman collection uses v2.1 schema and contains requests", () => {
  const collection = readJson("tripsphere-postman-collection.json");
  assert.ok(collection.info.schema.includes("collection/v2.1.0"));
  assert.ok(collection.item.length > 0);
    const variableNames = collection.variable.map(v => v.key);
  assert.ok(variableNames.includes("expressBaseUrl"));
  assert.ok(variableNames.includes("pricingBaseUrl"));
  assert.ok(variableNames.includes("searchBaseUrl"));
});

test("Express operations include source traceability", () => {
  const spec = readJson("openapi-express.json");
  let count = 0;

  for (const pathItem of Object.values(spec.paths)) {
    for (const [method, operation] of Object.entries(pathItem)) {
      if (!["get", "post", "put", "patch", "delete", "head", "options"].includes(method)) {
        continue;
      }

      count++;
      assert.ok(operation.operationId);
      assert.ok(operation["x-source-file"]);
      assert.ok(Number.isInteger(operation["x-source-line"]));
    }
  }

  assert.ok(count > 0);
});

test("Required generated documentation files exist", () => {
  const files = [
    "openapi-express.json",
    "openapi-pricing.json",
    "openapi-search.json",
    "tripsphere-postman-collection.json",
    "express-endpoint-inventory.md",
    "pricing-endpoint-inventory.md",
    "search-endpoint-inventory.md",
    "domain-coverage-matrix.md",
    "generation-summary.json"
  ];

  for (const file of files) {
    const full = path.join(directory, file);
    assert.ok(fs.existsSync(full), `${file} missing`);
    assert.ok(fs.statSync(full).size > 0, `${file} empty`);
  }
});

test("Domain matrix includes required reservation domains", () => {
  const matrix = fs.readFileSync(
    path.join(directory, "domain-coverage-matrix.md"),
    "utf8"
  );

  for (const name of [
    "Property search",
    "Availability",
    "Inventory holds",
    "Reservations",
    "Payments",
    "Cancellation",
    "Refunds",
    "Property inventory"
  ]) {
    assert.ok(matrix.includes(name), `${name} missing`);
  }
});