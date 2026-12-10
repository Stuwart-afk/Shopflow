# ShopFlow — Automotive Workshop Operations Platform

**ShopFlow** is a full-stack automotive repair shop operations platform that connects **Customers**, **Service Advisors**, **Vehicle Inspectors**, **Mechanics**, and **Shop Administrators/Owners** across a unified real-time workflow.

---

## Core Workflow (End-to-End)

1. **Book Appointment:** Customers book service slots via the mobile app (`requested`), or staff create walk-in/phone bookings via the web portal (`confirmed`). Capacity, operating hours, closed dates, and vehicle conflicts are enforced automatically.
2. **Confirm & Create Repair Job:** Service Advisors confirm requested bookings and convert them into tracked repair jobs (`SF-YYYY-NNNN`).
3. **Vehicle Check-In & Initial Inspection:** Staff check in the vehicle (`received` → `inspection`), assign a Vehicle Inspector, and record diagnostic findings.
4. **Catalog Estimate & Customer Approval:** Advisors build itemized labor/parts estimates (`awaiting_approval`), and Customers approve or reject items from mobile.
5. **Mechanic Assignment & Repair Execution:** Advisors dispatch Mechanics (`scheduled` → `in_progress`), who document work performed, parts used, and hand off for quality check (`completed_for_quality_check`).
6. **Final Quality Inspection (QC):** The assigned Vehicle Inspector (enforced not to be the assigned Mechanic) verifies every approved estimate item (`quality_check`). Failed checks return the job to `in_progress`; passing all checks moves it to `ready_for_pickup`.
7. **Vehicle Delivery & Completion:** Advisors record recipient identity verification and complete delivery (`delivered`), automatically marking the linked appointment as **`completed`**.

---

## Repository Structure

| Directory / File | Description |
| :--- | :--- |
| `backend/` | NestJS 12 REST API + SSE realtime stream (`/realtime/stream`), Prisma 7 + PostgreSQL, Swagger UI (`/docs`), Prometheus metrics (`/metrics`). |
| `web/` | Next.js 16 + React 19 + Tailwind CSS 4 staff portal for **Admin / Owner**, **Service Advisor**, and **Vehicle Inspector**. |
| `mobile-xpo/` | Expo (~58) + React Native app for **Customer**, **Mechanic**, and **Vehicle Inspector**. |
| `monitoring/` | Optional Prometheus + Grafana Docker stack (`monitoring/compose.yaml`). |
| `shopflow-openapi.yaml` | OpenAPI 3 specification served by the backend at `/docs` in development. |
| `Makefile` | Convenience commands (e.g. `make dev` to launch `web`, `backend`, and `mobile-xpo` on Windows). |

---

## Prerequisites

- **Node.js** 20+ and **npm**
- **PostgreSQL** 15+ (running locally or accessible via connection string)
- **Git**
- *(Mobile)* **Expo Go** on a physical iOS/Android device, or Android Studio / Xcode simulator
- *(Optional)* **Docker Desktop** for `monitoring/`

---

## Getting Started From Scratch

### 1. Clone the Repository

```bash
git clone <your-repo-url>
cd Shopflow
```

### 2. Backend Setup (`backend/`)

```bash
cd backend
npm install
```

Create your environment file from the example:

```bash
# macOS / Linux
cp .env.example .env

# Windows PowerShell
Copy-Item .env.example .env
```

Edit `backend/.env` and set at least:
- `DATABASE_URL` — your PostgreSQL connection string (e.g. `postgresql://postgres:your_password@localhost:5432/shopflow?schema=public`)
- `JWT_SECRET` — a long random secret string
- `PORT=3001`
- `CORS_ORIGINS="http://localhost:3000,http://127.0.0.1:3000"`

Run Prisma migrations, generate the client, and seed initial data:

```bash
npx prisma migrate dev
npx prisma generate
npx prisma db seed
```

Start the backend API server:

```bash
npm run start:dev
```

- API base URL: `http://localhost:3001`
- Swagger UI (non-production): `http://localhost:3001/docs`

---

### 3. Web Staff Portal Setup (`web/`)

Open a new terminal:

```bash
cd web
npm install
```

Create `web/.env.local` from `web/.env.example`:

```bash
# macOS / Linux
cp .env.example .env.local

# Windows PowerShell
Copy-Item .env.example .env.local
```

Ensure `web/.env.local` contains:

```env
NEXT_PUBLIC_API_URL="http://localhost:3001"
```

Start the Next.js development server:

```bash
npm run dev
```

- Web portal URL: `http://localhost:3000`
- Staff login page: `http://localhost:3000/login`

---

### 4. Mobile App Setup (`mobile-xpo/`)

Open a new terminal:

```bash
cd mobile-xpo
npm install
```

Create `mobile-xpo/.env.local` from `mobile-xpo/.env.example`:

```bash
# macOS / Linux
cp .env.example .env.local

# Windows PowerShell
Copy-Item .env.example .env.local
```

Update `mobile-xpo/.env.local` with the backend URL reachable from your device/emulator:
- **Physical phone (Expo Go on same Wi-Fi):** `EXPO_PUBLIC_API_URL=http://<YOUR_PC_LAN_IP>:3001`
- **Android Emulator:** `EXPO_PUBLIC_API_URL=http://10.0.2.2:3001`
- **iOS Simulator / Web:** `EXPO_PUBLIC_API_URL=http://localhost:3001`

Start Expo:

```bash
npx expo start -c
```

Scan the QR code with **Expo Go**, or press `a` (Android) / `i` (iOS) / `w` (Web).

---

### 5. Optional: Monitoring Stack (`monitoring/`)

To run Prometheus and Grafana alongside the backend:

```bash
docker compose -f monitoring/compose.yaml up -d
```

See [monitoring/README.md](monitoring/README.md) for dashboard and token configuration.

---

## Quick Start (Windows `Makefile`)

If you have `make` installed on Windows and your `.env` files and database are already configured, you can launch `web`, `backend`, and `mobile-xpo` together in separate PowerShell windows:

```powershell
make dev
```

---

## Testing & Verification

### Backend (`backend/`)
```bash
npm test          # Unit tests (Vitest)
npm run test:e2e  # End-to-end tests
npm run lint      # Oxlint type-aware lint
npm run build     # Production NestJS build
```

### Web (`web/`)
```bash
npx tsc --noEmit  # TypeScript check
npm run lint      # ESLint
npm run test:e2e  # Playwright E2E tests
npm run build     # Production Next.js build
```

### Mobile (`mobile-xpo/`)
```bash
npx tsc --noEmit  # TypeScript check
```
