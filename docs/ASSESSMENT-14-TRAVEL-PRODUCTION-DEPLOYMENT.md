# TripSphere Production Deployment Guide

## Architecture

Caddy is the only public HTTP/HTTPS entry point.

- Next.js frontend: private Compose network.
- Express booking API: private Compose network.
- PostgreSQL: private network and persistent volume.
- Redis: private network and persistent volume.
- Pricing and search services: private network.
- Caddy: public ports 80 and 443.

The production override removes published ports from PostgreSQL, Redis, backend, pricing, search and frontend.

## Prerequisites

- Linux VM or supported Docker host.
- Docker Engine and Docker Compose plugin.
- Real DNS hostname pointing to the server.
- Firewall allowing inbound TCP 80 and 443.
- Outbound access for image pulls and certificate issuance.
- Sufficient disk space and off-site backup storage.

## Environment

Copy .env.production.example to .env.production.

Replace all placeholders:
- TRIPSPHERE_DOMAIN: actual DNS hostname.
- ACME_EMAIL: monitored operator email.
- POSTGRES_PASSWORD: unique random database password.
- DATABASE_URL: matching database connection string.
- JWT_ACCESS_SECRET: unique random signing secret.

Restrict .env.production permissions. Never commit it.
Prefer a managed secret store for real production infrastructure.

## DNS and HTTPS

Create DNS A/AAAA records pointing to the deployment host.
Allow inbound TCP 80 and 443. UDP 443 is optional for HTTP/3.

Caddy requests and renews certificates automatically when DNS, network reachability and ACME validation are correct.

A configured Caddyfile does not prove HTTPS works. Verify the actual public hostname and certificate.

## Deploy

Run these commands from the TripSphere project root after configuring the production environment:

1. Validate Compose configuration:
   docker compose --env-file .env.production -f compose.yaml -f compose.production.yaml config --quiet

2. Build and start:
   docker compose --env-file .env.production -f compose.yaml -f compose.production.yaml up -d --build

3. Inspect containers:
   docker compose --env-file .env.production -f compose.yaml -f compose.production.yaml ps

4. Inspect recent logs:
   docker compose --env-file .env.production -f compose.yaml -f compose.production.yaml logs --tail 100

5. Run HTTPS and application verification:
   .\scripts\verify-production.ps1

Do not open real customer traffic until authentication, reservation, sandbox payment, cancellation and authorization flows have been tested.

## Security boundaries

- Database and Redis must not be publicly exposed.
- Application services are private behind Caddy.
- CORS is configured for the HTTPS application hostname.
- Containers use non-root users where configured.
- no-new-privileges is enabled for application containers.
- Never place secrets in Docker build arguments, browser variables, source control or image layers.
- NEXT_PUBLIC values are public browser-visible configuration, not secrets.

## Environment separation

Local development uses compose.yaml.
Production uses compose.yaml plus compose.production.yaml.
Production secrets are supplied via .env.production.

Staging must use its own hostname, credentials, database and volumes.
A separately validated staging stack is not included.

## Backups

Create a PostgreSQL custom-format backup by running:

    .\scripts\backup-production.ps1

This creates a local dump only. It does not encrypt, upload, rotate or independently validate off-site copies.

Operators must encrypt backups, transfer them off-host, restrict access, define retention, monitor backup jobs and periodically perform isolated restore drills.

A backup is not proven until it has been restored successfully.

## Restore

Restore is destructive and requires explicit confirmation.

    .\scripts\restore-production.ps1 -BackupFile ".\backups\production\YOUR-BACKUP.dump" -ConfirmProductionOverwrite

The script asks for the exact confirmation word RESTORE.
Test restoration against an isolated database before production recovery.

## Monitoring

Available initial signals:
- Docker health checks.
- Container restart and health status.
- Backend and search health/readiness endpoints.
- Docker application logs.
- Caddy access logs.

Not provisioned:
- Centralized log storage.
- Metrics dashboards.
- External uptime checks.
- Paging and alerting.
- Off-site backup automation.
- Managed database or cache monitoring.

Operators must monitor availability, database health, container restarts, disk usage, backup completion, TLS renewal and authentication failures.

## Known limitations

- Payment, email, maps and supplier integrations are sandbox/mock implementations.
- No real payment settlement or supplier inventory synchronization is provided.
- No managed database, managed Redis, WAF or external secret manager is provisioned.
- No independent security certification is claimed.
- No production deployment is claimed until a real host, DNS, TLS and live smoke tests are evidenced.
- Single-host Compose volumes are not disaster recovery.

## Assessment evidence

Record sanitized production Compose configuration, DNS and TLS verification, service health, private database/cache access, backup creation, isolated restore drill and monitoring evidence.

Never commit credentials, private keys, production environment files or unredacted database dumps.