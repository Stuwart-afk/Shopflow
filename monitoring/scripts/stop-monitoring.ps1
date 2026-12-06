[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'common.ps1')

Initialize-ShopFlowLocalSecrets
Invoke-ShopFlowCompose -Arguments @('down')
Write-Host 'Stopped ShopFlow monitoring containers. Named data volumes were preserved.'
