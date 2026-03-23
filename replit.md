# CivicSankalp

A fully-functional civic issue reporting platform for Indian citizens. Citizens can report infrastructure and community problems, track their status, earn impact points, and view community leaderboards. Admins can manage all reports through a web dashboard.

## Architecture

- **Frontend**: Expo (React Native) with Expo Router, deployed as a mobile + web app
- **Backend**: Express.js (TypeScript) API server on port 5000
- **Database**: PostgreSQL via Drizzle ORM (Replit built-in PostgreSQL)
- **AI**: OpenAI integration for smart issue analysis and priority scoring (background processing)

## Key Features

### Citizen App (Expo)
- Onboarding flow with name + phone (stored to cloud DB)
- Home feed showing all community reports from the database
- Report submission with GPS location, category picker, photo upload, and AI analysis
- My Reports tab with status filters
- Leaderboard showing top civic contributors
- Profile management

### Admin Panel (`/admin`)
- Live dashboard with real-time statistics
- Full reports table with search and status filters
- Click any report to see details including AI analysis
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
| DELETE | /api/reports/:id | Delete report |
| GET | /api/reports/:id/updates | Status timeline |
| PATCH | /api/reports/:id/status | Update status (admin) |
| GET | /api/citizens/:id | Get citizen profile |
| POST | /api/citizens | Create/update profile |
| PATCH | /api/citizens/:id | Update profile |
| GET | /api/leaderboard | Top citizens by points |
| GET | /api/stats | Aggregate stats for admin |

## Database Schema

- `citizen_profiles` - User profiles (id, full_name, phone, impact_points, total_reports, resolved_reports)
- `reports` - Issue reports (title, description, category, status, priority, lat/lon, ai_summary, ai_tags, etc.)
- `status_updates` - History of status changes (report_id, old_status, new_status, note, author_name)

## Impact Points System

- +5 points when report is submitted
- +10 points when report is verified
- +25 points when report is resolved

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
