# Assessment 15 — Travel Incident Simulation

## Objective

Demonstrate controlled incident detection, service recovery, and evidence collection without disrupting the existing TripSphere environment.

## Incident scenario

A temporary, isolated frontend container is started from the built TripSphere frontend image.

The test performs these operations:

1. Verify the isolated service responds successfully.
2. Stop the isolated container to simulate a service outage.
3. Detect and verify the stopped state.
4. Restart the isolated container as an operator recovery action.
5. Verify HTTP service availability after recovery.
6. Capture container logs and final state.
7. Remove the temporary test container.

## Safety boundaries

- Uses a separate temporary container.
- Uses loopback-only host binding.
- Does not stop or restart existing TripSphere containers.
- Does not connect to or modify the application database.
- Does not modify persistent Docker volumes.
- Does not run destructive database commands.
- Does not simulate a real public production outage.

## Execution

Run from the repository root:

    powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\incident-simulation.ps1

The script requires Docker Desktop to be running and the image `tripsphere-a14-frontend:latest` to exist.

## Recovery verification

Recovery is considered successful when:

- The isolated container starts successfully.
- The frontend responds with HTTP 200 after recovery.
- Logs can be collected.
- The temporary container is cleaned up.

## Evidence

Execution evidence is written to:

    evidence/assessment-15/

Each run creates a timestamped incident simulation report.

## Limitations

This is a local controlled container incident drill. It does not prove:

- Public cloud failover.
- Multi-host disaster recovery.
- Automated orchestration recovery.
- External monitoring or alert delivery.
- Real production traffic resilience.
- Database point-in-time recovery.
- Recovery time objective or recovery point objective compliance.

The test uses an operator-triggered container restart, not an automated orchestrator failover.

## Assessment status

Local incident simulation implementation is complete when the execution report records PASS.

Real production incident response remains dependent on public infrastructure, external monitoring, and operational alerting.