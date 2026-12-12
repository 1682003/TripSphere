# Assessment 05 — Pricing Engine Verification

Date: 2026-12-13 01:09:11

Pricing container: tripsphere-pricing
Python: Python 3.12.16
Test command: docker exec tripsphere-pricing python -m pytest -v
Test exit code: 0

Health status: healthy
Sample calculation total: 1980.00
Cancellation fee: 125.00
Cancellation refund: 875.00

Benchmark:
- Requests: 50
- Average HTTP round-trip: 48.103 ms
- P95 HTTP round-trip: 50.798 ms

OpenAPI version: 1.1.0
OpenAPI paths: /health, /, /api/v1/pricing/calculate, /api/v1/pricing/cancellation-fee

Limitations:
- No live currency conversion.
- No legal tax determination.
- No persistent rate-plan database.
- Cancellation calculation does not execute refunds.