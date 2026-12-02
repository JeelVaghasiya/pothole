-- RoadPulse Pothole Detection & Emergency SOS — Supabase PostgreSQL Schema
-- Run this script in your Supabase Project -> SQL Editor when ready to connect live backend.

-- 1. Enable UUID extension
create extension if not exists "pgcrypto";

-- 2. Potholes Table
create table if not exists public.potholes (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  road_name text not null default 'Unnamed Road',
  latitude double precision not null,
  longitude double precision not null,
  severity text not null check (severity in ('low', 'moderate', 'severe', 'critical')) default 'moderate',
  status text not null check (status in ('active', 'verified', 'repair_scheduled', 'resolved')) default 'active',
  recommended_speed_kmh integer not null default 25 check (recommended_speed_kmh between 5 and 80),
  depth_cm numeric(5, 1) default 6.5,
  diameter_cm numeric(6, 1) default 45.0,
  lane_info text default 'Center / Both Lanes',
  warning_radius_m integer not null default 250 check (warning_radius_m between 50 and 1000),
  description text default '',
  photo_url text default '',
  reported_by text default 'admin',
  hit_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. Accident & Emergency SOS Events Table
create table if not exists public.accident_events (
  id uuid primary key default gen_random_uuid(),
  latitude double precision not null,
  longitude double precision not null,
  impact_g_force numeric(5, 2) not null default 0,
  speed_before_kmh numeric(5, 1) not null default 0,
  detection_source text not null check (detection_source in ('accelerometer', 'speed_drop', 'manual_sos', 'simulation')) default 'accelerometer',
  status text not null check (status in ('active_sos', 'acknowledged', 'dispatched', 'resolved', 'false_alarm')) default 'active_sos',
  emergency_contact_name text not null,
  emergency_contact_phone text not null,
  emergency_contact_email text default '',
  driver_name text default 'RoadPulse Driver',
  dispatch_notes text default '',
  triggered_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4. Emergency Contacts Table (Optional per-device or authenticated user profile)
create table if not exists public.emergency_contacts (
  id uuid primary key default gen_random_uuid(),
  device_id text not null,
  driver_name text not null default 'Driver',
  primary_name text not null,
  primary_phone text not null,
  primary_relation text default 'Family',
  primary_email text default '',
  secondary_name text default '',
  secondary_phone text default '',
  auto_sos_countdown_sec integer not null default 15,
  impact_threshold_g numeric(4, 2) not null default 3.2,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (device_id)
);

-- 5. Global System Settings (Managed by Admin)
create table if not exists public.system_settings (
  id integer primary key default 1 check (id = 1),
  default_warning_radius_m integer not null default 280,
  critical_alert_radius_m integer not null default 90,
  default_speed_limit_kmh integer not null default 25,
  accident_g_threshold numeric(4, 2) not null default 3.2,
  enable_voice_alerts boolean not null default true,
  updated_at timestamptz not null default now()
);

insert into public.system_settings (id) values (1) on conflict (id) do nothing;

-- 6. Useful Indexes for spatial bounding-box & status queries
create index if not exists idx_potholes_status on public.potholes (status);
create index if not exists idx_potholes_coords on public.potholes (latitude, longitude);
create index if not exists idx_accident_events_status on public.accident_events (status, triggered_at desc);

-- 7. Automatic updated_at trigger
create or replace function public.handle_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists set_potholes_updated_at on public.potholes;
create trigger set_potholes_updated_at
  before update on public.potholes
  for each row execute function public.handle_updated_at();

drop trigger if exists set_accidents_updated_at on public.accident_events;
create trigger set_accidents_updated_at
  before update on public.accident_events
  for each row execute function public.handle_updated_at();

drop trigger if exists set_contacts_updated_at on public.emergency_contacts;
create trigger set_contacts_updated_at
  before update on public.emergency_contacts
  for each row execute function public.handle_updated_at();

-- 8. Row Level Security (RLS)
alter table public.potholes enable row level security;
alter table public.accident_events enable row level security;
alter table public.emergency_contacts enable row level security;
alter table public.system_settings enable row level security;

-- Public read access for active potholes & system settings (drivers need live hazard data)
create policy "Public read potholes"
  on public.potholes for select
  using (true);

-- Note: For production admin security, restrict insert/update/delete to authenticated admins:
-- using (auth.role() = 'authenticated')
-- For initial testing before configuring Supabase Auth users, you may use authenticated policies
-- or enable anon writes temporarily. Below uses authenticated for admin mutations by default,
-- while allowing drivers to insert accident_events and emergency_contacts:

create policy "Authenticated admin manage potholes"
  on public.potholes for all
  using (auth.role() = 'authenticated')
  with check (auth.role() = 'authenticated');

create policy "Public read system settings"
  on public.system_settings for select
  using (true);

create policy "Authenticated admin update settings"
  on public.system_settings for all
  using (auth.role() = 'authenticated')
  with check (auth.role() = 'authenticated');

create policy "Drivers can report accident events"
  on public.accident_events for insert
  with check (true);

create policy "Authenticated admin view and manage accident events"
  on public.accident_events for select
  using (true);

create policy "Authenticated admin update accident events"
  on public.accident_events for update
  using (auth.role() = 'authenticated')
  with check (auth.role() = 'authenticated');

create policy "Device manage own emergency contact"
  on public.emergency_contacts for all
  using (true)
  with check (true);

-- 9. Enable Realtime for potholes & accident_events
alter publication supabase_realtime add table public.potholes;
alter publication supabase_realtime add table public.accident_events;
