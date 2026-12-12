# TripSphere — Assessment 01: Travel Frontend

## Objective

Build the TripSphere travel discovery and booking frontend.

## Implemented frontend modules

1. Destination search form.
2. Check-in and check-out date inputs.
3. Guest selector.
4. Property search results.
5. Price and rating filters.
6. Property cards and property detail page.
7. Room selection interface.
8. Booking checkout interface.
9. Traveler account interface.
10. Property manager portal interface.
11. Loading, empty, validation and API error states.
12. Responsive navigation and layouts.

## Architecture

- Next.js App Router: frontend routes and layouts.
- React: interactive search, filtering, room selection and forms.
- TypeScript: API and UI contracts.
- Express REST API: authoritative property and room data.
- PostgreSQL: system of record, accessed through the backend.

## API integration

The frontend consumes:

- GET /api/v1/properties
- GET /api/v1/properties/:id
- GET /api/v1/room-types

Configure the public API base URL using:

NEXT_PUBLIC_API_BASE_URL=http://localhost:14011

The backend must be running and reachable from the browser.

## Route map

| Route | Purpose |
|---|---|
| / | Travel homepage and destination search |
| /search | Search results and filters |
| /properties/[id] | Property details and room selection |
| /checkout | Traveler checkout form |
| /account | Traveler account interface |
| /manager | Property manager portal |

## Important implementation boundary

The checkout page validates traveler and stay details. It does not create a real reservation or collect payment. Reservation APIs belong to Assessment 02 and payment sandbox integration belongs to Assessment 08.

The account and manager interfaces are frontend interfaces, not proof of authentication or authorization. Server-side RBAC and resource authorization must be implemented before allowing protected operations.

## Local setup

From the project root:

    npm --prefix frontend install
    npm --prefix frontend run lint
    npm --prefix frontend test
    npm --prefix frontend run build
    npm --prefix frontend run dev

## Verification checklist

- [ ] Frontend starts successfully.
- [ ] Homepage renders correctly.
- [ ] Destination search submits successfully.
- [ ] Search results load from the backend API.
- [ ] Filters update visible results.
- [ ] Property detail page loads API data.
- [ ] Room selection interface is usable.
- [ ] Checkout validates required fields.
- [ ] Account and manager interfaces render.
- [ ] Loading, empty and error states are visible.
- [ ] Responsive layout works on mobile and desktop.

## Completion status

This document describes the intended Assessment 01 frontend scope. Mark the assessment complete only after implementation, linting, build and functional verification.
