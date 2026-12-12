# Assessment 11 — Travel CI/CD Pipeline

## Objective
Automate validation of the TripSphere application on pushes, pull requests targeting
main, and manual workflow dispatches.

## Workflow
The GitHub Actions workflow is located at `.github/workflows/ci.yml`.

It contains five jobs:

1. Backend migrations and API tests.
2. Frontend dependency installation and production build.
3. Python pricing-service tests.
4. Python search-service tests.
5. Docker image builds for backend, frontend, pricing, and search services.

The Docker build job runs only after all four validation jobs succeed.

## Backend CI environment
The backend test command loads `../.env`. GitHub Actions therefore creates a
temporary root-level `.env` file during the runner job. It contains disposable
CI-only database and signing values. It is not committed to the repository.

A PostgreSQL 16 service container is provisioned for the job. The workflow waits
for PostgreSQL, applies the repository migrations, starts the backend API, waits
for its health endpoint, and then runs the backend test suite.

The CI signing values are test-only values. They must never be reused in a
production environment.

## Validation boundaries
A successful workflow run proves that the configured CI jobs passed for that
specific commit. It does not prove production deployment, live payment processing,
live maps integration, real email delivery, or production security certification.

## Current completion status
Implementation and static checks are local until a GitHub Actions run completes.
Assessment 11 must not be marked complete solely because the workflow file exists.
The actual GitHub run and all job results must be reviewed and recorded.