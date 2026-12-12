# TripSphere - Travel Booking Platform

TripSphere is Orion LMS Project 11, a travel booking platform.

## Technology Stack
- Frontend: Next.js, React, TypeScript
- Backend: Node.js, Express
- Database: PostgreSQL
- Pricing Service: Python, FastAPI
- Cache and Jobs: Redis
- Deployment: Docker Compose

## Application Modules
1. Destination search and property discovery
2. Property details and room selection
3. Date and guest selection
4. Reservation checkout
5. Sandbox payment workflow
6. Guest reservation lookup
7. Property manager interface

## Architecture
Browser -> Next.js Frontend -> Express REST API
Express REST API -> PostgreSQL
Express REST API -> FastAPI Pricing Service
Redis is available for caching and background jobs.

## Repository Structure
```text
TripSphere/
|-- backend/
|   |-- db/
|   |-- src/
|   |-- tests/
|-- frontend/
|   |-- app/
|   |-- components/
|   |-- lib/
|   |-- tests/
|-- pricing-service/
|   |-- app/
|   |-- tests/
|-- docs/
|-- backups/
|-- compose.yaml
|-- .env.example
|-- README.md
```

## Local Development

### Frontend
```powershell
Set-Location frontend
npm install
npm run dev
```

### Backend
```powershell
Set-Location backend
npm install
npm start
```
Backend requires its environment variables and database dependencies.

### Pricing Service
```powershell
Set-Location pricing-service
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

## Frontend Validation
```powershell
Set-Location frontend
node --test tests/assessment01.test.mjs
npm run lint
npm run build
```

## Backend Syntax Validation
```powershell
Set-Location ..
node --check backend/src/server.js
node --check backend/src/db.js
```

## Python Syntax Validation
```powershell
py -3.12 -m compileall -q pricing-service/app pricing-service/tests
```

## Docker Deployment
Docker Compose configuration is provided in compose.yaml.
Configure environment variables before deployment.
```powershell
docker compose config
docker compose up --build -d
docker compose ps
```

## Current Validation Evidence
- Frontend assessment tests: 6 passed.
- Frontend production build: passed.
- Backend JavaScript syntax checks: passed.
- Python syntax compilation: passed.
- ESLint: zero errors and two image optimization warnings.

Backend API runtime, database integration, pricing service runtime,
end-to-end booking and deployment require separate verification.

## Payment Disclaimer
The current payment workflow uses sandbox payment functionality.
It is not a live payment gateway integration.

## Security
- Never commit .env files or credentials.
- Use .env.example as the configuration template.
- Keep production secrets outside source control.
- Verify authentication and authorization for management operations.

## Project Status
Assessment 01 implementation and validation are in progress.
A successful frontend build alone does not prove full deployment readiness.
