# CivicSankalp

A civic issue reporting platform for Indian citizens. Citizens can report infrastructure and community problems, track status updates, earn impact points, view leaderboards, upvote shared issues, comment on reports, and confirm or dispute resolutions. Admins can manage reports through a web dashboard.

## Architecture

- **Client**: Expo (React Native) + Expo Router (mobile + web)
- **Server**: Express.js (TypeScript) API (default port `5000`)
- **Database**: PostgreSQL via Drizzle ORM
- **AI**: Gemini API (optional; used for issue analysis/automation; defaults to mock mode if not configured)
- **Image storage**:
  - Local disk (default): stored in `uploads/public/` and served from `/api/images/:filename`
  - Optional cloud storage: Google Cloud Storage when configured via env vars

## Features

- **Citizen app**: onboarding, report creation (GPS + category + photo), feed, “Me Too” upvotes, comments, my reports, withdraw pending reports (24h), emergency flagging, leaderboard, profile management
- **Admin panel**: dashboard, reports table + filters, report detail, status updates, points awarding, admin notes

## Requirements

- Node.js (LTS recommended)
- PostgreSQL (local or hosted)

## Environment variables

Create a `.env.local` (recommended for local dev) or `.env` file.

- **Database**
  - `DATABASE_URL`: Postgres connection string

- **Admin (required for `/admin`)**
  - `ADMIN_PASSWORD`: admin password
  - `SESSION_SECRET`: required in production (32+ random bytes)

- **AI (optional)**
  - `AI_PROVIDER`: set to `gemini` to enable Gemini, otherwise `mock`
  - `GEMINI_API_KEY`: Gemini (Google AI Studio) API key

- **Image storage (optional)**
  - `DEFAULT_OBJECT_STORAGE_BUCKET_ID`: GCS bucket name (enables cloud uploads)
  - `PUBLIC_OBJECT_SEARCH_PATHS`: public base URL for your bucket (optional)
  - `PRIVATE_OBJECT_DIR`: mounted directory path for platform/container storage (optional)

- **CORS / origins (optional)**
  - `ALLOWED_ORIGINS`: comma-separated list of allowed origins

## Development

Install dependencies:

```bash
npm install
```

Start the API server (port `5000`):

```bash
npm run server:dev
```

Start the Expo app (Metro):

```bash
npm run expo:dev
```

## Build / production

- Build the server bundle:

```bash
npm run server:build
```

- Run server in production mode:

```bash
npm run server:prod
```

## API (high level)

The server exposes endpoints under `/api` for reports, citizens, comments, uploads, and admin workflows (see `server/routes.ts`).

