# CivicSankalp - Civic Issue Reporting Platform

## Overview
CivicSankalp is a mobile app for Indian citizens to report civic issues (potholes, waste, water, electricity, drainage, safety). Built with Expo Router + React Native. Users earn impact points for reporting and resolving issues. Features a leaderboard to gamify civic participation.

## Tech Stack
- **Frontend**: Expo SDK 54, Expo Router (file-based routing), React Native
- **State**: AsyncStorage for local persistence, React Query for data fetching, React Context for auth
- **UI**: Custom components, @expo/vector-icons (Ionicons, MaterialCommunityIcons), expo-linear-gradient
- **Fonts**: @expo-google-fonts/inter (Inter_400Regular, Inter_600SemiBold, Inter_700Bold)
- **Backend**: Express on port 5000 (serves landing page + API)
- **Frontend Dev Server**: Expo on port 8081

## App Structure
```
app/
  _layout.tsx          # Root layout with providers (Auth, Query, Fonts)
  onboarding.tsx       # First-time user setup (name + phone)
  (tabs)/
    _layout.tsx        # Tab bar with liquid glass support
    index.tsx          # Home dashboard (stats, reports feed, FAB)
    report.tsx         # New report form (category, title, desc, photos, location)
    my-reports.tsx     # User's reports with status filters
    leaderboard.tsx    # Civic heroes ranking with podium
    profile.tsx        # User profile, edit, settings
  report/
    [id].tsx           # Report detail with status timeline

components/
  CategoryIcon.tsx     # Category icon with background
  CategoryPicker.tsx   # Grid of category options
  LeaderboardItem.tsx  # Ranked user entry
  ReportCard.tsx       # Report card for feeds
  StatusBadge.tsx      # Color-coded status pill
  StatusTimeline.tsx   # Vertical timeline of status updates

lib/
  auth-context.tsx     # Auth provider + useAuth hook
  data-store.ts        # AsyncStorage CRUD operations + sample data
  types.ts             # TypeScript interfaces
  query-client.ts      # React Query config

constants/
  colors.ts            # Theme colors (primary navy, accent emerald)
  categories.ts        # Issue categories + status labels
```

## Key Features
- **Onboarding**: Name + phone entry, redirects to tabs
- **Home Dashboard**: Gradient header, stats cards, reports feed, FAB for new report
- **Report Submission**: Category picker, title/description with validation, camera/gallery, GPS location (defaults to Bengaluru on web)
- **My Reports**: Filtered by status (pending/verified/in_progress/resolved/rejected)
- **Report Detail**: Full info, image gallery, location, status timeline
- **Leaderboard**: Top 3 podium with medals, full ranking list, points explanation
- **Profile**: Edit name/phone, stats display, settings
- **Impact Points**: +5 reporting, +10 verified, +25 resolved, -5 rejected

## Design
- Colors: Primary navy (#1e3a5f), Accent emerald (#10b981)
- Liquid glass tab bar on iOS 26+, blur tab bar on older iOS, solid on Android/Web
- Custom Inter font family throughout
- Status-colored badges, category-colored icons
