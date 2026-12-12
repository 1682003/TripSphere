# Assessment 05 — Python Pricing Engine

## Technology
Python 3.12, FastAPI, Pydantic 2 and Decimal monetary arithmetic.

## Endpoints
- GET /health
- GET /
- POST /api/v1/pricing/calculate
- POST /api/v1/pricing/cancellation-fee
- GET /docs
- GET /openapi.json

## Pricing features
- Base nightly rate × nights × rooms.
- Seasonal percentage adjustments by date range.
- Occupancy surcharge.
- Included guest allowance and additional guest fees.
- Percentage discounts.
- Configurable tax percentage.
- Percentage and fixed cancellation fees.
- Refund amount calculation.
- INR, USD and EUR currency identifiers.
- Decimal rounding with ROUND_HALF_UP.

## Calculation sequence
1. Calculate base amount.
2. Apply per-night seasonal adjustments.
3. Apply occupancy surcharge.
4. Apply additional guest charges.
5. Apply discount.
6. Calculate tax on discounted taxable amount.
7. Return total.

## Cancellation calculation
The caller supplies booking amount, percentage fee and fixed fee. The combined fee is capped at the booking amount. The service calculates the remaining refund but does not execute a payment refund.

## Example
Input:
{
  "nightly_rate": "1000.00",
  "nights": 2,
  "rooms": 1,
  "guests": 2,
  "currency": "INR",
  "discount_percent": "10",
  "tax_percent": "10"
}

Expected total: 1980.00 INR.

## Validation
Positive rates and booking amounts, bounded stays and room counts, supported currencies, percentage bounds, seasonal date validation and overlap rejection.

## Tests
Run: python -m pytest -v

## Limitations
- No live currency conversion.
- Tax rate must be supplied by caller; legal tax determination is not performed.
- Seasonal and cancellation policies must be supplied by caller.
- No database-backed rate-plan persistence is claimed.
- No payment capture or refund is executed.
- Benchmarks are environment-dependent.