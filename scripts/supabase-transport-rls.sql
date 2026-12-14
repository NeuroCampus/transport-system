-- ============================================================
-- RLS Policies & RPCs for `transport` schema (Vite SPA)
-- Run this in Supabase SQL Editor AFTER scripts/supabase-transport-schema.sql
-- ============================================================

-- Helper: current user's role in transport.profiles
create or replace function transport.current_role()
returns transport.user_role
language sql
stable
security definer
set search_path = transport
as $$
  select role from transport.profiles where id = auth.uid();
$$;

-- RPC: allow a student to link a parent account by email
create or replace function transport.link_parent_by_email(parent_email text)
returns void
language plpgsql
security definer
set search_path = transport, auth
as $$
declare
  v_parent_id uuid;
begin
  if transport.current_role() <> 'student' then
    raise exception 'Only students can link parent accounts';
  end if;

  select u.id into v_parent_id
  from auth.users u
  join transport.profiles p on p.id = u.id
  where lower(u.email) = lower(trim(parent_email))
    and p.role = 'parent'
  limit 1;

  if v_parent_id is null then
    raise exception 'No parent account found with that email';
  end if;

  insert into transport.parent_students (parent_id, student_id)
  values (v_parent_id, auth.uid())
  on conflict (parent_id, student_id) do nothing;
end;
$$;

grant execute on function transport.current_role() to authenticated;
grant execute on function transport.link_parent_by_email(text) to authenticated;

-- Enable RLS on all transport tables
alter table transport.profiles enable row level security;
alter table transport.routes enable row level security;
alter table transport.stops enable row level security;
alter table transport.buses enable row level security;
alter table transport.trips enable row level security;
alter table transport.locations enable row level security;
alter table transport.attendance enable row level security;
alter table transport.alerts enable row level security;
alter table transport.parent_students enable row level security;

-- profiles
drop policy if exists "profiles_select_auth" on transport.profiles;
create policy "profiles_select_auth" on transport.profiles
  for select to authenticated using (true);

drop policy if exists "profiles_update_own" on transport.profiles;
create policy "profiles_update_own" on transport.profiles
  for update to authenticated using (auth.uid() = id or transport.current_role() in ('admin', 'transport_head'));

-- routes & stops (readable by all authenticated users, writable by admin/transport_head)
drop policy if exists "routes_select_auth" on transport.routes;
create policy "routes_select_auth" on transport.routes
  for select to authenticated using (true);

drop policy if exists "routes_admin_write" on transport.routes;
create policy "routes_admin_write" on transport.routes
  for all to authenticated using (transport.current_role() in ('admin', 'transport_head'));

drop policy if exists "stops_select_auth" on transport.stops;
create policy "stops_select_auth" on transport.stops
  for select to authenticated using (true);

drop policy if exists "stops_admin_write" on transport.stops;
create policy "stops_admin_write" on transport.stops
  for all to authenticated using (transport.current_role() in ('admin', 'transport_head'));

-- buses
drop policy if exists "buses_select_auth" on transport.buses;
create policy "buses_select_auth" on transport.buses
  for select to authenticated using (true);

drop policy if exists "buses_admin_write" on transport.buses;
create policy "buses_admin_write" on transport.buses
  for all to authenticated using (transport.current_role() in ('admin', 'transport_head'));

-- trips
drop policy if exists "trips_select_auth" on transport.trips;
create policy "trips_select_auth" on transport.trips
  for select to authenticated using (true);

drop policy if exists "trips_driver_insert" on transport.trips;
create policy "trips_driver_insert" on transport.trips
  for insert to authenticated with check (driver_id = auth.uid());

drop policy if exists "trips_driver_update" on transport.trips;
create policy "trips_driver_update" on transport.trips
  for update to authenticated using (driver_id = auth.uid() or transport.current_role() in ('admin', 'transport_head'));

-- locations
drop policy if exists "locations_select_auth" on transport.locations;
create policy "locations_select_auth" on transport.locations
  for select to authenticated using (true);

drop policy if exists "locations_driver_insert" on transport.locations;
create policy "locations_driver_insert" on transport.locations
  for insert to authenticated with check (
    exists (select 1 from transport.trips t where t.id = trip_id and t.driver_id = auth.uid())
  );

-- attendance
drop policy if exists "attendance_select_auth" on transport.attendance;
create policy "attendance_select_auth" on transport.attendance
  for select to authenticated using (
    student_id = auth.uid()
    or transport.current_role() in ('admin', 'transport_head', 'driver')
    or exists (select 1 from transport.parent_students ps where ps.parent_id = auth.uid() and ps.student_id = attendance.student_id)
    or exists (
      select 1 from transport.profiles me
      join transport.profiles sibling on lower(sibling.parent_email) = lower(me.parent_email)
      where me.id = auth.uid() and me.parent_email is not null and sibling.id = attendance.student_id
    )
  );

drop policy if exists "attendance_student_insert" on transport.attendance;
create policy "attendance_student_insert" on transport.attendance
  for insert to authenticated with check (student_id = auth.uid());

drop policy if exists "attendance_student_update" on transport.attendance;
create policy "attendance_student_update" on transport.attendance
  for update to authenticated using (student_id = auth.uid());

-- alerts
drop policy if exists "alerts_select_auth" on transport.alerts;
create policy "alerts_select_auth" on transport.alerts
  for select to authenticated using (true);

drop policy if exists "alerts_insert_auth" on transport.alerts;
create policy "alerts_insert_auth" on transport.alerts
  for insert to authenticated with check (true);

drop policy if exists "alerts_admin_update" on transport.alerts;
create policy "alerts_admin_update" on transport.alerts
  for update to authenticated using (transport.current_role() in ('admin', 'transport_head'));

-- parent_students
drop policy if exists "parent_students_select" on transport.parent_students;
create policy "parent_students_select" on transport.parent_students
  for select to authenticated using (parent_id = auth.uid() or student_id = auth.uid() or transport.current_role() = 'admin');

drop policy if exists "parent_students_student_delete" on transport.parent_students;
create policy "parent_students_student_delete" on transport.parent_students
  for delete to authenticated using (student_id = auth.uid());

drop policy if exists "parent_students_admin_all" on transport.parent_students;
create policy "parent_students_admin_all" on transport.parent_students
  for all to authenticated
  using (transport.current_role() in ('admin', 'transport_head'))
  with check (transport.current_role() in ('admin', 'transport_head'));

-- Storage: allow authenticated users to upload/update their own avatar folder
drop policy if exists "avatars_auth_upload" on storage.objects;
create policy "avatars_auth_upload" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "avatars_auth_update" on storage.objects;
create policy "avatars_auth_update" on storage.objects
  for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
