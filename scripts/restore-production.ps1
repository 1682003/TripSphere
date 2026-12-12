param(
    [Parameter(Mandatory = $true)]
    [string]$BackupFile,

    [switch]$ConfirmProductionOverwrite
)

$ErrorActionPreference = "Stop"
Set-Location (Split-Path -Parent $PSScriptRoot)

if (-not $ConfirmProductionOverwrite) {
    throw "Restore is destructive. Supply -ConfirmProductionOverwrite after verifying the target."
}

if (-not (Test-Path $BackupFile -PathType Leaf)) {
    throw "Backup file does not exist."
}

$resolvedBackup = (Resolve-Path $BackupFile).Path
if ((Get-Item $resolvedBackup).Length -lt 100) {
    throw "Backup file is unexpectedly small."
}

if (-not (Test-Path ".env.production")) {
    throw "Missing .env.production."
}

$confirmation = Read-Host "Type RESTORE to overwrite the TripSphere production database"
if ($confirmation -cne "RESTORE") {
    throw "Restore cancelled."
}

$composeArgs = @(
    "--env-file", ".env.production",
    "-f", "compose.yaml",
    "-f", "compose.production.yaml"
)

$containerId = & docker compose @composeArgs ps -q postgres
if ($LASTEXITCODE -ne 0 -or -not $containerId) {
    throw "PostgreSQL container is not running."
}
$containerId = ($containerId | Select-Object -First 1).Trim()

$containerDump = "/tmp/tripsphere-restore-$([guid]::NewGuid().ToString('N')).dump"

Write-Host "Copying backup into PostgreSQL container..."
& docker cp $resolvedBackup "${containerId}:$containerDump"
if ($LASTEXITCODE -ne 0) {
    throw "Could not copy backup into PostgreSQL container."
}

try {
    Write-Host "Restoring database. This operation overwrites matching database objects..."
    & docker compose @composeArgs exec -T postgres sh -c "pg_restore --clean --if-exists --no-owner --no-privileges -U `"`$POSTGRES_USER`" -d `"`$POSTGRES_DB`" '$containerDump'"

    if ($LASTEXITCODE -ne 0) {
        throw "pg_restore failed. Inspect database state before retrying."
    }

    Write-Host "Restore command completed. Run application smoke tests."
}
finally {
    & docker compose @composeArgs exec -T postgres rm -f $containerDump
    if ($LASTEXITCODE -ne 0) {
        Write-Warning "Temporary restore file cleanup failed."
    }
}