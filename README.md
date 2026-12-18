# PulseOps — Service Usage Operations Dashboard

PulseOps is a full-stack service-usage dashboard built with Java 21, Spring Boot 3, React, TypeScript, Vite, Tailwind CSS, and Recharts. It loads the supplied JSON dataset, exposes REST APIs, and presents request volume, error trends, valid cost trends, service comparisons, operational KPIs, and ingestion-quality notices.

## Project structure

```text
PulseOps/
├── backend/                  # Spring Boot REST API and JUnit 5 tests
│   ├── src/main/java/com/pulseops
│   ├── src/main/resources/service-usage.json
│   └── src/test/java/com/pulseops
├── frontend/                 # React + TypeScript + Vite dashboard
│   ├── src/
│   │   ├── components/
│   │   ├── services/
│   │   ├── types/
│   │   └── utils/
│   └── tests/                # Node built-in unit tests for analytics utilities
├── run.bat                   # Windows prerequisite-checked launcher
└── README.md
```

## Data handling decisions

- **Exact duplicates:** remove only records whose original source fields are equal. Deduplication happens before service-name normalization, so case variants are not incorrectly treated as duplicate source records.
- **Service names:** trim whitespace, apply Unicode NFKC normalization, and lowercase using `Locale.ROOT` for filtering and grouping.
- **Missing latency:** keep `p95Ms` as `null`; exclude nulls from average p95 calculations and render them as “Missing”.
- **Negative costs:** retain the source row for investigation, display both the negative amount and an “Excluded” badge in the activity table, report it in data quality, and exclude it from cost totals and daily cost trends.
- **Suspicious service assignment:** flag `payments-api` rows with `requests > 300,000` in both data-quality notices and the activity table, but do not reassign or modify the record.
- **Ordering:** sort records chronologically (with nulls sorted last) for stable charts and tables.

## REST API

Base URL: `http://localhost:8080/api`

| Method | Endpoint | Description |
|---|---|---|
| GET | `/usage` | All normalized records; optional `?service=payments-api` filter |
| GET | `/usage/summary` | Aggregated requests, errors, error rate, average p95, and valid cost; optional service filter |
| GET | `/usage/services` | Sorted canonical service names |
| GET | `/usage/quality` | Dataset-level quality notices with affected record details |

The API returns ISO-8601 dates and camelCase JSON properties (`p95Ms`, `costUsd`). The source JSON uses `p95_ms` and `cost_usd`; Jackson aliases support the source naming while keeping the API contract frontend-friendly.

## Requirements

- Java 21 LTS
- Maven 3.9+ (no Maven Wrapper is currently bundled)
- Node.js 20+ (tested on Node.js 26.13.0)
- npm 10+ (tested on npm 11.20.0; on Windows PowerShell with restricted script policies, use `npm.cmd` and `npx.cmd`)

## Run locally

### Windows quick launcher

```bat
run.bat
```

`run.bat` verifies Java 21, Maven (`mvnw.cmd` or `mvn`), Node.js, and `npm.cmd` before launching the backend on port `8080` and the frontend on port `5173`.

### Manual startup

Terminal 1 — backend:

```bash
cd backend
mvn spring-boot:run
```

Terminal 2 — frontend:

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`. The frontend calls `http://localhost:8080/api` by default. To use another API URL, set `VITE_API_URL` before starting or building the frontend (for example, `VITE_API_URL=http://localhost:8080/api`).

## Test and production build

Backend:

```bash
cd backend
mvn clean test
mvn package
```

Frontend:

```bash
cd frontend
npm install
npm test
npx tsc --noEmit
npm run build
```

On Windows PowerShell where `.ps1` shims are blocked by execution policy, invoke `npm.cmd` and `npx.cmd`.

## Dataset observations

Verified directly against `backend/src/main/resources/service-usage.json`:

- Original records: `241`
- Exact duplicates removed: `1` (`2026-10-12`, `payments-api`, `ap-south-1`, `92,895` requests)
- Records after deduplication: `240` (date range `2026-10-01` to `2026-10-30`)
- Canonical services: `8` (`auth-api`, `ledger`, `media-resize`, `notifications`, `payments-api`, `reports`, `search`, `web-gateway`)
- Missing p95 latency records: `2` (`media-resize` on `2026-10-05`, `auth-api` on `2026-10-15`)
- Negative cost records: `1` (`search` on `2026-10-09`, `-$130.28`)
- Suspicious payments record: `1` (`Payments-API` normalized to `payments-api` on `2026-10-19`, `588,035` requests)
- Total requests: `44,817,354`
- Total errors: `168,255`
- Error rate: `0.37542377%`
- Valid total cost: `$16,860.28`

## Deployment (GitHub + Render + Vercel)

> **Status note:** Deployment configuration files are prepared in the repository, but the application has **not** yet been pushed to GitHub or deployed live to Render/Vercel.

### 1. Push to GitHub

1. Create a GitHub repository.
2. Push the inner project root containing `backend/` and `frontend/` (note the current local folder is nested as `PulseOps/PulseOps/` — keep `backend/` and `frontend/` at the repository root for the paths below).
3. Confirm `.gitignore` excludes `backend/target/`, `frontend/node_modules/`, `frontend/dist/`, and local `.env` files while keeping `frontend/.env.example` and `frontend/package-lock.json`.

### 2. Deploy backend on Render (Docker)

1. In Render, click **New + → Web Service** and connect your GitHub repository.
2. Configure:
   - **Language / Runtime:** `Docker`
   - **Root Directory:** `backend`
   - **Dockerfile Path:** `Dockerfile`
3. Set environment variables:
   - `CORS_ALLOWED_ORIGINS`: your exact deployed Vercel origin (no trailing slash), for example `https://your-pulseops-app.vercel.app`. Multiple exact origins can be comma-separated (`https://prod.vercel.app,http://localhost:5173`). Wildcard `*` is rejected by `CorsConfig`.
   - `PORT`: automatically injected by Render; Spring Boot reads `server.port=${PORT:8080}` (and the Dockerfile entrypoint passes `-Dserver.port=${PORT:-8080}`).
4. Deploy. `backend/Dockerfile` compiles the Java 21 Spring Boot app with Maven 3.9, runs JUnit 5 tests, packages `src/main/resources/service-usage.json` inside the JAR, and runs as a non-root user.
5. Verify the deployed API URL:
   - `https://<your-render-service>.onrender.com/api/usage/summary`
   - `https://<your-render-service>.onrender.com/api/usage/services`
   - `https://<your-render-service>.onrender.com/api/usage/quality`

### 3. Deploy frontend on Vercel (Vite)

1. In Vercel, click **Add New… → Project** and import the same GitHub repository.
2. Configure:
   - **Framework Preset:** `Vite`
   - **Root Directory:** `frontend`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
3. Set environment variable (before building):
   - `VITE_API_URL`: `https://<your-render-service>.onrender.com/api` (include `/api`; trailing slashes are trimmed automatically).
   - In production builds, the frontend does **not** fall back to `http://localhost:8080/api`. If `VITE_API_URL` is missing, the UI displays an explicit configuration error.
4. Deploy. `frontend/vercel.json` provides SPA rewrite support for `index.html`.
5. After Vercel assigns your final production domain (e.g., `https://pulseops.vercel.app`), update `CORS_ALLOWED_ORIGINS` on Render to match it exactly and redeploy the backend if needed.

## Limitations

- This is a read-only analytics dashboard; it does not persist edits or provide record-level remediation workflows.
- The anomaly rule (`payments-api` with `requests > 300,000`) is a transparent threshold for this supplied dataset, not a general-purpose statistical anomaly detector.
- The dataset is packaged on the backend classpath; replacing it requires updating `backend/src/main/resources/service-usage.json` and restarting the API.
- Authentication, authorization, deployment automation, and production observability are outside the current take-home scope.
