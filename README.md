# NewsPulse

Real-time equity & macro market intelligence workstation combining live market quotes, Yahoo Finance RSS news volatility ranking, time-series trend analysis, interactive OHLCV charts, forex matrix, and a geopolitical risk map.

## Quick Start

1. **Install dependencies**

   ```bash
   npm install
   ```

2. **Configure environment variables**

   Copy `.env.example` to `.env` and populate any API keys or database credentials you wish to enable:

   ```bash
   cp .env.example .env
   ```

   - **AI & Live Quotes (Server-Side Only)**: Set `GEMINI_API_KEY` and `FINNHUB_API_KEY` in `.env`. Both are read strictly on the server and are never exposed to the browser bundle.
   - **PostgreSQL Persistence (Optional)**: Set `SQL_HOST`, `SQL_PORT`, `SQL_DB_NAME`, `SQL_USER`, `SQL_PASSWORD`, and `SQL_SSL` in `.env` (plus `SQL_ADMIN_USER` / `SQL_ADMIN_PASSWORD` when running Drizzle schema pushes). When unset, the server falls back gracefully without crashing.
   - **Firebase Authentication (Optional)**: Set `FIREBASE_PROJECT_ID` (server) and `VITE_FIREBASE_*` (client) variables in `.env` (see `firebase-applet-config.example.json` for field reference). The app does not read `firebase-applet-config.json`; when unset, Sign-In is disabled with a console warning while RSS feeds, charts, and sectors continue to work normally.

3. **Run development server**

   ```bash
   npm run dev
   ```

   The application serves on `http://localhost:3000` by default (configurable via `PORT`).

## Scripts

- `npm run dev` — Start the Express + Vite development server
- `npm run build` — Build the production client bundle (`dist/`)
- `npm run start` — Start the server (`tsx server.ts`)
- `npm run lint` — Run TypeScript typechecking (`tsc --noEmit`)
- `npx --yes tsx --test src/utils/*.test.ts` — Run unit tests

## Security Notes

- Never commit `.env`, `firebase-applet-config.json`, service-account JSON keys, or database credentials.
- Third-party API keys (`GEMINI_API_KEY`, `FINNHUB_API_KEY`) and PostgreSQL connection settings are read exclusively on the server (`server.ts`, `src/db/*`).
