# Assessment 07 — Reservation Consistency Engine

## Implemented controls

- Room-type advisory transaction locks serialize inventory hold creation.
- Hold idempotency keys are serialized before lookup, preventing simultaneous identical requests from creating duplicate holds.
- A repeated idempotency key with a different room/date/quantity payload returns HTTP 409.
- Expired-hold cleanup is scoped to the requested room type and overlapping stay dates.
- Existing reservation creation also scopes expiry cleanup to its room type and stay.
- Daily inventory remains maintained by the existing PostgreSQL migration triggers.
- Existing applied migrations were not edited.

## Automated verification

The backend test suite includes concurrent API-level tests for:

1. Two independent hold requests competing for the final available room: exactly one must succeed and one must receive HTTP 409.
2. Two simultaneous requests using the same idempotency key: both responses must refer to the same hold, and only one database row may exist.
3. Reusing an idempotency key with a different payload: HTTP 409 `IDEMPOTENCY_CONFLICT`.

The test suite also retains the existing reservation, payment, authentication, and lifecycle regression tests.

## Consistency boundaries and limitations

- The advisory-lock protocol protects application booking paths that use the same PostgreSQL locking convention. Direct SQL writes that bypass the application protocol are not covered by the API concurrency test.
- The tests exercise the configured local Docker-backed API and database, not a multi-region production deployment.
- Payment remains sandbox-only.
- These tests do not constitute a formal database isolation proof, independent penetration test, or production load certification.
- The existing inventory refresh function clamps its displayed availability at zero. The concurrency test therefore also checks that only one hold is created, rather than relying on the clamped number alone.

## Verification status

BLOCKED — the initial automated run did not pass.

The three new consistency tests failed before exercising their assertions because
their direct PostgreSQL pool connection did not receive a string password.
The existing backend tests passed 22/22. The live API health endpoint remained healthy.

The concurrency and idempotency assertions are NOT yet verified.
