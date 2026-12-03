-- RoadKavachIndia v2 Migration: Role Profiles, Driver Pothole Complaints, Shield Links, and Uber/Ola-style SOS Verification Codes

-- 1. Extend potholes with complaint provenance
alter table public.potholes
  add column if not exists source_type text not null default 'admin_entry' check (source_type in ('admin_entry', 'driver_complaint')),
  add column if not exists reporter_name text default '',
  add column if not exists reporter_phone text default '';

-- 2. Extend accident_events with unique verification code & Shield / Emergency Services workflow
alter table public.accident_events
  add column if not exists verification_code text not null default lpad((floor(random() * 9000) + 1000)::text, 4, '0'),
  add column if not exists shield_verified boolean not null default false,
  add column if not exists shield_verified_at timestamptz,
  add column if not exists assigned_unit text default '',
  add column if not exists emergency_requested boolean not null default true;

-- Update status check constraint on accident_events to allow on_scene
alter table public.accident_events drop constraint if exists accident_events_status_check;
alter table public.accident_events
  add constraint accident_events_status_check
  check (status in ('active_sos', 'acknowledged', 'dispatched', 'on_scene', 'resolved', 'false_alarm'));

-- 3. User Profiles (Driver, Government Admin, Emergency Services)
create table if not exists public.user_profiles (
  id uuid primary key default gen_random_uuid(),
  account_key text unique not null,
  role text not null check (role in ('driver', 'gov_admin', 'emergency_services')),
  full_name text not null,
  email text default '',
  phone text default '',
  vehicle_info text default '',
  blood_group text default '',
  station_name text default '',
  location_sharing_enabled boolean not null default true,
  sms_permission_enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4. Shield Mutual Emergency Links
create table if not exists public.shield_links (
  id uuid primary key default gen_random_uuid(),
  owner_device_id text not null,
  owner_name text not null,
  owner_phone text not null,
  contact_name text not null,
  contact_phone text not null,
  shared_lat double precision,
  shared_lng double precision,
  mutual_confirmed boolean not null default true,
  created_at timestamptz not null default now()
);

-- 5. Triggers for updated_at on user_profiles
drop trigger if exists set_profiles_updated_at on public.user_profiles;
create trigger set_profiles_updated_at
  before update on public.user_profiles
  for each row execute function public.handle_updated_at();

-- 6. RLS Policies for academic/demo multi-role workflows
alter table public.user_profiles enable row level security;
alter table public.shield_links enable row level security;

create policy "Public access user profiles"
  on public.user_profiles for all
  using (true)
  with check (true);

create policy "Public access shield links"
  on public.shield_links for all
  using (true)
  with check (true);

-- Allow drivers & demo admins/emergency responders to submit & manage complaints and SOS verification
drop policy if exists "Authenticated admin manage potholes" on public.potholes;
create policy "Manage potholes for academic demo and authenticated users"
  on public.potholes for all
  using (true)
  with check (true);

drop policy if exists "Authenticated admin update accident events" on public.accident_events;
create policy "Update accident events for Shield and Emergency Services"
  on public.accident_events for update
  using (true)
  with check (true);

drop policy if exists "Authenticated admin update settings" on public.system_settings;
create policy "Manage system settings"
  on public.system_settings for all
  using (true)
  with check (true);

-- 7. Realtime for shield_links & user_profiles
alter publication supabase_realtime add table public.shield_links;
