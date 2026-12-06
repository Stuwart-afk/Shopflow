[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'common.ps1')

Initialize-ShopFlowLocalSecrets
Invoke-ShopFlowCompose -Arguments @('up', '-d')
Write-Host ''
Write-Host 'ShopFlow monitoring containers are starting.'
Write-Host 'Grafana:    http://127.0.0.1:3000'
Write-Host 'Prometheus: http://127.0.0.1:9090'
Write-Host 'Start the API in another terminal with .\scripts\start-shopflow-api.ps1.'
Write-Host 'Check the stack with .\scripts\test-monitoring.ps1.'
