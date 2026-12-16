# ShopFlow — Automotive Workshop Operations Platform

**ShopFlow** is a cross-platform automotive repair shop management and digital job-tracking system. It connects **Customers**, **Service Advisors**, **Vehicle Inspectors**, **Mechanics**, and **Shop Administrators** across a unified real-time workflow—eliminating double bookings, paper job cards, and opaque repair statuses.

---

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Backend API** | NestJS 12, TypeScript, Prisma 7, PostgreSQL, Swagger / OpenAPI (`/docs`), Server-Sent Events (`/realtime/stream`), Nodemailer |
| **Web Portal** | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4 |
| **Mobile App** | Expo (~58), React Native 0.88, React Navigation, Expo SecureStore |
| **Testing & Lint** | Vitest (backend unit & E2E), Playwright (web E2E), Oxlint, ESLint, TypeScript (`tsc --noEmit`) |
| **DevOps & Monitoring** | Docker Compose, Prometheus + Grafana (`monitoring/`) |

---

## User Roles & Platforms

| Role | Platform | Core Responsibilities |
| :--- | :--- | :--- |
| **Admin / Shop Owner** (`admin`) | Web (`web/`) | Manage users & roles, service/parts catalog & pricing history, shop hours/closed days, live operations, operational reports, and audit logs. |
| **Service Advisor** (`service_advisor`) | Web (`web/`) | Confirm/reschedule appointments, check in vehicles, build versioned repair estimates, dispatch mechanics, and complete vehicle delivery. |
| **Vehicle Inspector** (`vehicle_inspector`) | Web (`web/`) & Mobile (`mobile-xpo/`) | Perform initial diagnostic inspections (`InspectionReport`) and independent final quality checks (`QualityInspectionAttempt`) before pickup. |
| **Mechanic** (`mechanic`) | Mobile (`mobile-xpo/`) | View assigned jobs, start/pause repair work, log labor & parts used, and submit completed work for quality inspection. |
| **Customer** (`customer`) | Mobile (`mobile-xpo/`) | Book appointments, manage vehicles, track live repair job progress, approve/reject itemized estimates, and view repair history. |

---

## End-to-End Repair Workflow

```mermaid
flowchart LR
    A["Book Appointment<br/>(requested / confirmed)"] --> B["Check-In & Job Card<br/>SF-YYYY-NNNN (received)"]
    B --> C["Initial Inspection<br/>(inspection)"]
    C --> D["Estimate & Approval<br/>(awaiting_approval)"]
    D --> E["Assign & Repair<br/>(scheduled → in_progress)"]
    E --> F["Quality Check (QC)<br/>(completed_for_quality_check / quality_check)"]
    F -- "Failed QC" --> E
    F -- "Passed QC" --> G["Ready for Pickup<br/>(ready_for_pickup)"]
    G --> H["Vehicle Delivery<br/>(delivered + Appointment completed)"]
```

1. **Appointment Scheduling:** Customers request slots via mobile (`requested`), or staff create walk-in/phone bookings (`confirmed`). The backend enforces shop operating hours, closed dates, concurrent service capacity, and vehicle booking conflicts.
2. **Check-In & Job Card Creation:** Advisors confirm bookings and convert them into tracked repair jobs (`SF-YYYY-NNNN`).
3. **Initial Inspection:** Staff check in the vehicle (`received` → `inspection`), assign a Vehicle Inspector, and log diagnostic findings.
4. **Versioned Estimates & Approval:** Advisors build itemized labor/parts estimates (`awaiting_approval`). Customers approve or reject line items from the mobile app, with full revision history (`EstimateRevision`).
5. **Mechanic Execution:** Assignment puts approved work in Awaiting repair (`scheduled`). Mechanics submit a completion time, start their own jobs (`in_progress`), and document work and parts before handing off (`completed_for_quality_check`).
6. **Independent Quality Inspection (QC):** A Vehicle Inspector (enforced not to be the job's assigned Mechanic) verifies every approved item. Failed checks return the job to `in_progress`; passing all checks advances it to `ready_for_pickup`.
7. **Delivery & Completion:** Advisors verify recipient identity (`VehicleDelivery`) and mark the job `delivered`, automatically marking the linked appointment **`completed`**.

---

## Appointment timing and estimated completion

- The shop uses Manila time. Starts occur every 30 minutes from opening. One visit reserves one place across all selected services. Unfinished work continues on open days, skipping closed dates. The server checks each shift again when saving.
- Customer booking lead time (`CUSTOMER_LEAD_MINUTES`) and the customer cancellation or rescheduling cutoff (`CUSTOMER_CHANGE_MINUTES`) both default to 120 minutes. Staff can book earlier openings. Set these backend variables in minutes and restart the API.
- An unconfirmed request appears as expired at its scheduled start and releases capacity. This is calculated on read. Staff mark confirmed arrivals as no-shows manually after `NO_SHOW_GRACE_MINUTES` (default 30) if no job exists. Appointment updates can send the latest `updated_at` as the `expectedUpdatedAt` query parameter. Refresh after a 409 conflict.
- After the customer resolves all items with at least one approval, the advisor assigns a mechanic. Assignment moves the repair to **Awaiting repair** automatically. Confirm the assignment again after a revised quotation, even if the mechanic stays the same.
- Open the assigned job on the mechanic app. The suggested finish uses booked service durations, workshop hours and recorded holds. Review it against the authorized items, edit the Manila date and time if needed, and choose **Submit time to advisor**. The note stays internal. Use **Start repair** to record the actual start. Advisor review can continue during work.
- On the advisor or admin repair job page, use **Confirm and notify customer** or **Request clarification**. A clarification before starting requires another submission. Only a confirmed time appears in customer tracking and in-app notifications. The prior confirmed time remains visible while a revision is reviewed. Times are estimates and disappear when ready for pickup, delivered or cancelled.
- Keep the repair job assignment and completion audit events. These store the review history and current published estimate. Reassignment clears a pending review. Started work that runs late stays reserved through the current shift. Review conflicts when extending work or changing hours.
- To check carryover, book two hours at 4 PM with the shop open 8 AM to 5 PM. Expect 9 AM on the next open day. With capacity one, an overlapping 8 AM booking should fail and a 9 AM booking should fit for another vehicle.

## Repository Structure

| Path | Description |
| :--- | :--- |
| `backend/` | NestJS 12 REST API, Prisma 7 schema/migrations/seed, SSE realtime stream (`/realtime/stream`), Swagger UI (`/docs`), and Prometheus metrics (`/metrics`). |
| `web/` | Next.js 16 staff portal for **Admin**, **Service Advisor**, and **Vehicle Inspector** (`/admin/*`, `/advisor/*`, `/inspector/*`). |
| `mobile-xpo/` | Expo (~58) + React Native app for **Customer**, **Mechanic**, and **Vehicle Inspector**. |
| `monitoring/` | Optional Prometheus + Grafana Docker stack (`monitoring/compose.yaml`). |
| `docker-compose.yml` | Production-style container setup for PostgreSQL 16, `backend`, and `web`. |
| `.env.docker.example` | Environment template for `docker-compose.yml`. |
| `shopflow-openapi.yaml` | OpenAPI 3 specification served by the backend at `/docs` in development. |
| `Makefile` | Windows convenience shortcut (`make dev`) to launch `web`, `backend`, and `mobile-xpo`. |

---

## Prerequisites

- **Node.js** 20+ and **npm**
- **PostgreSQL** 15+ (local installation or Docker)
- **Git**
- *(Mobile)* **Expo Go** on a physical iOS/Android device, or Android Studio / Xcode simulator
- *(Optional)* **Docker Desktop** (for `docker-compose.yml` or `monitoring/`)

---

## Getting Started From Scratch

### Option A: Local Development (Recommended for Coding)

#### 1. Clone the Repository

```bash
git clone <your-repo-url>
cd Shopflow
```

#### 2. Backend Setup (`backend/`)

```bash
cd backend
npm install
```

Create `backend/.env` from the example:

```bash
# macOS / Linux
cp .env.example .env

# Windows PowerShell
Copy-Item .env.example .env
```

Update `backend/.env` with your PostgreSQL credentials and a strong JWT secret:

```env
DATABASE_URL="postgresql://postgres:your_postgres_password@localhost:5432/shopflow?schema=public"
JWT_SECRET="replace-with-a-long-random-secret-key"
PORT=3001
NODE_ENV="development"
CORS_ORIGINS="http://localhost:3000,http://127.0.0.1:3000"
```

*(Optional)* Configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, and `SMTP_FROM` in `backend/.env` if you want email notifications and password-reset emails enabled.

Run database migrations, generate the Prisma client, and seed initial data:

```bash
npx prisma migrate dev
npx prisma generate
npx prisma db seed
```

Start the backend API server:

```bash
npm run start:dev
```

- **API Base URL:** `http://localhost:3001`
- **Swagger UI (non-production):** `http://localhost:3001/docs`

#### 3. Web Staff Portal Setup (`web/`)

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

- **Web Portal:** `http://localhost:3000`
- **Login Page:** `http://localhost:3000/login`

#### 4. Mobile App Setup (`mobile-xpo/`)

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

Set `EXPO_PUBLIC_API_URL` in `mobile-xpo/.env.local` to match how you are running the app:
- **Physical device (Expo Go on same Wi-Fi):** `EXPO_PUBLIC_API_URL=http://<YOUR_PC_LAN_IP>:3001`
- **Android Emulator:** `EXPO_PUBLIC_API_URL=http://10.0.2.2:3001`
- **iOS Simulator / Web:** `EXPO_PUBLIC_API_URL=http://localhost:3001`

Start Expo:

```bash
npx expo start -c
```

Scan the QR code with **Expo Go**, or press `a` (Android), `i` (iOS), or `w` (Web).

#### Quick Start Shortcut (Windows `Makefile`)

Once `.env` files and PostgreSQL are configured, you can start `web`, `backend`, and `mobile-xpo` together in separate PowerShell windows:

```powershell
make dev
```

---

### Option B: Docker Compose (PostgreSQL + Backend + Web)

To run PostgreSQL, the NestJS backend (automatically running `npx prisma migrate deploy`), and the Next.js web portal in containers:

```bash
# macOS / Linux
cp .env.docker.example .env

# Windows PowerShell
Copy-Item .env.docker.example .env
```

Edit `.env` to set `POSTGRES_PASSWORD`, `JWT_SECRET`, `NEXT_PUBLIC_API_URL`, and `CORS_ORIGINS`, then build and start:

```bash
docker compose up -d --build
```

- **Web Portal:** `http://localhost:3000`
- **Backend API:** `http://localhost:3001`

---

### Optional: Prometheus & Grafana Monitoring (`monitoring/`)

To spin up Prometheus and Grafana dashboards for backend metrics (`/metrics`):

```bash
docker compose -f monitoring/compose.yaml up -d
```

See [monitoring/README.md](monitoring/README.md) for dashboard setup and `SHOPFLOW_METRICS_TOKEN` configuration.

---

## Testing & Verification

### Backend (`backend/`)

```bash
npm test          # Unit tests (Vitest)
npm run test:e2e  # End-to-end tests (Vitest E2E config)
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
