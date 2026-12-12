# Assessment 13 â€” Travel API Documentation

## Objective

Document property search, availability, inventory holds, reservations, payments, cancellation, refunds and property inventory contracts.

## Deliverables

The `docs/api/` directory contains OpenAPI 3.1 specifications for Express, pricing and search, a Postman collection, source-linked endpoint inventories, a domain coverage matrix and a generation summary.

## Service boundaries

- Express is the primary booking and reservation business API.
- PostgreSQL is the authoritative system of record.
- Pricing FastAPI owns pricing calculations.
- Search FastAPI owns search, ranking and analytics.

## Generation

Run `node scripts/generate-api-docs.cjs` from the repository root.

## Automated validation

Run `node --test tests/assessment13-api-docs.test.cjs` from the backend directory.

## Accuracy and limitations

The generated inventory records source route declarations and source locations.

Generic request and response descriptions are not verified field-level contracts. Consult source handlers and validators for exact fields, authorization, status codes, error formats, idempotency behavior and state transitions.

Postman request bodies include TODO placeholders where a body is expected. Replace them with source-verified examples before treating the collection as an executable integration suite.

## Evidence

See `evidence/assessment-13/`.