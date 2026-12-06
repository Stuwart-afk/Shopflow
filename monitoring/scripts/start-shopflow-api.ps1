[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'common.ps1')
Initialize-ShopFlowLocalSecrets

$tokenPath = Join-Path $script:ShopFlowMonitoringRoot 'secrets\shopflow_metrics_token.txt'
$backendRoot = Join-Path (Split-Path -Parent $script:ShopFlowMonitoringRoot) 'backend'
$token = [IO.File]::ReadAllText($tokenPath).Trim()
$previousToken = $env:SHOPFLOW_METRICS_TOKEN
$env:SHOPFLOW_METRICS_TOKEN = $token

Push-Location $backendRoot
try {
    Write-Host 'Starting the existing ShopFlow NestJS API with the local metrics token.'
    Write-Host 'The API still uses the normal backend .env and PostgreSQL configuration.'
    & npm.cmd run start:dev
    if ($LASTEXITCODE -ne 0) {
        throw "ShopFlow API exited with code $LASTEXITCODE."
    }
} finally {
    if ($null -eq $previousToken) {
        Remove-Item Env:SHOPFLOW_METRICS_TOKEN -ErrorAction SilentlyContinue
    } else {
        $env:SHOPFLOW_METRICS_TOKEN = $previousToken
    }
    Pop-Location
}
