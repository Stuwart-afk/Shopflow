[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'common.ps1')

Initialize-ShopFlowLocalSecrets
Invoke-ShopFlowCompose -Arguments @('up', '-d', '--build')
Write-Host ''
Write-Host 'ShopFlow database, API, Prometheus, and Grafana containers are starting.'
Write-Host 'ShopFlow API: http://127.0.0.1:3001'
Write-Host 'Grafana:    http://127.0.0.1:3000'
Write-Host 'Prometheus: http://127.0.0.1:9090'
Write-Host 'Check the stack with .\scripts\test-monitoring.ps1.'
