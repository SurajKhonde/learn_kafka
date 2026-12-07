# MarketStream Admin Frontend

Independent React + Vite application.

With the backend running on port 8000, run `npm install` then `npm run dev`. Open http://localhost:5174/. `npm run build` creates `dist/`; `npm run preview` serves the build with the same backend proxy. Copy `.env.example` to `.env` to change the backend URL. Use a same-origin API and WebSocket reverse proxy when deploying; the included Nginx config targets Docker service `gateway:8080`.

Virtual funds only; no real-money payments or withdrawals.
