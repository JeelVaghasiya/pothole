# RoadKavachIndia

Road safety web app for pothole detection, speed warnings, citizen road complaints, and accident SOS dispatch.

## Portals

- `/` opens the homepage with role sign-up for **Drivers**, **Government Admins**, and **Emergency Services**.
- `/admin` opens the direct Government Admin console.

## Local Setup

```powershell
npm install
npm run dev
```

Create `.env` from `.env.example`:

```env
VITE_SUPABASE_URL=https://your-project-id.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
VITE_ADMIN_ACCESS_KEY=roadpulse-admin-2026
```

## Database & Tests

- Push migrations in `supabase/migrations/` with `npx supabase db push --remote`.
- Run unit tests with `npx vitest run`.
- Run Chrome end-to-end tests against a running dev server with `node tests/e2e.mjs`.
- Build for Vercel with `npm run build` (`vercel.json` handles SPA routing).
