[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'common.ps1')
Initialize-ShopFlowLocalSecrets

$failed = $false
try {
    $runningServices = @(Invoke-ShopFlowCompose -Arguments @('ps', '--services', '--filter', 'status=running')) |
        Where-Object { $_ -and $_.Trim() }
    foreach ($service in @('prometheus', 'grafana')) {
        if ($runningServices -contains $service) {
            Write-Host "PASS Compose service $service is running." -ForegroundColor Green
        } else {
            $failed = $true
            Write-Host "FAIL Compose service $service is not running." -ForegroundColor Red
        }
    }
} catch {
    $failed = $true
    Write-Host "FAIL Docker Compose status: $($_.Exception.Message)" -ForegroundColor Red
}

$checks = @(
    @{ Name = 'Prometheus readiness'; Url = 'http://127.0.0.1:9090/-/ready' },
    @{ Name = 'Grafana health'; Url = 'http://127.0.0.1:3000/api/health' },
    @{ Name = 'ShopFlow API health (database readiness)'; Url = 'http://127.0.0.1:3001/health' },
    @{ Name = 'ShopFlow API metrics (loopback)'; Url = 'http://127.0.0.1:3001/metrics' }
)
foreach ($check in $checks) {
    try {
        $response = Invoke-WebRequest -Uri $check.Url -TimeoutSec 8 -UseBasicParsing
        Write-Host "PASS $($check.Name) ($($response.StatusCode))" -ForegroundColor Green
    } catch {
        $failed = $true
        Write-Host "FAIL $($check.Name): $($_.Exception.Message)" -ForegroundColor Red
    }
}

try {
    $targets = Invoke-RestMethod -Uri 'http://127.0.0.1:9090/api/v1/targets' -TimeoutSec 8
    $apiTarget = $targets.data.activeTargets |
        Where-Object { $_.labels.job -eq 'shopflow-api' } |
        Select-Object -First 1
    if ($apiTarget) {
        Write-Host "ShopFlow Prometheus target: $($apiTarget.health) - $($apiTarget.scrapeUrl)"
        if ($apiTarget.health -ne 'up') {
            $failed = $true
            if ($apiTarget.lastError) { Write-Host "Scrape error: $($apiTarget.lastError)" -ForegroundColor Yellow }
        }
    } else {
        $failed = $true
        Write-Host 'FAIL Prometheus has no active shopflow-api target.' -ForegroundColor Red
    }
} catch {
    $failed = $true
    Write-Host "FAIL Prometheus target query: $($_.Exception.Message)" -ForegroundColor Red
}

if ($failed) {
    Write-Host 'One or more checks failed. Start the API with .\scripts\start-shopflow-api.ps1 and confirm the local database is reachable.' -ForegroundColor Yellow
    exit 1
}
Write-Host 'All local monitoring checks passed.' -ForegroundColor Green
