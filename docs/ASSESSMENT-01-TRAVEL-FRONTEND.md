# TripSphere — Assessment 01: Travel Frontend and Guest Booking

## Implemented modules

1. Destination and property search.
2. Property details and room selection.
3. Date and guest selection.
4. Property-specific room API filtering.
5. Guest checkout and reservation creation.
6. Server-side date, guest capacity and room validation.
7. Transactional reservation persistence.
8. Room inventory checks with transaction-level advisory locking.
9. Temporary room holds with 15-minute expiry.
10. Idempotent reservation creation.
11. Pricing service integration.
12. Sandbox payment transaction records.
13. Reservation confirmation after sandbox payment.
14. Guest booking lookup using email and booking reference.
15. Search, loading, empty, validation and API error states.

## Architecture

- Next.js App Router: frontend routes and pages.
- React and TypeScript: interactive user interface and API contracts.
- Express: authoritative booking and property APIs.
- PostgreSQL: reservations, guests, holds, payments and audit logs.
- FastAPI: pricing calculations.
- Redis: available infrastructure; not required for the synchronous booking path.

## API endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| GET | /health | Backend and database health |
| GET | /api/v1/properties | Search and filter properties |
| GET | /api/v1/properties/:id | Property details |
| GET | /api/v1/room-types?propertyId=:id | Property-specific room types |
| POST | /api/v1/reservations | Create guest reservation |
| POST | /api/v1/reservations/:id/sandbox-payment | Simulate payment and confirm |
| POST | /api/v1/reservations/lookup | Retrieve booking with email/reference |

## Reservation behavior

- Reservation creation requires an Idempotency-Key header.
- Duplicate requests with the same key return the original reservation.
- Room availability is checked under a PostgreSQL transaction.
- A PostgreSQL advisory transaction lock serializes booking attempts for the same room type.
- Active temporary holds expire after 15 minutes.
- Pending reservations do not become confirmed until sandbox payment succeeds.
- Sandbox payment marks the payment record captured and the reservation confirmed.
- No real payment provider or real financial transaction is used.

## Inventory model

The current implementation uses room_types.total_rooms as the available capacity baseline and subtracts overlapping active holds and confirmed/check-in/completed reservations.

The room_inventory table is not yet used as a date-by-date authoritative inventory ledger. A production deployment should migrate availability checks to a fully maintained daily inventory ledger and implement hold-expiry cleanup jobs.

## Security and scope boundaries

- Guest booking is supported.
- Authenticated user sessions, account registration, password login, JWT refresh and server-side RBAC are not implemented by this assessment batch.
- Guest lookup requires both booking email and booking reference. This is not equivalent to authenticated account access.
- Sandbox payment does not collect card details and does not charge money.
- Property manager UI is not evidence of manager authorization.
- Production deployment requires authentication, rate limiting, abuse protection, email verification and payment-provider integration.

## Configuration

Backend container:
- DATABASE_URL
- PRICING_SERVICE_URL=http://pricing-service:8001
- CORS_ORIGIN

Frontend:
- NEXT_PUBLIC_API_BASE_URL=http://localhost:14011

## Automated tests

Backend:
- API health and metadata.
- Property search validation.
- Invalid route handling.
- Guest reservation creation.
- Idempotency replay.
- Sandbox payment confirmation.
- Booking lookup.
- Invalid stay dates and invalid lookup input.

Pricing:
- Health.
- Basic calculation.
- Discount and tax calculation.
- Invalid nights.
- Negative price validation.

Frontend:
- Lint and production build.
- Existing frontend tests should be run separately where configured.

## Local verification

From project root:

    docker compose config --quiet
    docker compose up -d --build backend frontend
    npm --prefix backend test
    npm --prefix frontend run lint
    npm --prefix frontend run build

Pricing tests can be run inside the pricing container if pytest is installed:

    docker compose exec pricing-service pytest -q

## Assessment status

Implementation is subject to successful execution of the automated tests and manual browser verification. Do not claim production readiness based solely on container health or successful builds.
