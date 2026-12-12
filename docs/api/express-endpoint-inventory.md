# TripSphere Express API Endpoint Inventory

Discovered endpoints: **26**

| Method | Path | Source file | Line |
|---|---|---|---:|
| GET | `/admin/users` | `backend/src/routes/auth.js` | 626 |
| GET | `/api/v1` | `backend/src/server.js` | 74 |
| GET | `/api/v1/meta` | `backend/src/server.js` | 100 |
| GET | `/api/v1/properties` | `backend/src/server.js` | 108 |
| GET | `/api/v1/properties/{id}` | `backend/src/server.js` | 193 |
| POST | `/api/v1/reservations` | `backend/src/server.js` | 271 |
| POST | `/api/v1/reservations/{id}/sandbox-payment` | `backend/src/server.js` | 579 |
| POST | `/api/v1/reservations/lookup` | `backend/src/server.js` | 708 |
| GET | `/api/v1/room-types` | `backend/src/server.js` | 232 |
| POST | `/auth/login` | `backend/src/routes/auth.js` | 411 |
| POST | `/auth/logout` | `backend/src/routes/auth.js` | 559 |
| GET | `/auth/me` | `backend/src/routes/auth.js` | 592 |
| POST | `/auth/refresh` | `backend/src/routes/auth.js` | 468 |
| POST | `/auth/register` | `backend/src/routes/auth.js` | 353 |
| GET | `/availability` | `backend/src/routes/booking.js` | 21 |
| GET | `/health` | `backend/src/server.js` | 57 |
| POST | `/integrations/email/mock-dispatch` | `backend/src/routes/integrations.js` | 420 |
| POST | `/integrations/email/queue` | `backend/src/routes/integrations.js` | 437 |
| GET | `/integrations/inventory/{roomTypeId}` | `backend/src/routes/integrations.js` | 398 |
| GET | `/integrations/maps/geocode` | `backend/src/routes/integrations.js` | 384 |
| POST | `/integrations/payment/callback` | `backend/src/routes/integrations.js` | 59 |
| POST | `/inventory-holds` | `backend/src/routes/booking.js` | 75 |
| GET | `/manager/properties` | `backend/src/routes/auth.js` | 600 |
| POST | `/reservations/{id}/cancel` | `backend/src/routes/lifecycle.js` | 67 |
| GET | `/reservations/{id}/itinerary` | `backend/src/routes/lifecycle.js` | 345 |
| POST | `/reservations/{id}/refund` | `backend/src/routes/lifecycle.js` | 190 |

## Contract verification

This inventory is extracted from source route declarations.
Inspect handlers and validators for exact fields, authorization, status codes, errors and business rules.
Generic schemas must not be treated as complete API contracts.
