[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'common.ps1')

Initialize-ShopFlowLocalSecrets
Invoke-ShopFlowCompose -Arguments @('pull')
Write-Host 'Pinned Prometheus and Grafana images are downloaded. Run .\scripts\start-monitoring.ps1 to start the stack.'
