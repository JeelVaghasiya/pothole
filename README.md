# RoadKavachIndia — Road Hazard Radar, Navigation & Automated SOS Rescue System

> **“Detects the Danger. Connects the Help.”**  
> A real-time geospatial road safety platform built with **React 18**, **Vite 6**, **Tailwind CSS v4**, **Leaflet + OpenStreetMap / OSRM / Nominatim**, and **Supabase (PostgreSQL + WebSockets Realtime)**.

---

## 1. System Design & High-Level Architecture

RoadKavachIndia unifies four operational workflows behind a single authentication gateway while maintaining live synchronization across commuters, emergency contacts (family circle), emergency service vehicles (ESVs), and municipal road authorities.

```mermaid
flowchart TD
  subgraph Client["Browser / Mobile PWA Client (React 18 + Vite 6)"]
    Auth["Unified Portal & Admin Console (/ , /admin)"]
    Sensors["useDriverTelemetry Hook (GPS Watch + DeviceMotion Shake/Impact)"]
    Geo["Geospatial Engine (src/lib/geo.js + routing.js + sosMatching.js)"]
    Audio["Web Audio API + Web Speech Synthesis (audioAlerts.js)"]
    UI["Dashboards: Driver Radar / Family Live Tracking / ESV / Gov Admin"]
  end

  subgraph MapRouting["Open Mapping & Street Routing APIs"]
    OSM["OpenStreetMap Tile Server"]
    Nom["OSM Nominatim Geocoder (Search & Reverse Geocode)"]
    OSRM["OSRM Public Router (Street Polylines & Turn Steps)"]
  end

  subgraph Backend["Supabase Cloud Backend"]
    PG[("PostgreSQL (6 Core Tables + RLS)")]
    RT["Supabase Realtime Publications (potholes, accident_events, shield_links, user_profiles)"]
  end

  Sensors --> UI
  Geo --> UI
  UI --> Audio
  Auth -->|"SHA-256 Auth / Role Lookup"| PG
  UI <-->|"CRUD & Live Sync"| PG
  RT -->|"Push Events (<1s latency)"| UI
  UI --> OSM
  Geo --> Nom
  Geo --> OSRM
```

### Role & Access Model

| Role Key | User Persona | Entry / Creation | Primary Capabilities |
| :--- | :--- | :--- | :--- |
| `driver` | Commuter & Emergency Contact | Public `Create Account -> Driver` | Live road radar, street navigation, spoken speed advisories, crash/shake SOS, citizen pothole reporting, and automatic live tracking popups for linked family SOS alerts |
| `emergency_services` | Ambulance / Patrol / Rescue (`ESV`) | Public `Create Account -> ESV` or Admin role promotion | Instant receipt of auto-notified SOS events (`AUTO-RECEIVED BY ESV`), distance-sorted case queue, 1-click unit dispatch, and live incident map |
| `gov_admin` | Municipal Road Authority & Super Admin | Unified login (`admin@roadkavach.in`) or Admin promotion | Citizen complaint analytics, interactive pin-drop pothole studio, resolution workflow, CSV/JSON export, global warning radius settings, and dynamic role management |

---

## 2. Core Methodology & Algorithms

### 2.1 Geospatial Proximity & Forward-Cone Hazard Warning (`src/lib/geo.js`)

To eliminate false alerts for potholes behind the driver or on parallel streets while warning reliably inside dense urban intersections, active hazard evaluation runs continuously on GPS updates:

1. **Great-Circle Distance (`haversineDistanceMeters`)**:
   Computes spherical distance $d$ on Earth ($R = 6{,}371{,}000\text{ m}$):
   $$d = 2R \cdot \arcsin\!\left(\sqrt{\sin^2\left(\frac{\Delta\phi}{2}\right) + \cos(\phi_1)\cos(\phi_2)\sin^2\left(\frac{\Delta\lambda}{2}\right)}\right)$$

2. **Initial Compass Bearing & Heading Cone (`calculateBearing`, `angularDifference`)**:
   - When vehicle speed $\le 3\text{ km/h}$ (stationary / low-speed approach), hazards in a $360^\circ$ radius are evaluated.
   - When speed $> 3\text{ km/h}$, `angularDifference` computes the shortest acute bearing delta $\Delta\theta \in [0^\circ, 180^\circ]$. Hazards inside the $100\text{ m}$ close ring OR within the forward drive cone ($\Delta\theta \le 75^\circ$) within the pothole's configured `warning_radius_m` (default `280 m`) trigger warnings.

3. **Severity-Based Speed Advisory (`SEVERITY_META`)**:
   - **Critical**: max recommended speed `15 km/h`
   - **Severe**: max recommended speed `20 km/h`
   - **Moderate**: max recommended speed `30 km/h`
   - **Low**: max recommended speed `40 km/h`
   If vehicle speed $\ge 5\text{ km/h}$ and exceeds the safe speed limit (or is inside `criticalAlertRadiusM = 100 m` / `critical` severity), visual warnings escalate to urgent status and trigger `playWarningChime` + `speakHazardAlert` with a **12-second per-hazard debounce** (`lastSpokenRef`).

---

### 2.2 Street-Level Routing & Route Corridor Hazard Scanning (`src/lib/routing.js`)

1. **Destination Geocoding (`searchPlaces`)**:
   Queries `nominatim.openstreetmap.org/search` (India-prioritized with `viewbox` bias around current GPS coordinates, falling back globally if needed) merged with local road/hazard title matches for offline resilience.
2. **Street Geometry Routing (`fetchDrivingRoute`)**:
   Fetches full road geometry (`overview=full&geometries=geojson&steps=true`) from `router.project-osrm.org/route/v1/driving/...` and transforms GeoJSON `[lng, lat]` coordinates and OSRM maneuver types (`depart`, `turn`, `roundabout`, `merge`, `fork`, `arrive`) into human turn instructions (`formatManeuverInstruction`). Falls back gracefully to interpolated great-circle steps if offline.
3. **Corridor Hazard Scanning (`findHazardsAlongRoute`)**:
   Downsamples route polylines cleanly to at most `180` vertices and flags every unresolved pothole lying within a perpendicular buffer of `65 m` along the planned route, alerting drivers to route hazards before departing.

---

### 2.3 Multi-Signal Crash & Basic Phone Shake Detection (`src/hooks/useDriverTelemetry.js`)

Automatic safety monitoring combines three complementary signal sources silently in the background with zero technical UI overload:

1. **Accelerometer Impact Detection**:
   Computes total acceleration magnitude normalized against standard gravity ($g = 9.80665\text{ m/s}^2$):
   $$G = \frac{\sqrt{a_x^2 + a_y^2 + a_z^2}}{9.80665}$$
   If $G \ge \text{impactThresholdG}$ (default `3.2G`), triggers `'accelerometer'` countdown (`12 s` debounce).

2. **Sudden GPS Deceleration Heuristic**:
   Tracks consecutive GPS samples; if vehicle speed drops from $> 42\text{ km/h}$ to $< 6\text{ km/h}$ within $\Delta t \le 3.0\text{ s}$, triggers `'speed_drop'` SOS detection.

3. **Brisk Hand-Shake SOS Detector (`shake_sos`)**:
   Detects emergency phone shaking even while stationary using browser `DeviceMotionEvent` listeners (attached immediately on load for Android/Chrome compatibility, with first-interaction fallback for iOS `DeviceMotionEvent.requestPermission`):
   - Measures pure linear acceleration (`pureMag >= 6.5`), frame-to-frame jerk (`jerkMag >= 8.5`), and dynamic gravity deviation (`|rawMag - 9.80665| >= 6.8` or `gForce >= 1.72`).
   - Records distinct shake peaks spaced at least `140 ms` apart; **`>= 2` peaks within `1500 ms`** opens the SOS confirmation countdown (`15 s`, cancellable via **"I'm OK, Cancel SOS"**).

---

### 2.4 Automated End-to-End SOS Dispatch & Family Live Tracking Flow

```mermaid
sequenceDiagram
  participant Driver as Driver Device
  participant DB as Supabase (accident_events)
  participant ESV as ESV Dispatch Center
  participant Family as Emergency Contact Account

  Driver->>Driver: Click "Send Emergency Alert Now" (or 15s countdown ends / Manual SOS)
  Driver->>DB: Insert accident_events (status='active_sos', lat, lng, phone, email, driver_name)
  Driver->>Driver: Modal closes automatically back to Radar map + shows active toast
  DB-->>ESV: Realtime Push -> Appears automatically as "AUTO-RECEIVED BY ESV"
  ESV->>DB: 1-Click "Accept & Dispatch Unit" -> status='dispatched'
  DB-->>Family: Realtime Push (or immediate check on login) via phone/email/Shield match
  Family->>Family: FamilySosTrackingDialog pops up automatically with live accident map
  Family->>Family: Click "Track & Navigate to Location" -> OSRM route straight to crash site
```

- **Zero Redundant Code Entry**: When the driver sends an emergency alert, coordinates and status are broadcast immediately to **Emergency Services (`emergency_services`)** automatically—neither nearby contacts nor paramedics need to manually enter a code to unlock coordinates.
- **Contact Matching Engine (`src/lib/sosMatching.js`)**:
  - `normalizePhoneDigits` standardizes international/local mobile formats (`+91 98250-99887`, `09825099887`, `9825099887` -> trailing 10 digits `'9825099887'`).
  - `findFamilySosAlertsForUser` evaluates active incidents (`active_sos`, `acknowledged`, `dispatched`, `on_scene`) matching the logged-in user's normalized phone (`emergency_contact_phone`), email (`emergency_contact_email`), or trusted circle (`shield_links` via `fetchIncomingShieldLinks`), while excluding the sender's own triggered alerts.

---

## 3. Database Schema & Migrations (`supabase/migrations/`)

Managed sequentially via Supabase CLI migrations:
1. `20261202000000_init_roadpulse.sql` — Core tables (`potholes`, `accident_events`, `emergency_contacts`, `system_settings`), spatial indexes (`idx_potholes_status`, `idx_potholes_coords`, `idx_accident_events_status`), `handle_updated_at` triggers, RLS, and `supabase_realtime` publication.
2. `20261203000000_roadkavach_v2.sql` — Complaint provenance columns on `potholes` (`source_type`, `reporter_name`, `reporter_phone`), verification & dispatch fields on `accident_events`, plus `user_profiles` and `shield_links` tables and RLS policies.
3. `20261203010000_single_login_roles.sql` — Adds `password_hash` to `user_profiles` and enables `user_profiles` on `supabase_realtime` for live role conversion propagation.
4. `20261203020000_esv_and_shake.sql` — Adds `service_type` to `user_profiles` and adds `'shake_sos'` to `accident_events_detection_source_check`.

### Key Tables Summary
- **`potholes`**: Coordinates (`latitude`, `longitude`), `severity` (`low` | `moderate` | `severe` | `critical`), `status` (`active` | `verified` | `repair_scheduled` | `resolved`), `recommended_speed_kmh`, `warning_radius_m`, `source_type` (`admin_entry` | `driver_complaint`).
- **`accident_events`**: Live crash/shake coordinates, `speed_before_kmh`, `detection_source` (`accelerometer` | `speed_drop` | `manual_sos` | `simulation` | `shake_sos`), `status` (`active_sos` | `acknowledged` | `dispatched` | `on_scene` | `resolved` | `false_alarm`), `driver_name`, `emergency_contact_name`, `emergency_contact_phone`, `emergency_contact_email`, `assigned_unit`, `verification_code`.
- **`emergency_contacts`**: Scoped per user (`device_id = 'user:<email>'`), primary & secondary contacts, auto-SOS countdown settings.
- **`shield_links`**: Trusted family circle connections linking `owner_device_id`/`owner_phone` to `contact_phone`.
- **`user_profiles`**: Unified accounts with `account_key`, `role`, `password_hash` (`SHA-256` via Web Crypto `crypto.subtle.digest` with local fallback), vehicle details, ESV unit fields (`service_type`, `station_name`), and permissions.
- **`system_settings`**: Singleton configuration (`id = 1`) for default warning/critical radii, default safe speed advisory, crash threshold, and default voice alert flag.

---

## 4. Tech Stack & Project Structure

### Tech Stack (from `package.json`)
- **UI Framework**: `react` (`^18.3.1`), `react-dom` (`^18.3.1`), `react-router-dom` (`^7.2.0`)
- **Build Tool & Styling**: `vite` (`^6.2.0`), `tailwindcss` (`^4.0.9`), `@tailwindcss/vite` (`^4.0.9`), `lucide-react` (`^0.475.0`), `gsap` (`^3.12.7`)
- **Maps & Routing**: `leaflet` (`^1.9.4`), OpenStreetMap tiles, Nominatim Geocoder, OSRM Driving Router
- **Backend & Realtime**: `@supabase/supabase-js` (`^2.49.1`)
- **Testing**: `vitest` (`^5.1.2`), `playwright-core` (`^1.65.2`)

### Directory Map
```text
├── src/
│   ├── components/
│   │   ├── AccidentSosDialog.jsx         # Countdown & auto-closing SOS sender modal
│   │   ├── FamilySosTrackingDialog.jsx   # Auto-popup live location map modal for contacts
│   │   ├── DriverDashboard.jsx           # Google Maps nav radar, Profile, Report, Shield circle
│   │   ├── EmergencyDashboard.jsx        # ESV unit dispatch & auto-received live alert queue
│   │   ├── GovAdminDashboard.jsx         # Municipal analytics, pothole map, settings, role admin
│   │   ├── UserRolesPanel.jsx            # Convert regular users between Driver / ESV / Admin
│   │   ├── HamburgerNav.jsx              # Floating drawer menu + Night/Light theme + Sign out
│   │   ├── LeafletMap.jsx                # OpenStreetMap canvas, route polylines & escaped popups
│   │   ├── PlaceSearchBox.jsx            # Nominatim India-first place autocomplete input
│   │   ├── AdminDeleteDialog.jsx         # Confirmation modal for hazard deletion
│   │   ├── BrandEmblem.jsx               # SVG shield mark & wordmark
│   │   ├── TiltCard.jsx                  # Hardware-accelerated 3D spatial tilt card
│   │   └── ToastRegion.jsx               # Non-blocking accessible ARIA notification stack
│   ├── hooks/
│   │   └── useDriverTelemetry.js         # Live GPS watcher + accelerometer/shake SOS detection
│   ├── lib/
│   │   ├── geo.js                        # Haversine distance, bearings & hazard cone evaluation
│   │   ├── routing.js                    # Nominatim geocoding, OSRM routes & 65m hazard scan
│   │   ├── sosMatching.js                # Normalized phone/email/Shield family SOS matcher
│   │   ├── gps.js                        # On-demand GPS permission & coordinate resolver
│   │   ├── audioAlerts.js                # Web Audio warning tones + SpeechSynthesis advisories
│   │   └── supabase.js                   # Supabase client initialization & device key helpers
│   ├── services/
│   │   └── dataService.js                # Auth, CRUD, emergency contacts, realtime & offline store
│   ├── pages/
│   │   ├── HomePage.jsx                  # Landing showcase, unified login & role router shell
│   │   └── AdminPage.jsx                 # Direct /admin government command center route
│   └── index.css                         # Two-tier semantic @theme tokens + dark tile filter
├── supabase/migrations/                  # SQL schema & Realtime migrations
└── tests/                                # Vitest unit tests + Playwright E2E suite
```

### UI Engineering & Security Highlights
- **Semantic Two-Tier Color Tokens (`src/index.css`)**: Zero raw Tailwind palette color classes across JSX; light (`#f5f7fa` canvas / `#0b3c5d` River Blue / `#328cc1` Aqua) and dark mode tokens stay WCAG AA compliant, with automatic `.dark .leaflet-tile-pane` CSS filtering.
- **XSS Protection & Accessibility**: Dynamic strings inside Leaflet HTML markers/popups pass through `escapeHtml()`. Native `<dialog>` modals support focus management and `Esc` handling, while `prefers-reduced-motion` disables GSAP/CSS motion automatically.

---

## 5. Setup, Environment & Verification

### Installation & Dev Server
```powershell
npm install
npm run dev
```

Create `.env` from `.env.example`:
```env
VITE_SUPABASE_URL=https://your-project-id.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
VITE_ADMIN_EMAIL=admin@roadkavach.in
VITE_ADMIN_PASSWORD=your-admin-password
VITE_ADMIN_ACCESS_KEY=your-fallback-admin-passcode
```

### Database, Tests & Production Build
```powershell
# Push Supabase SQL migrations
npx supabase db push --remote

# Run geospatial, routing & SOS matching unit tests
npm test

# Run full browser E2E suite against dev server (http://localhost:5190)
npm run test:e2e

# Production build (Vercel SPA rewrites configured via vercel.json)
npm run build
```
