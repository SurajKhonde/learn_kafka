# MarketStream Trader V4.1 — Independent applications

Three independent Node.js projects; no root package.json, Vite configuration, node_modules, or combined application image. Each frontend has its own dependencies, Vite configuration, source, build output, Dockerfile, and Nginx config. The backend contains only the API and market workers. The root Compose file is infrastructure orchestration, not a shared application build.

Virtual funds only. No real-money payments, deposits, withdrawals or cash equivalent. All trading prices come from the existing Binance public market feed.

## Start all services (Windows PowerShell)

In the previous V4 project directory run `docker compose down` (do not add `-v`). Extract V4.1 and enter its root directory. Copy the previous `.env` if customized; otherwise run:

```powershell
Copy-Item .env.example .env
```

Start the stack:

```powershell
docker compose up -d --build
docker compose ps -a
```

| Component | Local URL | Internal service |
|---|---|---|
| User frontend | http://localhost:8080/ | user-frontend:80 |
| Admin frontend | http://localhost:8081/ | admin-frontend:80 |
| Backend API | http://localhost:8000/health | gateway:8080 |

Admin no longer lives at `/admin/` on the user frontend. The three host ports can be configured via WEB_PORT, ADMIN_PORT and API_PORT in the root .env file. Ports are bound to loopback by default. The gateway no longer serves React static files. Both frontend Nginx servers forward API and WebSocket traffic to the gateway, preserving the incoming Host so same-origin cookie authentication works.

The default first-run administrator is `admin` / `admin` for local use only. Change the password immediately; administrative operations require the change first. Existing administrators keep their current passwords; bootstrap credentials do not reset them.

## Independent frontend development

Keep the Compose backend and infrastructure running. From the project root open a terminal for the user application:

```powershell
cd user-frontend
npm install
npm run dev
```

User Vite development: http://localhost:5173/.

In another terminal from the project root:

```powershell
cd admin-frontend
npm install
npm run dev
```

Admin Vite development: http://localhost:5174/.

Both development servers proxy `/api` and `/ws` to http://127.0.0.1:8000 by default. If API_PORT differs, configure BACKEND_URL in each frontend's own `.env`. Use an empty PUBLIC_ORIGIN for default local development. Run `npm run build` inside either frontend to produce its own `dist/`. `npm run preview` serves the corresponding build with its local API proxy. Shared authentication UI and styles are copied into each frontend intentionally; there are no cross-project file imports.

To rebuild just one Docker application from the root:

```powershell
docker compose up -d --build --no-deps user-frontend
docker compose up -d --build --no-deps admin-frontend
```

For backend tests:

```powershell
cd backend
npm install
npm test
```

Backend `npm start` runs the API; additional npm scripts run the individual consumers, initialization and settlement. Running the backend outside Docker requires reachable Kafka, PostgreSQL and Redis with correctly supplied environment variables, and schema/topic initialization. Root Compose remains the simplest way to run infrastructure; PostgreSQL and Redis are not published to the host by default.

## Features preserved from V4

- Registration and password login, separate user/admin session cookies, role-based access, password change, persistent per-user $100 virtual starting balance.
- Admin account search, audited and idempotent virtual allocations, infrastructure monitoring.
- Five pairs, original Binance candlesticks and volume, 1m/5m/15m/1h/4h, zoom/pan, horizontal support and resistance lines, browser-local drawings.
- Buy/Sell on 1m only, fixed 60s from server acceptance, $1 minimum, 80% virtual profit on win, equal prices refund. First recorded tick at or within 5 seconds after expiry determines exit price; missing data refunds after 30 seconds. Stale data disables entry.
- Existing Kafka streams, PostgreSQL settlement worker, history backfill, Redis live state and monitoring.

Compose project name `marketstream-v3` and volume names are preserved. Existing PostgreSQL data and Kafka logs remain when reusing that project's volumes; never run `docker compose down -v` unless intentionally deleting data. V3 anonymous wallets remain separate from registered accounts. Reuse the existing database password with initialized volumes.

## Production considerations

Deploy the user and admin builds independently, each behind a same-origin reverse proxy routing `/api` and `/ws` to the private backend. The bundled Nginx configuration is for root Compose; outside Docker replace its gateway target and Docker resolver with your reachable backend and DNS configuration. For HTTPS, configure `SECURE_COOKIES=true`, set a strong initial `ADMIN_PASSWORD`, and set `PUBLIC_ORIGIN` to the explicit comma-separated allowed HTTPS origins (e.g. `https://trade.example.com,https://admin.example.com`). Keep the database, Kafka, Redis and backend private. Restrict admin access, configure rate limiting and backups, and test authentication, account isolation, chart updates, settlement and recovery. Existing login throttling is process-local and not proxy-aware; configure trusted proxy handling and gateway-level rate limiting before exposing the system. No password recovery or email verification is implemented. Single broker and single database are not highly available.

## Validation scope

Source syntax, relative imports, package separation, Compose YAML and existing six trade-rule unit tests were checked. Full dependency installation, Vite production builds, Nginx configuration runtime, Docker and live browser integration were not verified in the authoring environment.
