# TripSphere API Documentation

## Service base URLs

| Service | Base URL |
|---|---|
| Express booking API | http://127.0.0.1:14011 |
| Pricing FastAPI | http://127.0.0.1:18002 |
| Search FastAPI | http://127.0.0.1:18003 |

## Generated artifacts

- `openapi-express.json`
- `openapi-pricing.json`
- `openapi-search.json`
- `tripsphere-postman-collection.json`
- Express, pricing and search endpoint inventories
- Domain coverage matrix
- Generation summary

## Regenerate

From repository root:

    node scripts/generate-api-docs.cjs

## Validate

From repository root:

    Push-Location backend
    node --test tests/assessment13-api-docs.test.cjs
    Pop-Location

## Postman

Import `tripsphere-postman-collection.json` into Postman. Configure `baseUrl` for the target service.

POST, PUT and PATCH requests contain TODO bodies. Replace them with request examples verified against source handlers and validators before using them as integration tests.

## Contract accuracy

The generator extracts route declarations and source locations. Generic request and response schemas are not complete business contracts.

Source handlers, validators and runtime FastAPI OpenAPI schemas are authoritative for exact fields and behavior.

Verify authentication, authorization, pagination, idempotency, error responses and reservation state transitions before publishing external client contracts.

Use synthetic data and sandbox integrations only. Do not store real credentials or tokens in the collection.
## Postman service variables

Configure these collection variables for the relevant services:

- `expressBaseUrl` — Express booking API, default local port 14011.
- `pricingBaseUrl` — Pricing service, default local port 18002.
- `searchBaseUrl` — Search service, default local port 18003.

## Source contract review

See `source-contract-review.md` for source-linked route inventories,
contract verification requirements and known documentation limitations.