# Assessment 09 — Docker Travel Stack

Status: OPERATIONALLY VERIFIED

Verification date: 2026-12-13 02:06:02 +05:30

## Docker environment

- Docker Engine: 29.10.1 (reported during initial audit).
- Docker Compose configuration: valid.
- Compose services: 6.
- Containers running: 6.
- Containers reporting healthy: 6.

## Container services

| Service | Runtime status | Health |
|---|---|---|
| PostgreSQL | running | healthy |
| Redis | running | healthy |
| Backend API | running | healthy |
| Pricing service | running | healthy |
| Frontend | running | healthy |
| Search service | running | healthy |

All six services use the unless-stopped restart policy, as observed during the initial audit.

## HTTP endpoint verification

| Component | Endpoint | Result |
|---|---|---|
| Backend | http://127.0.0.1:14011/health | HTTP 200 |
| Frontend | http://127.0.0.1:13311 | HTTP 200 |
| Pricing | http://127.0.0.1:18002/health | HTTP 200 |
| Search | http://127.0.0.1:18003/health | HTTP 200 |

## Infrastructure checks

- PostgreSQL pg_isready: PASS.
- Redis PING/PONG: PASS.
- Compose configuration validation: PASS.
- All required containers running: PASS.

## Existing deployment ports

- Frontend: 13311
- Backend: 14011
- PostgreSQL: 55435
- Redis: 6382
- Pricing service: 18002
- Search service: 18003

## Dockerfile hardening findings

The initial source audit found:

- Backend Dockerfile: no explicit non-root USER or Dockerfile HEALTHCHECK.
- Frontend Dockerfile: multi-stage build present; no explicit non-root USER or Dockerfile HEALTHCHECK detected by the audit.
- Pricing Dockerfile: no explicit non-root USER or Dockerfile HEALTHCHECK detected.
- Search Dockerfile: no explicit non-root USER or Dockerfile HEALTHCHECK detected.

Container health was nevertheless reported healthy by Docker Compose. These findings are hardening opportunities and should not be represented as completed security controls.

## Scope and limitations

This verification confirms the current six-service Docker Compose deployment is operational. It does not constitute a production penetration test, disaster-recovery test, load test, or independent container security audit.

No images were rebuilt during this closeout. No containers or volumes were removed. No database reset was performed.

## Evidence

- container-verification.json
- endpoint-verification.json
- A09-INITIAL-AUDIT.md