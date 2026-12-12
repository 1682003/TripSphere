$ErrorActionPreference = "Stop"
Set-Location (Split-Path -Parent $PSScriptRoot)

if (-not (Test-Path ".env.production")) {
    throw "Missing .env.production."
}

$composeArgs = @(
    "--env-file", ".env.production",
    "-f", "compose.yaml",
    "-f", "compose.production.yaml"
)

Write-Host "Validating production Compose configuration..."
& docker compose @composeArgs config --quiet
if ($LASTEXITCODE -ne 0) {
    throw "Compose configuration validation failed."
}

Write-Host "`nContainer status:"
& docker compose @composeArgs ps
if ($LASTEXITCODE -ne 0) {
    throw "Could not inspect Compose services."
}

$domainLine = Get-Content ".env.production" | Where-Object { $_ -match '^TRIPSPHERE_DOMAIN=' } | Select-Object -First 1
$domain = $domainLine -replace '^TRIPSPHERE_DOMAIN=', ''

if (-not $domain -or $domain -match 'example\.com|REPLACE_') {
    throw "Set a real TRIPSPHERE_DOMAIN before HTTPS validation."
}

Write-Host "`nTesting HTTPS frontend..."
$response = Invoke-WebRequest -Uri "https://$domain/" -TimeoutSec 30
Write-Host "Frontend HTTP status: $([int]$response.StatusCode)"

if ([int]$response.StatusCode -lt 200 -or [int]$response.StatusCode -ge 400) {
    throw "Frontend smoke test failed."
}

Write-Host "`nTesting HTTPS API routing..."
try {
    $apiResponse = Invoke-WebRequest -Uri "https://$domain/api/v1" -TimeoutSec 30
    Write-Host "API HTTP status: $([int]$apiResponse.StatusCode)"
}
catch {
    Write-Warning "API root did not return success. Inspect backend routes and Caddy logs."
}

Write-Host "`nHTTPS verification script completed."