-- ProxiCore POINT — Supabase schema
-- Run this in Supabase Dashboard → SQL Editor → New query → Paste → Run.
-- Creates 3 tables + permissive policies for the prototype.
-- Tighten RLS later with Supabase Auth if you need per-user privacy.

-- 1) Operators (mirrors the app's local login accounts)
create table if not exists public.point_operators (
  id text primary key,
  username text unique not null,
  display_name text not null,
  role text not null default 'analyst' check (role in ('admin','analyst')),
  last_active timestamptz not null default now(),
  created_at timestamptz not null default now()
);

-- 2) Scan sessions (one row per dataset / live scan / import)
create table if not exists public.point_sessions (
  id text primary key,
  user_id text not null references public.point_operators(id) on delete cascade,
  name text not null,
  source text not null default 'scan' check (source in ('scan','upload','paste')),
  imported_at timestamptz not null default now(),
  warnings jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists point_sessions_user_idx on public.point_sessions (user_id);
create index if not exists point_sessions_imported_idx on public.point_sessions (imported_at desc);

-- 3) Observations (one row per BLE sighting)
create table if not exists public.point_observations (
  id text not null,
  session_id text not null references public.point_sessions(id) on delete cascade,
  user_id text not null references public.point_operators(id) on delete cascade,
  name text not null,
  distance double precision,
  rssi double precision,
  bearing double precision,
  timestamp timestamptz,
  lat double precision,
  lon double precision,
  -- Native (APK / EXE) enrichments — kept as columns so cross-device sync keeps full fidelity
  mac_address text,
  platform text,
  scanner_accuracy double precision,
  scanner_altitude double precision,
  scanner_speed double precision,
  compass_heading double precision,
  beacon jsonb,
  created_at timestamptz not null default now(),
  primary key (session_id, id)
);
create index if not exists point_obs_user_idx on public.point_observations (user_id);
create index if not exists point_obs_session_idx on public.point_observations (session_id);
create index if not exists point_obs_time_idx on public.point_observations (timestamp desc);
create index if not exists point_obs_name_idx on public.point_observations (name);
create index if not exists point_obs_mac_idx on public.point_observations (mac_address) where mac_address is not null;

-- Enable RLS + open prototype policies (anon key can read/write).
-- Replace with auth.uid() checks when you adopt Supabase Auth.
alter table public.point_operators enable row level security;
alter table public.point_sessions enable row level security;
alter table public.point_observations enable row level security;

drop policy if exists "open operators" on public.point_operators;
create policy "open operators" on public.point_operators for all using (true) with check (true);

drop policy if exists "open sessions" on public.point_sessions;
create policy "open sessions" on public.point_sessions for all using (true) with check (true);

drop policy if exists "open observations" on public.point_observations;
create policy "open observations" on public.point_observations for all using (true) with check (true);

-- ------------------------------------------------------------------
-- UPGRADE for existing projects: add the native columns if missing.
-- Safe to re-run.
-- ------------------------------------------------------------------
alter table public.point_observations add column if not exists mac_address text;
alter table public.point_observations add column if not exists platform text;
alter table public.point_observations add column if not exists scanner_accuracy double precision;
alter table public.point_observations add column if not exists scanner_altitude double precision;
alter table public.point_observations add column if not exists scanner_speed double precision;
alter table public.point_observations add column if not exists compass_heading double precision;
