# CivicSankalp

A civic issue reporting platform for Indian citizens. Citizens report infrastructure and community problems, track status updates, earn impact points, upvote shared issues, comment on reports, and confirm or dispute resolutions. Admins manage reports from a web dashboard served by the same API.

## Architecture

- **Client**: Expo (React Native) with Expo Router. One codebase for mobile and web. Data fetching with TanStack Query.
- **Server**: Express 5 (TypeScript), default port `5000`. Serves the API under `/api` and the admin dashboard at `/admin`.
- **Database**: PostgreSQL through Drizzle ORM. Tables are defined in `shared/schema.ts`: `citizen_profiles`, `reports`, `status_updates`, `report_comments`, `report_votes`, `users`.
- **AI (optional)**: `server/ai.ts` puts one interface in front of Gemini, OpenAI, Azure OpenAI or a mock provider. It returns a summary, tags, a 1-10 priority and a suggested department for a report, and can validate or triage report photos. The default is `mock`, so the app runs without any API key.
- **Complaint PDF**: `GET /api/reports/:id/official-complaint.pdf` generates an A4 complaint document for a report (`server/pdf/official-complaint.ts`, built with `pdfkit`).
- **Image storage**: local disk by default (`uploads/public/`, served from `/api/images/:filename`), or Google Cloud Storage when configured through environment variables.

```
app/            Expo Router screens (tabs, report detail, onboarding, privacy, terms)
components/     Shared UI (map, report cards, status timeline, category picker)
lib/            Auth context, data store, API client, push notifications
server/         Express API, AI provider layer, PDF generation, admin template
shared/         Drizzle schema shared by client and server
scripts/        check.mjs (CI checks), smoke-api.mjs (API smoke test)
```

## Features

- **Citizen app**: onboarding, report creation (GPS, category, photo), feed, "Me Too" upvotes, comments, my reports, withdraw pending reports within 24 hours, emergency flagging, leaderboard, profile.
- **Admin dashboard**: reports table with filters, report detail, status updates, points awarding, admin notes. Protected by `ADMIN_PASSWORD`.

## Requirements

- Node.js 22 (the version CI uses)
- PostgreSQL (local or hosted)

## Quick start

```bash
npm install
cp .env.example .env.local      # then edit it
npm run db:push                 # create tables in DATABASE_URL
npm run server:dev              # API on http://localhost:5000
npm run expo:dev                # Expo dev server (in a second terminal)
```

The native app reads `EXPO_PUBLIC_API_URL` and otherwise uses `http://localhost:5000` (`lib/query-client.ts`). On an Android emulator, `localhost` is the emulator itself, so set `EXPO_PUBLIC_API_URL=http://10.0.2.2:5000` in `.env.local` or `.env` and restart `npm run expo:dev`. On a physical device, use the host machine's LAN address instead.

Example `.env.local` for the server (placeholder values):

```
DATABASE_URL=postgresql://user:password@localhost:5432/civicsankalp
ADMIN_PASSWORD=choose-a-password
SESSION_SECRET=at-least-32-random-bytes
```

## Environment variables

The server reads `.env.local` and then `.env` (`server/index.ts`). `npm run db:push` reads only `.env.local`, so put `DATABASE_URL` there (or export it in the shell) before creating the tables. Only variables prefixed `EXPO_PUBLIC_` reach the client bundle. `.env.example` covers the common options. It does not include `OPENAI_API_KEY`, `OPENAI_MODEL`, `AZURE_OPENAI_ENDPOINT`, `ALLOWED_ORIGINS` or the image-storage variables listed below.

- **Database**: `DATABASE_URL`, optional `PG_SSL`.
- **Admin (required for `/admin`)**: `ADMIN_PASSWORD`, `SESSION_SECRET` (32+ random bytes, required in production).
- **AI (optional)**: `AI_PROVIDER` is `mock` (default), `gemini`, `openai` or `azure_openai`.
  - Gemini: `GEMINI_API_KEY`, optional `GEMINI_TEXT_MODEL`, `GEMINI_VISION_MODEL`.
  - OpenAI: `OPENAI_API_KEY`, optional `OPENAI_MODEL`.
  - Azure OpenAI: `AZURE_OPENAI_API_KEY`, `AZURE_RESOURCE_NAME` (or `AZURE_OPENAI_ENDPOINT`), `AZURE_OPENAI_DEPLOYMENT` (or the `_TEXT` and `_VISION` variants).
  - `IMAGE_VALIDATION_STRICT=true` rejects uploads when AI validation fails or is unavailable.
- **Image storage (optional)**: `DEFAULT_OBJECT_STORAGE_BUCKET_ID`, `PUBLIC_OBJECT_SEARCH_PATHS`, `PRIVATE_OBJECT_DIR`.
- **CORS (optional)**: `ALLOWED_ORIGINS`, a comma-separated list.
- **Client**: `EXPO_PUBLIC_API_URL` sets the API base URL for the native app (default `http://localhost:5000`). The web build always uses `http://localhost:5000` (`lib/query-client.ts`). `EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_API_KEY` enables Android maps.
- **Deployment domain**: `EXPO_PUBLIC_DOMAIN` is read by `scripts/build.js` for the static Expo build and by the server's CORS allow-list (`server/index.ts`). The client does not read it at runtime.

## Checks

```bash
npm run check
```

`check` runs, in order: `npm run lint` (Expo lint), `npm run typecheck`, `npm run server:build`, and `npm run test:smoke`. The smoke test starts the built server and requests endpoints such as `/api/stats` and `/api/leaderboard`. It skips itself when `DATABASE_URL` is not set. The smoke test reads `DATABASE_URL` only from the shell environment: `npm run check` does not load `.env.local`, so export the variable in the shell to run it.

GitHub Actions (`.github/workflows/ci.yml`) runs the same `npm run check` on every push and pull request, against a PostgreSQL 16 service container on Node 22.

## Production build

```bash
npm run server:build
npm run server:prod
```

## API

The server exposes endpoints under `/api` for reports, citizens, comments, uploads and admin workflows. See `server/routes.ts` for the full list.
