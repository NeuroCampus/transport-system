-- ============================================================
-- GPS Bus Tracker – Custom Schema (`transport`)
-- Run this in the Supabase SQL Editor (Project → SQL Editor)
-- After running, expose `transport` in:
--   Project Settings → Data API → Exposed schemas
-- ============================================================

create schema if not exists transport;

-- ── Custom Types ────────────────────────────────────────────
do $$ begin
  create type transport.user_role as enum ('student', 'driver', 'admin', 'transport_head', 'parent');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type transport.alert_type as enum ('sos_driver', 'sos_student', 'device_failure', 'low_battery', 'delay', 'geofence', 'info');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type transport.alert_severity as enum ('info', 'warning', 'critical');
exception when duplicate_object then null;
end $$;

-- ── profiles (extends auth.users) ───────────────────────────
create table if not exists transport.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  name       text not null,
  role       transport.user_role not null default 'student',
  route_id   bigint,
  phone        text,
  parent_email text,
  avatar_url   text default null,
  created_at timestamptz default now()
);

-- ── routes ──────────────────────────────────────────────────
create table if not exists transport.routes (
  id          bigserial primary key,
  name        text not null,
  description text,
  color       text default '#f59e0b',
  created_at  timestamptz default now()
);

-- Add FK from profiles to routes (after routes table exists)
do $$ begin
  alter table transport.profiles
    add constraint profiles_route_id_fkey
    foreign key (route_id) references transport.routes (id) on delete set null;
exception when duplicate_object then null;
end $$;

-- ── stops ───────────────────────────────────────────────────
create table if not exists transport.stops (
  id         bigserial primary key,
  route_id   bigint references transport.routes (id) on delete cascade,
  name       text not null,
  lat        real not null,
  lng        real not null,
  radius     integer default 100,
  stop_order integer default 0
);

-- ── buses ───────────────────────────────────────────────────
create table if not exists transport.buses (
  id        bigserial primary key,
  number    text unique not null,
  driver_id uuid references transport.profiles (id) on delete set null,
  route_id  bigint references transport.routes (id) on delete set null,
  capacity  integer default 50,
  model     text default 'Standard Bus',
  status    text default 'active' check (status in ('active', 'inactive', 'maintenance'))
);

-- ── trips ───────────────────────────────────────────────────
create table if not exists transport.trips (
  id              bigserial primary key,
  bus_id          bigint references transport.buses (id) on delete cascade,
  driver_id       uuid references transport.profiles (id) on delete set null,
  route_id        bigint references transport.routes (id) on delete set null,
  start_time      timestamptz default now(),
  end_time        timestamptz,
  status          text default 'active' check (status in ('active', 'completed', 'disconnected')),
  tracking_status text default 'connected' check (tracking_status in ('connected', 'disconnected')),
  last_seen       timestamptz default now(),
  current_lat     real,
  current_lng     real,
  current_speed   real default 0,
  battery_level   integer default 100
);

-- ── locations ───────────────────────────────────────────────
create table if not exists transport.locations (
  id            bigserial primary key,
  trip_id       bigint references transport.trips (id) on delete cascade,
  lat           real not null,
  lng           real not null,
  speed         real default 0,
  battery_level integer default 100,
  timestamp     timestamptz default now()
);

-- ── attendance ──────────────────────────────────────────────
create table if not exists transport.attendance (
  id            bigserial primary key,
  student_id    uuid references transport.profiles (id) on delete cascade,
  trip_id       bigint references transport.trips (id) on delete cascade,
  stop_id       bigint references transport.stops (id) on delete set null,
  boarding_time timestamptz default now()
);

-- ── alerts ──────────────────────────────────────────────────
create table if not exists transport.alerts (
  id           bigserial primary key,
  type         transport.alert_type not null,
  title        text not null,
  message      text not null,
  bus_id       bigint references transport.buses (id) on delete set null,
  trip_id      bigint references transport.trips (id) on delete set null,
  triggered_by uuid references transport.profiles (id) on delete set null,
  severity     transport.alert_severity default 'info',
  is_read      boolean default false,
  created_at   timestamptz default now()
);

-- ── parent_students ─────────────────────────────────────────
create table if not exists transport.parent_students (
  id         bigserial primary key,
  parent_id  uuid not null references transport.profiles (id) on delete cascade,
  student_id uuid not null references transport.profiles (id) on delete cascade,
  unique (parent_id, student_id)
);

-- ── API Permissions for `transport` schema ──────────────────
grant usage on schema transport to anon, authenticated, service_role;
grant all on all tables in schema transport to anon, authenticated, service_role;
grant all on all sequences in schema transport to anon, authenticated, service_role;
grant all on all routines in schema transport to anon, authenticated, service_role;

alter default privileges in schema transport
  grant all on tables to anon, authenticated, service_role;
alter default privileges in schema transport
  grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema transport
  grant all on routines to anon, authenticated, service_role;

-- ── Realtime Publication ────────────────────────────────────
do $$ begin
  alter publication supabase_realtime add table transport.trips;
exception when duplicate_object then null;
end $$;
do $$ begin
  alter publication supabase_realtime add table transport.locations;
exception when duplicate_object then null;
end $$;
do $$ begin
  alter publication supabase_realtime add table transport.alerts;
exception when duplicate_object then null;
end $$;
do $$ begin
  alter publication supabase_realtime add table transport.attendance;
exception when duplicate_object then null;
end $$;

-- ── Storage Bucket for Avatars ──────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'avatars',
  'avatars',
  true,
  2097152,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do nothing;

drop policy if exists "avatars_public_read" on storage.objects;
create policy "avatars_public_read"
  on storage.objects for select
  using (bucket_id = 'avatars');
