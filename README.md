# RoadPulse — Pothole Detection & Accident SOS Web App

A Vercel-ready React + Vite application featuring live driver GPS tracking, directional pothole proximity warnings with speed reduction advisories, automated accelerometer/speed-drop accident detection with emergency contact SOS, and a link-only Admin Command Center backed by Supabase.

## Routes
- `/` — **Driver Radar Map** (live GPS tracking, pothole alerts, speed advisory, crash detection & SOS)
- `/admin` — **Link-Only Admin Command Center** (no buttons or links to `/admin` exist on the main site)

## Local Development
```bash
npm install
npm run dev
```

When `.env` is not configured yet, RoadPulse runs in **Local Sandbox Mode** using `localStorage` so you can test:
- **Simulate Drive** on `/` to drive toward nearby potholes and trigger speed-reduction alerts
- **Test Crash / SOS** on `/` to verify the countdown & emergency contact workflow
- **Admin Portal** at `/admin` (default sandbox passcode: `roadpulse-admin-2026`)

## Connecting Supabase
1. Create a Supabase project and run [`supabase/schema.sql`](./supabase/schema.sql) in the **SQL Editor**.
2. Copy `.env.example` to `.env` and fill in:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   - `VITE_ADMIN_ACCESS_KEY` (optional fallback passcode)
   - `VITE_SOS_WEBHOOK_URL` (optional webhook for automated SMS/email dispatch)
3. (Recommended) Create an admin user in Supabase **Authentication -> Users** to log in at `/admin`.

## Deploying to Vercel
- `vercel.json` is preconfigured with SPA rewrites (`/(.*) -> /index.html`) so direct navigation to `/admin` works in production.
- Add `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and `VITE_ADMIN_ACCESS_KEY` in Vercel Project Environment Variables.
