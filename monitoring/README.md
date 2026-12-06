# ShopFlow local monitoring (Docker Compose)

This folder runs Prometheus and Grafana locally with Docker Compose; it does not use Windows services. It reuses the ShopFlow backend's existing request counters, latency histogram, Node.js runtime metrics, alert rules, and dashboard. Prometheus retains at most seven days and 256 MiB of samples. Grafana and Prometheus ports are published only on `127.0.0.1`.

## Requirements

- Docker Desktop for Windows, open and showing that its engine is running. Docker Desktop includes Docker Compose; check with `docker compose version` in PowerShell.
- The ShopFlow backend dependencies installed in `D:\ShopFlow\backend` and a working PostgreSQL database configured in the backend's normal `.env` file.
- The backend's default port is `3001`. If its `PORT` changes, update `config\prometheus.yml` to match.

## One-time setup

Open PowerShell and run:

```powershell
Set-Location D:\ShopFlow\monitoring
.\scripts\install-monitoring.ps1
```

This creates local-only secrets in the ignored `.env` and `secrets` files, then pulls the pinned Prometheus and Grafana images. The Grafana admin password is generated once and saved in `.env`; retrieve it when needed with:

```powershell
(Get-Content .\.env | Where-Object { $_ -match '^GRAFANA_ADMIN_PASSWORD=' }) -replace '^GRAFANA_ADMIN_PASSWORD=', ''
```

Do not commit or share `.env` or `secrets\shopflow_metrics_token.txt`.

## Start ShopFlow and monitoring

1. In the first PowerShell window, start the backend with the monitoring token available only to that process:

   ```powershell
   Set-Location D:\ShopFlow\monitoring
   .\scripts\start-shopflow-api.ps1
   ```

   This runs the existing `npm.cmd run start:dev` command in `backend`, uses the backend's regular `.env` and PostgreSQL settings, and does not edit that `.env`. Leave this window open. If the API starts but database readiness fails, check the PostgreSQL service and backend database configuration.

2. In a second PowerShell window, start the monitoring containers:

   ```powershell
   Set-Location D:\ShopFlow\monitoring
   .\scripts\start-monitoring.ps1
   ```

3. Open Grafana at <http://127.0.0.1:3000>. Sign in as `admin` using the password from `.env`; change it after your first login. The provisioned dashboard is **ShopFlow / ShopFlow Local Overview**. Prometheus is at <http://127.0.0.1:9090>.

## Verify and stop

Run the smoke checks from `D:\ShopFlow\monitoring`:

```powershell
.\scripts\test-monitoring.ps1
```

Expected results: both Compose services are running; Prometheus and Grafana report ready/healthy; local API `/health` and `/metrics` respond; and Prometheus shows the `shopflow-api` target as `up`. The API health endpoint also checks the database, so a failed health check commonly means PostgreSQL is not ready.

Stop the monitoring containers without deleting stored history or Grafana settings:

```powershell
.\scripts\stop-monitoring.ps1
```

The Prometheus time series and Grafana's local database persist in Docker-managed named volumes across `down` and later restarts. Do not run `docker compose down -v` unless you intentionally want to erase that saved monitoring data. The API is a separate process; stop it with `Ctrl+C` in its first PowerShell window.

## What is monitored and protected

- `/health` stays loopback-only and returns database readiness details only to local clients.
- `/metrics` is accessible without a token from loopback clients. A non-loopback scraper must send the random bearer token created under `secrets`; Prometheus receives it as a read-only Compose secret. Start the API through `start-shopflow-api.ps1` so the same token is present in its process environment. Requests from other network clients without that token receive 404.
- Prometheus scrapes its own container and the ShopFlow API every 15 seconds. Grafana talks to Prometheus over the private Compose network; neither dashboard UI is published on the LAN.
- The dashboard focuses on API traffic, response latency, errors, and Node.js process/runtime metrics. A Windows host exporter is not included.

If Docker Desktop reports a port conflict, stop the other process using port `3000` or `9090`, or change the host-side port in `compose.yaml` and use the matching URL. If the Docker CLI is not found in this PowerShell session, open Docker Desktop and ensure its bundled `docker.exe` is available on `PATH`, then open a new PowerShell window.
