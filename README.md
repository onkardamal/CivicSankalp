<p align="center"><img src="./docs/assets/readme-banner.svg" alt="CivicSankalp: citizen app and admin dashboard for local infrastructure issues" width="100%"></p>

CivicSankalp is a civic issue reporting platform for Indian citizens. Citizens report infrastructure and community problems, track status updates, earn impact points, upvote shared issues, comment on reports, and confirm or dispute resolutions. Admins manage reports from a web dashboard served by the same API.

> **Status:** personal project. There is no hosted live demo; run it locally with the steps below.

**Contents:** [Problem](#problem) · [Features](#features) · [Architecture](#architecture) · [Tech stack](#tech-stack) · [Demo](#demo) · [Getting started](#getting-started) · [Testing](#testing) · [Known limitations](#known-limitations) · [Security](#security) · [Contributing](#contributing) · [License](#license)

## Problem

Local problems such as damaged roads or broken street lights are often reported through scattered channels, and the person who reported them rarely hears back. CivicSankalp gives citizens one place to file a report with a location, category and photo, follow its status, and confirm whether it was fixed, while admins triage and update those reports from a single dashboard.

## Features

**Citizen app**

- Onboarding, report creation (GPS, category, photo), feed, "Me Too" upvotes, comments and my reports.
- Withdraw pending reports within 24 hours, emergency flagging, leaderboard and profile.
- Confirm or dispute a resolution, and earn impact points.
- Download an official complaint PDF for a report.

**Admin dashboard**

- Reports table with filters, report detail, status updates, points awarding and admin notes.
- Protected by `ADMIN_PASSWORD`.

**Optional server features**

- AI analysis of a report: summary, tags, a 1-10 priority and a suggested department, plus validation or triage of report photos. The default `mock` provider needs no API key.
- Voice transcription endpoints: `POST /api/transcribe-audio` (OpenAI Whisper) and `POST /api/voice/transcribe` (Azure Speech). Each returns 503 until its keys are set.

## Architecture

```mermaid
flowchart LR
    App["Expo app, citizen<br/>native and web"] -->|"HTTP /api"| API["Express 5 server<br/>port 5000"]
    Admin["Admin web page"] -->|"HTTP /api, page served at /admin"| API
    API -->|"Drizzle ORM"| DB["PostgreSQL"]
    API --> AI["AI provider layer<br/>mock, Gemini, OpenAI, Azure OpenAI"]
    API --> IMG["Image storage<br/>local disk, mounted dir or GCS"]
    API --> PDF["Complaint PDF<br/>pdfkit"]
```

- **Client**: Expo (React Native) with Expo Router, one codebase for mobile and web (`app/`, `components/`). Data fetching uses TanStack Query; the API base URL is set in `lib/query-client.ts`.
- **Server**: Express 5 (TypeScript), default port `5000` (`PORT` overrides it, `server/index.ts`). It serves the API under `/api` and the admin dashboard at `/admin`, which sends `server/templates/admin.html` (`server/routes.ts`). The admin page calls the same `/api` endpoints.
- **Database**: PostgreSQL through Drizzle ORM (`server/storage.ts`). The 6 tables are defined in `shared/schema.ts`: `citizen_profiles`, `reports`, `status_updates`, `report_comments`, `report_votes`, `users`.
- **AI (optional)**: `server/ai.ts` puts one interface in front of Gemini, OpenAI, Azure OpenAI or a mock provider. The default is `mock`, so the app runs without any API key.
- **Complaint PDF and images**: `GET /api/reports/:id/official-complaint.pdf` generates an A4 complaint document (`server/pdf/official-complaint.ts`, built with `pdfkit`). Uploaded images are stored by `uploadToCloudStorageIfConfigured` in `server/routes.ts`, which tries each option in order:
  1. If `PRIVATE_OBJECT_DIR` is set, the file is written to `<PRIVATE_OBJECT_DIR>/public/` and served from `/api/images/:filename`.
  2. Otherwise (or if that write fails), if `DEFAULT_OBJECT_STORAGE_BUCKET_ID` is set, the file is uploaded to that Google Cloud Storage bucket under `public/`. The returned URL uses `PUBLIC_OBJECT_SEARCH_PATHS` when that is an `http(s)` URL, otherwise `https://storage.googleapis.com/<bucket>/public/<file>`.
  3. If neither is set, or neither succeeds, the file is written to local disk at `uploads/public/` and served from `/api/images/:filename`.

The server exposes endpoints under `/api` for reports, citizens, comments, uploads and admin workflows. See `server/routes.ts` for the full list.

### Project structure

```
app/            Expo Router screens (tabs, report detail, onboarding, privacy, terms)
components/     Shared UI (map, report cards, status timeline, category picker)
lib/            Auth context, data store, API client, push notifications
server/         Express API, AI provider layer, PDF generation, admin template
shared/         Drizzle schema shared by client and server
scripts/        check.mjs (CI checks), smoke-api.mjs (API smoke test),
                build.js (static Expo build, needs EXPO_PUBLIC_DOMAIN)
```

## Tech stack

| Layer | Technology |
| --- | --- |
| Mobile and web client | Expo ~54, React Native 0.81.5, React 19.1, Expo Router ~6, TanStack Query ^5 |
| API server | Express ^5, TypeScript ~5.9, run with `tsx` in development and bundled with `esbuild` |
| Database | PostgreSQL via `pg` ^8 and Drizzle ORM ^0.39 (`drizzle-kit` ^0.31 for schema push) |
| AI (optional) | `@google/generative-ai` (Gemini), `openai` ^6 (OpenAI and Azure OpenAI) |
| Files and documents | `multer` for uploads, `@google-cloud/storage` (optional), `pdfkit` for complaint PDFs |
| CI | GitHub Actions on Node 22 with a PostgreSQL 16 service container |

## Demo

No live demo is hosted, and no screenshots are included yet.

## Getting started

### Prerequisites

- Node.js 22 (the version CI uses)
- PostgreSQL (local or hosted)

### Install, configure and run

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

### Environment variables

The server reads `.env.local` and then `.env` (`server/index.ts`). `npm run db:push` reads only `.env.local`, so put `DATABASE_URL` there (or export it in the shell) before creating the tables.

Required:

- **Database**: `DATABASE_URL`.
- **Admin (required for `/admin`)**: `ADMIN_PASSWORD`, `SESSION_SECRET` (32+ random bytes, required in production).

Client notes: only variables prefixed `EXPO_PUBLIC_` reach the client bundle. `EXPO_PUBLIC_API_URL` sets the API base URL for the native app (default `http://localhost:5000`). The web build always uses `http://localhost:5000` (`lib/query-client.ts`).

`.env.example` covers the common options. It does not include `OPENAI_API_KEY`, `OPENAI_MODEL`, `AZURE_OPENAI_ENDPOINT`, `ALLOWED_ORIGINS` or the image-storage variables listed below.

<details>
<summary>All optional variables</summary>

- **Database**: optional `PG_SSL`.
- **AI (optional)**: `AI_PROVIDER` is `mock` (default), `gemini`, `openai` or `azure_openai`.
  - Gemini: `GEMINI_API_KEY`, optional `GEMINI_TEXT_MODEL`, `GEMINI_VISION_MODEL`.
  - OpenAI: `OPENAI_API_KEY`, optional `OPENAI_MODEL`.
  - Azure OpenAI: `AZURE_OPENAI_API_KEY`, `AZURE_RESOURCE_NAME` (or `AZURE_OPENAI_ENDPOINT`), `AZURE_OPENAI_DEPLOYMENT` (or the `_TEXT` and `_VISION` variants).
  - `IMAGE_VALIDATION_STRICT=true` rejects uploads when AI validation fails or is unavailable.
- **Voice transcription (optional, not in `.env.example`)**: `OPENAI_API_KEY` and optional `WHISPER_MODEL` for `/api/transcribe-audio`; `AZURE_SPEECH_KEY` and `AZURE_SPEECH_REGION` for `/api/voice/transcribe`.
- **Image storage (optional)**: `PRIVATE_OBJECT_DIR`, `DEFAULT_OBJECT_STORAGE_BUCKET_ID`, `PUBLIC_OBJECT_SEARCH_PATHS` (see [Architecture](#architecture) for the order they are tried).
- **CORS (optional)**: `ALLOWED_ORIGINS`, a comma-separated list.
- **Client**: `EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_API_KEY` enables Android maps.
- **Deployment domain**: `EXPO_PUBLIC_DOMAIN` is read by `scripts/build.js` for the static Expo build and by the server's CORS allow-list (`server/index.ts`). The client does not read it at runtime.

</details>

### Production build

```bash
npm run server:build
npm run server:prod
```

## Testing

```bash
npm run check
```

`check` runs, in order: `npm run lint` (Expo lint), `npm run typecheck`, `npm run server:build`, and `npm run test:smoke`. The smoke test starts the built server and requests endpoints such as `/api/stats` and `/api/leaderboard`. It skips itself when `DATABASE_URL` is not set. The smoke test reads `DATABASE_URL` only from the shell environment: `npm run check` does not load `.env.local`, so export the variable in the shell to run it.

There are no unit tests or UI tests. The smoke test covers a few read endpoints only; it does not exercise report submission, uploads, AI providers or the admin flow.

CI (GitHub Actions, `.github/workflows/ci.yml`) is configured to run `npm run check` against PostgreSQL 16 on Node 22 on every push and pull request. As of 2026-11-30, runs for this account are not starting (a GitHub account issue, not a code failure); `npm run check` passed locally on Node 24, with the API smoke test skipped because `DATABASE_URL` was not set.

## Known limitations

- The web build always calls `http://localhost:5000`, so a deployed web build needs a code change in `lib/query-client.ts` to reach another API host.
- `.env.example` does not list every variable the server reads (see [Environment variables](#environment-variables)).
- AI features return mock results unless a real provider and its keys are configured.
- The repository root still contains development leftovers that are not part of the app: two Android emulator bug-report zips, `expo_error.log`, `server_error.log`, `fix.js` and `test-openai.ts`.

## Security

- **Admin access**: `/admin` and the admin API need `ADMIN_PASSWORD`. Admin requests carry a bearer token derived from `ADMIN_PASSWORD` with HMAC-SHA256 keyed by `SESSION_SECRET`, compared in constant time (`server/routes.ts`). In production, admin auth is disabled unless `SESSION_SECRET` is at least 32 characters; outside production a built-in development key is used when `SESSION_SECRET` is unset, so always set it on any shared deployment.
- **Citizen identity**: citizen requests identify the user with an `X-User-Id` header and profile updates and account deletion check that it matches the profile id. The header is supplied by the client and is not a verified login.
- **Privacy**: storing a phone number requires an explicit `X-Phone-Consent: true` header. Anonymous reports hide the reporter's id, name and voter list from other users.
- **Rate limits**: `express-rate-limit` limits general API traffic, report submission, AI endpoints and admin login attempts.
- **Secrets**: keep real values in `.env.local` or `.env`; both are git-ignored. The `.env.example` and README values are placeholders.

## Contributing

This is a personal project. Issues and pull requests are welcome; run `npm run check` before opening a pull request.

## License

No license has been chosen yet, so default copyright applies.
