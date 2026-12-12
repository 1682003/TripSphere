param(
    [string]$OutputDirectory = ".\backups\production"
)

$ErrorActionPreference = "Stop"
Set-Location (Split-Path -Parent $PSScriptRoot)

$composeArgs = @(
    "--env-file", ".env.production",
    "-f", "compose.yaml",
    "-f", "compose.production.yaml"
)

if (-not (Test-Path ".env.production")) {
    throw "Missing .env.production. Create it on the deployment host."
}

$domainLine = Get-Content ".env.production" | Where-Object { $_ -match '^TRIPSPHERE_DOMAIN=' } | Select-Object -First 1
if (-not $domainLine -or $domainLine -match 'example\.com|REPLACE_') {
    throw "Production environment still contains placeholders."
}

$containerId = & docker compose @composeArgs ps -q postgres
if ($LASTEXITCODE -ne 0 -or -not $containerId) {
    throw "PostgreSQL container is not running."
}
$containerId = ($containerId | Select-Object -First 1).Trim()

$timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
$directory = Join-Path (Get-Location).Path $OutputDirectory
New-Item -ItemType Directory -Path $directory -Force | Out-Null

$containerDump = "/tmp/tripsphere-backup-$timestamp.dump"
$hostDump = Join-Path $directory "tripsphere-$timestamp.dump"

Write-Host "Creating PostgreSQL custom-format dump inside the database container..."
& docker compose @composeArgs exec -T postgres sh -c "pg_dump -Fc -U `"`$POSTGRES_USER`" `"`$POSTGRES_DB`" -f '$containerDump'"
if ($LASTEXITCODE -ne 0) {
    throw "pg_dump failed."
}

Write-Host "Copying binary dump from container to host..."
& docker cp "${containerId}:$containerDump" $hostDump
if ($LASTEXITCODE -ne 0) {
    throw "docker cp failed while retrieving backup."
}

& docker compose @composeArgs exec -T postgres rm -f $containerDump
if ($LASTEXITCODE -ne 0) {
    Write-Warning "Temporary dump cleanup failed inside the container."
}

if (-not (Test-Path $hostDump) -or (Get-Item $hostDump).Length -lt 100) {
    throw "Backup file missing or unexpectedly small."
}

Write-Host "Backup created: $hostDump"
Write-Host "Size: $((Get-Item $hostDump).Length) bytes"
Write-Host "Encrypt and transfer this backup to off-site storage."