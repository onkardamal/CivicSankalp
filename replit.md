# CivicSankalp

A fully-functional civic issue reporting platform for Indian citizens. Citizens can report infrastructure and community problems, track their status, earn impact points, view community leaderboards, upvote shared issues, comment on reports, and confirm or dispute resolutions. Admins can manage all reports through a web dashboard.

## Architecture

- **Frontend**: Expo (React Native) with Expo Router, deployed as a mobile + web app
- **Backend**: Express.js (TypeScript) API server on port 5000
- **Database**: PostgreSQL via Drizzle ORM (Replit built-in PostgreSQL)
- **AI**: OpenAI integration for smart issue analysis and priority scoring (background processing)
- **Image storage**: Replit Object Storage (bucket: `DEFAULT_OBJECT_STORAGE_BUCKET_ID`), served via `/api/images/:filename` proxy endpoint

## Key Features

### Citizen App (Expo)
- Onboarding flow with name + phone (stored to cloud DB)
- Home feed showing all community reports from the database
- Report submission with GPS location, category picker, photo upload (Replit Object Storage), and AI analysis
- Community "Me Too" upvote button on every report card and detail view
- Follow-up comments / discussion thread on every report
- Citizen resolution confirmation: reporter can confirm or dispute a resolved report
- My Reports tab with status filters
- Withdraw own pending reports within 24 hours
- Emergency/URGENT banner for flagged reports
- Leaderboard showing top civic contributors
- Profile management + account deletion

### Admin Panel (`/admin`)
- Live dashboard with real-time statistics
- Full reports table with search and status filters
- Click any report to see details including AI analysis and attached photos
- Update report status with admin notes
- Points automatically awarded to reporters on verification/resolution

### AI Integration
- Background AI analysis on every new report submission
- Auto-generates summary, priority score (1-10), and relevant tags
- Priority reason explanation shown in report detail view

## API Endpoints

| Method | Path | Description |
|--------|------|-------------|
| GET | /api/reports | All reports (sorted by date) |
| POST | /api/reports | Submit new report |
| GET | /api/reports/mine | Reports by citizen ID |
| GET | /api/reports/:id | Single report |
| DELETE | /api/reports/:id | Delete report (admin) |
| DELETE | /api/reports/:id/withdraw | Citizen withdraw own pending report |
| GET | /api/reports/:id/updates | Status timeline |
| PATCH | /api/reports/:id/status | Update status (admin) |
| POST | /api/reports/:id/upvote | Toggle "Me Too" upvote |
| POST | /api/reports/:id/feedback | Citizen resolution feedback (confirmed/disputed) |
| GET | /api/reports/:id/comments | Get discussion comments |
| POST | /api/reports/:id/comments | Post a comment |
| POST | /api/upload-image | Upload image (base64 → Replit Object Storage), returns absolute HTTPS URL |
| GET | /api/images/:filename | Serve uploaded image |
| GET | /api/citizens/:id | Get citizen profile |
| POST | /api/citizens | Create/update profile |
| PATCH | /api/citizens/:id | Update profile |
| DELETE | /api/citizens/:id | Delete account |
| GET | /api/leaderboard | Top citizens by points |
| GET | /api/stats | Aggregate stats |
| POST | /api/admin/login | Admin authentication |

## Database Schema

- `citizen_profiles` - User profiles (id, full_name, phone, impact_points, total_reports, resolved_reports)
- `reports` - Issue reports (title, description, category, status, priority, lat/lon, ai_summary, ai_tags, is_emergency, upvote_count, upvoted_by, citizen_feedback, citizen_feedback_note, citizen_feedback_at, etc.)
- `status_updates` - History of status changes (report_id, old_status, new_status, note, author_name)
- `report_comments` - Discussion comments on reports (report_id, author_id, author_name, body)

## Impact Points System

- +5 points when report is submitted
- +10 points when report is verified
- +25 points when report is resolved
- Points reversed on withdraw

## Image Storage

Images are stored in Replit Object Storage under the `public/` prefix (bucket ID in `DEFAULT_OBJECT_STORAGE_BUCKET_ID` env var). The upload endpoint accepts base64-encoded images, saves them with UUID filenames to object storage, and returns an absolute HTTPS URL (`{origin}/api/images/{filename}`). The URL is derived from the incoming request headers (`x-forwarded-proto` + `x-forwarded-host`) so it works correctly in any deployment environment. The `/api/images/:filename` endpoint proxies downloads from object storage.

Client-side `resolveImageUri()` passes through absolute `https://` URLs unchanged, and converts legacy relative `/api/images/` paths to full URLs using `getApiUrl()`. Old `file://` or `content://` local URIs (pre-object-storage) show an icon + "Photo unavailable" placeholder text.

## Development

```bash
# Start backend (port 5000)
npm run server:dev

# Start frontend (port 8081)
npm run expo:dev
```

## Tech Stack

- Expo SDK 54 / Expo Router 6
- React Query for server state
- Drizzle ORM + PostgreSQL
- Express.js + TypeScript
- OpenAI API (for AI analysis)
- Inter font, Navy/Emerald color scheme
- NativeTabs (iOS 26+ liquid glass)
