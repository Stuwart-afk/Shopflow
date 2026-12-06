$script:ShopFlowMonitoringRoot = Split-Path -Parent $PSScriptRoot

function New-ShopFlowRandomSecret {
    $bytes = New-Object 'Byte[]' 48
    $generator = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try {
        $generator.GetBytes($bytes)
    } finally {
        $generator.Dispose()
    }

    return [Convert]::ToBase64String($bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_')
}

function Initialize-ShopFlowLocalSecrets {
    $secretDirectory = Join-Path $script:ShopFlowMonitoringRoot 'secrets'
    New-Item -ItemType Directory -Force -Path $secretDirectory | Out-Null

    $tokenPath = Join-Path $secretDirectory 'shopflow_metrics_token.txt'
    if (-not (Test-Path -LiteralPath $tokenPath)) {
        [IO.File]::WriteAllText($tokenPath, (New-ShopFlowRandomSecret), [Text.Encoding]::ASCII)
        Write-Host 'Created the local ShopFlow metrics bearer token.'
    }
    $token = [IO.File]::ReadAllText($tokenPath).Trim()
    if ($token -notmatch '^[A-Za-z0-9_-]{40,}$') {
        throw "The metrics token file is invalid or too short: $tokenPath"
    }

    $envPath = Join-Path $script:ShopFlowMonitoringRoot '.env'
    $envLines = @()
    if (Test-Path -LiteralPath $envPath) {
        $envLines = @(Get-Content -LiteralPath $envPath)
    }
    if ($envLines.Count -eq 1) {
        $combinedLine = [regex]::Match(
            $envLines[0],
            '^GRAFANA_ADMIN_USER=adminGRAFANA_ADMIN_PASSWORD=([A-Za-z0-9_-]{40,})$'
        )
        if ($combinedLine.Success) {
            $envLines = @(
                'GRAFANA_ADMIN_USER=admin',
                "GRAFANA_ADMIN_PASSWORD=$($combinedLine.Groups[1].Value)"
            )
        }
    }
    if (-not ($envLines | Where-Object { $_ -match '^GRAFANA_ADMIN_USER=' })) {
        $envLines += 'GRAFANA_ADMIN_USER=admin'
    }
    if (-not ($envLines | Where-Object { $_ -match '^GRAFANA_ADMIN_PASSWORD=' })) {
        $envLines += "GRAFANA_ADMIN_PASSWORD=$(New-ShopFlowRandomSecret)"
        Write-Host 'Created the local Grafana admin password in monitoring\.env (see the README to retrieve it).'
    }
    [IO.File]::WriteAllText($envPath, (($envLines -join "`n") + "`n"), [Text.Encoding]::ASCII)
}

function Resolve-ShopFlowDockerCli {
    $command = Get-Command docker.exe -ErrorAction SilentlyContinue | Select-Object -First 1
    if (-not $command) {
        $command = Get-Command docker -ErrorAction SilentlyContinue | Select-Object -First 1
    }
    if ($command) {
        return $command.Source
    }

    $candidates = @(
        (Join-Path $env:ProgramFiles 'Docker\Docker\resources\bin\docker.exe'),
        (Join-Path $env:ProgramData 'DockerDesktop\version-bin\docker.exe'),
        (Join-Path $env:LOCALAPPDATA 'Programs\DockerDesktop\resources\bin\docker.exe'),
        (Join-Path $env:LOCALAPPDATA 'Docker\Docker\resources\bin\docker.exe')
    )
    foreach ($candidate in $candidates) {
        if (Test-Path -LiteralPath $candidate) {
            return $candidate
        }
    }

    $uninstallKeys = @(
        'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*',
        'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*',
        'HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*'
    )
    $installEntries = Get-ItemProperty $uninstallKeys -ErrorAction SilentlyContinue |
        Where-Object { $_.DisplayName -match '^Docker Desktop' }
    foreach ($entry in $installEntries) {
        if ($entry.InstallLocation) {
            $candidate = Join-Path $entry.InstallLocation 'resources\bin\docker.exe'
            if (Test-Path -LiteralPath $candidate) {
                return $candidate
            }
        }
    }

    throw 'Docker Desktop was not found with a usable docker.exe. Open Docker Desktop, then ensure its bundled Docker CLI is installed and available on PATH before retrying.'
}

function Invoke-ShopFlowCompose {
    param(
        [Parameter(Mandatory = $true)]
        [string[]]$Arguments
    )

    $docker = Resolve-ShopFlowDockerCli
    $envFile = Join-Path $script:ShopFlowMonitoringRoot '.env'
    $composeFile = Join-Path $script:ShopFlowMonitoringRoot 'compose.yaml'
    & $docker compose --env-file $envFile --project-directory $script:ShopFlowMonitoringRoot -f $composeFile @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "docker compose $($Arguments -join ' ') failed with exit code $LASTEXITCODE. Confirm Docker Desktop is running and check the output above."
    }
}
