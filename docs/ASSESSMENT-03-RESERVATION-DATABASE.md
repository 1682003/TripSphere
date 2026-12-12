# Assessment 03 — Reservation Database

## Implementation
TripSphere uses PostgreSQL as its reservation system of record.

## Core tables
- users
- properties
- room_types
- room_inventory
- rate_plans
- guests
- inventory_holds
- reservations
- payment_transactions
- cancellation_policies
- refunds
- notifications
- audit_logs

## Integrity controls
The schema uses UUID primary keys, foreign keys, unique constraints, CHECK constraints, NOT NULL constraints and indexes.

## Migration workflow
The migration runner:
- Discovers ordered SQL migration files.
- Uses a PostgreSQL advisory lock.
- Calculates SHA-256 checksums.
- Rejects changes to previously applied migrations.
- Records applied migrations in schema_migrations.
- Runs each migration transactionally.

## Inventory integrity
Availability is calculated across each night of a stay. Active, unexpired holds and reservations that consume inventory must be considered. Reservation and hold transitions must remain transactional.

## Verification
The local verification batch records:
- Application table count.
- Required table presence.
- Constraint inventory.
- Index inventory.
- Migration history.
- Synthetic seed-data counts.
- Backend automated tests.
- Health and property API smoke tests.

## Data recovery disclosure
The earlier Docker database volume was unavailable. This database was initialized from the repository schema and synthetic seed data. This does not restore previous live reservation, guest or payment records.

## Payment boundary
Payment processing is sandbox-only. No real payment provider or real-money transaction is implemented.

## Daily inventory ledger — migration 0003

- `room_inventory` is maintained per room type and stay date.
- Migration `0003_daily_room_inventory.sql` backfills a rolling 365-day window.
- Active, unexpired holds reduce daily available units.
- Confirmed, checked-in and completed reservations reduce daily available units.
- Converted holds are not counted separately from their confirmed reservation.
- Hold creation, hold expiry, hold conversion, reservation confirmation and cancellation synchronize the affected dates through PostgreSQL triggers.
- Inventory synchronization uses a transaction-scoped advisory lock per room type.
- Availability reads reconcile the requested date range before returning daily ledger rows.
- Existing reservations and holds are preserved during backfill.
- Applied migrations 0001 and 0002 are not modified.
## Final Inventory Lifecycle Regression

The daily inventory lifecycle regression was executed successfully against the PostgreSQL database.

Verified scenarios:
- Creating an active inventory hold decreases available inventory.
- Releasing the active hold restores available inventory.
- Cancelling a confirmed reservation restores available inventory.
- The regression runs inside a transaction and ends with ROLLBACK, preserving the existing database records.

Verification results:
- PostgreSQL regression exit code: 0
- Hold creation/release assertion: PASS
- Confirmed reservation cancellation assertion: PASS
- Inventory consistency mismatches: 0
- Active inventory holds after test: 0
- Backend health: healthy

Evidence:
- evidence/final-verification/inventory-lifecycle-final.txt
- evidence/final-verification/inventory-lifecycle-errors.txt

Note: These regression checks validate the tested lifecycle transitions. They do not independently establish race-free behavior under concurrent booking load.
