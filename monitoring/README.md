# ShopFlow local monitoring

This stack runs the complete local ShopFlow environment with one Docker Compose command:

- PostgreSQL database
- ShopFlow NestJS API
- Prometheus metrics collection
- Grafana dashboard

## Requirements

- Docker Desktop for Windows must be running.
- Run commands from `D:\ShopFlow\monitoring`.

## First-time setup

Generate local monitoring secrets and download the pinned images:

```powershell
Set-Location D:\ShopFlow\monitoring
.\scripts\install-monitoring.ps1
```

The script creates ignored local files under `monitoring\.env` and `monitoring\secrets`.

## Start everything

```powershell
Set-Location D:\ShopFlow\monitoring
docker compose up -d --build
```

This starts the services in dependency order:

```text
PostgreSQL -> ShopFlow API -> Prometheus -> Grafana
```

The API automatically runs Prisma migrations before starting. The existing backend `.env` supplies values such as `JWT_SECRET`; Compose overrides `DATABASE_URL` to use the internal PostgreSQL service.

## Verify

```powershell
.\scripts\test-monitoring.ps1
```

Expected results:

- PostgreSQL is healthy
- ShopFlow API is healthy on `127.0.0.1:3001`
- Prometheus is ready on `127.0.0.1:9090`
- Grafana is healthy on `127.0.0.1:3000`
- Prometheus reports the `shopflow-api` target as `up`

Open the applications here:

- Grafana: <http://127.0.0.1:3000>
- Prometheus: <http://127.0.0.1:9090>
- ShopFlow API: <http://127.0.0.1:3001>
- API documentation: <http://127.0.0.1:3001/docs>

Grafana dashboard: **ShopFlow / ShopFlow Monitoring Overview**.

## Stop and reset

Stop services while preserving data:

```powershell
docker compose down
```

Stop services and delete all local database, Prometheus, and Grafana data:

```powershell
docker compose down -v
```

Only use `down -v` when you intentionally want a fresh database and monitoring history.
