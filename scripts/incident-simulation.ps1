$ErrorActionPreference = "Stop"

Write-Host "`n========== TRIPSPHERE A15 INCIDENT DRILL ==========" -ForegroundColor Cyan

$Image = "tripsphere-a14-frontend:latest"
$Port = 13331
$Timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
$Container = "tripsphere-a15-incident-$Timestamp"
$EvidenceDir = Join-Path $PSScriptRoot "..\evidence\assessment-15"
$EvidenceDir = [System.IO.Path]::GetFullPath($EvidenceDir)
$EvidenceFile = Join-Path $EvidenceDir "incident-simulation-$Timestamp.txt"

New-Item -ItemType Directory -Force -Path $EvidenceDir | Out-Null

$Results = [System.Collections.Generic.List[string]]::new()
$Failure = $null
$ContainerCreated = $false

function Add-Result {
    param([string]$Message)
    $Results.Add($Message)
    Write-Host $Message
}

function Wait-ForHttp {
    param(
        [string]$Url,
        [int]$TimeoutSeconds = 45
    )

    $timer = [System.Diagnostics.Stopwatch]::StartNew()

    while ($timer.Elapsed.TotalSeconds -lt $TimeoutSeconds) {
        try {
            $response = Invoke-WebRequest `
                -Uri $Url `
                -Method Get `
                -TimeoutSec 4 `
                -UseBasicParsing

            if ($response.StatusCode -eq 200) {
                return $true
            }
        }
        catch {
            # Expected while the isolated service is starting.
        }

        Start-Sleep -Seconds 2
    }

    return $false
}

try {
    # Verify the test port is available.
    $portListener = Get-NetTCPConnection `
        -LocalPort $Port `
        -State Listen `
        -ErrorAction SilentlyContinue

    if ($portListener) {
        throw "Port $Port is already occupied. No existing service will be stopped."
    }

    # Start isolated frontend container.
    Write-Host "`n[1/5] Starting isolated frontend test container" -ForegroundColor Yellow

    docker run -d `
        --name $Container `
        --restart=no `
        -p "127.0.0.1:${Port}:3000" `
        $Image

    if ($LASTEXITCODE -ne 0) {
        throw "Isolated incident container failed to start."
    }

    $ContainerCreated = $true
    Add-Result "[PASS] Isolated container started: $Container"

    # Verify initial service availability.
    Write-Host "`n[2/5] Initial service health" -ForegroundColor Yellow

    $Url = "http://127.0.0.1:$Port/"

    if (-not (Wait-ForHttp -Url $Url -TimeoutSeconds 60)) {
        throw "Isolated frontend did not become healthy before incident simulation."
    }

    Add-Result "[PASS] Initial HTTP response: 200"

    # Simulate service outage.
    Write-Host "`n[3/5] Simulating service outage" -ForegroundColor Yellow

    docker stop --timeout 5 $Container

    if ($LASTEXITCODE -ne 0) {
        throw "Could not stop isolated incident container."
    }

    $State = docker inspect $Container --format '{{.State.Status}}'

    if ($LASTEXITCODE -ne 0 -or $State -ne "exited") {
        throw "Incident state was not detected as exited. State=$State"
    }

    Add-Result "[PASS] Outage simulated and detected. Container state: $State"

    # Operator recovery.
    Write-Host "`n[4/5] Performing recovery" -ForegroundColor Yellow

    docker start $Container

    if ($LASTEXITCODE -ne 0) {
        throw "Operator recovery start command failed."
    }

    if (-not (Wait-ForHttp -Url $Url -TimeoutSeconds 60)) {
        throw "Service did not recover after container restart."
    }

    Add-Result "[PASS] Service recovered. HTTP response: 200"

    # Capture logs and container state.
    Write-Host "`n[5/5] Capturing recovery evidence" -ForegroundColor Yellow

    $Logs = docker logs --tail 40 $Container 2>&1

    if ($LASTEXITCODE -ne 0) {
        throw "Could not collect isolated container logs."
    }

    $Results.Add("")
    $Results.Add("CONTAINER LOGS")
    $Results.Add(($Logs | Out-String))

    $Inspect = docker inspect $Container --format 'State={{.State.Status}} RestartCount={{.RestartCount}} Image={{.Config.Image}}'

    $Results.Add("FINAL CONTAINER STATE: $Inspect")
    Add-Result "[PASS] Recovery logs captured."
}
catch {
    $Failure = $_.Exception.Message
    Add-Result "[FAIL] $Failure"
}
finally {
    if ($ContainerCreated) {
        Write-Host "`nCleaning up isolated test container..." -ForegroundColor Yellow
        docker rm -f $Container 2>$null | Out-Null
    }

    $Results.Add("")
    $Results.Add("TIMESTAMP: $(Get-Date -Format o)")
    $Results.Add("INCIDENT CONTAINER: $Container")
    $Results.Add("TEST PORT: $Port")
    $Results.Add("EXISTING TRIPSPHERE CONTAINERS: NOT STOPPED")
    $Results.Add("EXISTING DATABASE: NOT MODIFIED")
    $Results.Add("EXISTING DOCKER VOLUMES: NOT MODIFIED")
    $Results.Add("PUBLIC PRODUCTION DEPLOYMENT: NOT TESTED")

    if ($Failure) {
        $Results.Add("FINAL RESULT: FAILED")
    }
    else {
        $Results.Add("FINAL RESULT: PASS")
    }

    [System.IO.File]::WriteAllText(
        $EvidenceFile,
        ($Results -join "`r`n"),
        (New-Object System.Text.UTF8Encoding($false))
    )

    Write-Host "`nEvidence: $EvidenceFile"
}

if ($Failure) {
    throw $Failure
}

Write-Host "`nA15 INCIDENT SIMULATION: PASS" -ForegroundColor Green