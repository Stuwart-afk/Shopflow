# ShopFlow local monitoring

This folder contains a Docker-free, localhost-only Prometheus and Grafana setup. Prometheus scrapes its own health metrics and the ShopFlow backend. Grafana is preconfigured with the Prometheus data source and a starter ShopFlow API dashboard. Backend metrics include request totals, latency, and default Node.js process/runtime metrics. A small set of Prometheus alert rules is included.

## One-time install

Open PowerShell and run:

```powershell
Set-Location D:\ShopFlow\monitoring
.\scripts\install-monitoring.ps1
```

The installer downloads pinned official Prometheus and Grafana releases, checks their SHA-256 digests, extracts them under `bin`, and removes the temporary archives. It does not install a Windows service or require Docker.

## Start and use

Start the ShopFlow backend in its own terminal first:

```powershell
Set-Location D:\ShopFlow\backend
npm.cmd run start:dev
```

The backend needs its normal `.env` settings and reachable PostgreSQL database. Its local API port defaults to `3001`; if `PORT` is changed, update `config\prometheus.yml` to use the same port.

In a second PowerShell window, start monitoring:

```powershell
Set-Location D:\ShopFlow\monitoring
.\scripts\start-monitoring.ps1
```

Open the local dashboard at <http://127.0.0.1:3000/d/shopflow-local-overview/shopflow-local-overview>. Prometheus is at <http://127.0.0.1:9090>. Use `admin` / `admin` the first time you sign in to Grafana; Grafana will prompt you to choose a new password. Both web interfaces bind only to `127.0.0.1`.

The ShopFlow API's `/health` endpoint checks both API liveness and the database connection. The `/metrics` endpoint returns Prometheus-formatted metrics. Both endpoints return 404 to non-loopback clients. Prometheus scrapes `/metrics` every 15 seconds.

## Stop and verify

```powershell
.\scripts\test-monitoring.ps1
.\scripts\stop-monitoring.ps1
```

`start-monitoring.ps1` starts only Prometheus and Grafana; it does not start the API or database. Prometheus data, Grafana's local SQLite database, logs, and PID files are under ignored `data`, `logs`, and `run` folders. Prometheus retention is limited to seven days and 512 MiB.

The supplied dashboard focuses on the ShopFlow API and Node process. A Windows host exporter is not included because the official Windows exporter release is an MSI that installs a service; this setup intentionally avoids that and avoids admin-only service installation.
