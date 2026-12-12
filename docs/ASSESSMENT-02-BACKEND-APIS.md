# Assessment 02 — Backend APIs

## Implemented API capabilities

- Property search and property details
- Room type listing
- Night-by-night room availability
- Inventory holds with expiry and idempotency
- Guest reservation creation
- Sandbox payment confirmation
- Booking lookup
- Reservation cancellation
- Policy-based sandbox refund
- Guest itinerary retrieval

## Important implementation boundaries

Availability is calculated per night using room capacity, active unexpired
inventory holds, and confirmed/checked-in/completed reservations.

Inventory holds expire after 15 minutes. Repeated requests using the same
Idempotency-Key return the existing hold.

Payment is sandbox-only. No real payment gateway or real money movement is
implemented.

Cancellation of a captured payment requires an active cancellation policy.
The policy JSON must contain a numeric `refund_percent` between 0 and 100.
If the policy is missing or invalid, cancellation is rejected without
changing the reservation.

Refund processing is simulated and uses the configured refund percentage.
It does not contact a real payment provider.

The current database has no seeded cancellation policies. Therefore paid
confirmed reservations are intentionally protected from cancellation/refund
until a valid policy is configured. Do not invent a refund percentage.

Guest lifecycle endpoints require the reservation UUID, booking reference,
and matching guest email. This is guest-level verification, not a replacement
for the role-based authentication and authorization work in Assessment 04.

## Main routes

- GET `/api/v1/properties`
- GET `/api/v1/properties/:id`
- GET `/api/v1/room-types`
- GET `/api/v1/availability`
- POST `/api/v1/inventory-holds`
- POST `/api/v1/reservations`
- POST `/api/v1/reservations/:id/sandbox-payment`
- POST `/api/v1/reservations/lookup`
- POST `/api/v1/reservations/:id/cancel`
- POST `/api/v1/reservations/:id/refund`
- GET `/api/v1/reservations/:id/itinerary`

## Validation

Run backend tests from inside the backend container:

`docker compose exec -T -e TEST_API_URL=http://127.0.0.1:4000 backend node --test tests/*.test.js`

This assessment is not considered fully verified until the build, automated
tests, live API checks, database checks, and documentation review all pass.