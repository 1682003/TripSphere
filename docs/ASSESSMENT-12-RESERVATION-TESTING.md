# Assessment 12 — Reservation Testing

## Objective

Validate TripSphere through backend API and consistency tests, integration tests, Python service tests, and browser-based end-to-end tests.

## Automated test results

| Test area | Test cases | Result |
|---|---:|---|
| Backend Node.js test suite | 34 | PASS |
| Pricing service pytest suite | 19 | PASS |
| Search service pytest suite | 22 | PASS |
| Frontend Playwright Chromium E2E | 10 | PASS |
| **Total** | **85** | **PASS** |

## Backend coverage

Node.js experimental test coverage reported the following figures for the files included in its coverage report:

- Lines: 76.52%
- Branches: 72.22%
- Functions: 80.00%

These figures apply only to the files listed by the Node coverage report. They are not a claim of whole-backend or whole-project coverage.

The detailed output is preserved in `evidence/assessment-12/backend-coverage.txt`.

## Browser end-to-end scenarios

1. Homepage renders core TripSphere content.
2. Main navigation opens search and account pages.
3. Search rejects an empty destination.
4. Search rejects invalid date ranges.
5. Search displays properties and applies price and rating filters.
6. Search displays a useful API failure state.
7. Property detail validates dates before checkout navigation.
8. Checkout refuses incomplete stay details.
9. Registration handles a successful synthetic API response.
10. Manager portal rejects an unauthenticated visitor.

Browser tests use controlled API mocks and synthetic test data. They do not make real payment transactions or contact live hotel suppliers.

## Additional validation

- Frontend ESLint completed with zero errors.
- Two non-blocking `@next/next/no-img-element` warnings remain in the property detail page and PropertyCard component.
- Frontend production build was executed; output is retained in the evidence directory.
- Backend and frontend npm audit reports are retained as JSON evidence.
- Python pricing and search test outputs are retained.
- Playwright browser test output is retained.
- Backend test and coverage output is retained.

## Environment

- Windows development environment.
- Node.js backend and frontend.
- Python 3.12 virtual environments for pricing and search services.
- Playwright Chromium browser.
- Synthetic fixtures and mocked external API responses for browser tests.

## Limitations

- Payment processing is sandbox/mock based; no real payment provider transaction was performed.
- External travel integrations are not certified against live suppliers.
- Browser API tests use mocked responses and do not prove every production integration.
- Two frontend image optimization lint warnings remain.
- Python test output includes a Starlette/AnyIO deprecation warning.
- Coverage percentages are limited to the files included in the Node coverage report.
- Passing automated tests do not constitute an independent penetration test or production certification.

## Result

Assessment 12 automated test execution: PASS, subject to the documented scope and limitations.

Evidence is stored in `evidence/assessment-12/`.