import { supabase } from '@/lib/supabase/client';

export interface LinkedStudentOption {
  id: string;
  name: string;
  route_id: number | null;
  phone: string | null;
  avatar_url?: string | null;
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: 'student' | 'driver' | 'admin' | 'transport_head' | 'parent';
  route_id: number | null;
  phone: string | null;
  avatar_url?: string | null;
  parent_email?: string | null;
  isParentReadOnly?: boolean;
  linkedParentEmail?: string | null;
  linkedStudents?: LinkedStudentOption[];
}

const PARENT_READONLY_KEY = 'parent_readonly_email';
export const PARENT_SELECTED_STUDENT_KEY = 'parent_selected_student_id';

export async function getCurrentUser(): Promise<UserProfile | null> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.user) return null;

  const { data: profile } = await supabase
    .from('profiles')
    .select('id, name, role, route_id, phone, avatar_url, parent_email')
    .eq('id', session.user.id)
    .maybeSingle();

  if (!profile) return null;

  const selectedStudentId =
    typeof window !== 'undefined' ? sessionStorage.getItem(PARENT_SELECTED_STUDENT_KEY) : null;

  // Legacy parent account fallback: resolve linked students in read-only mode
  if (profile.role === 'parent') {
    const { data: links } = await supabase
      .from('parent_students')
      .select('student:profiles!parent_students_student_id_fkey(id, name, role, route_id, phone, avatar_url, parent_email)')
      .eq('parent_id', profile.id);
    const students = (links ?? [])
      .map((l: any) => l.student)
      .filter(Boolean) as LinkedStudentOption[];
    const active = students.find(s => s.id === selectedStudentId) ?? students[0];
    if (active) {
      return {
        id: active.id,
        name: active.name,
        email: session.user.email ?? '',
        role: 'student',
        route_id: active.route_id ?? null,
        phone: active.phone ?? null,
        avatar_url: active.avatar_url ?? null,
        parent_email: session.user.email ?? null,
        isParentReadOnly: true,
        linkedParentEmail: session.user.email ?? null,
        linkedStudents: students,
      };
    }
  }

  const storedParentEmail =
    typeof window !== 'undefined' ? sessionStorage.getItem(PARENT_READONLY_KEY) : null;
  const isParentReadOnly = Boolean(
    storedParentEmail &&
      profile.role === 'student' &&
      profile.parent_email &&
      profile.parent_email.toLowerCase() === storedParentEmail.toLowerCase()
  );

  if (isParentReadOnly && storedParentEmail) {
    const { data: siblings } = await supabase
      .from('profiles')
      .select('id, name, route_id, phone, avatar_url')
      .eq('role', 'student')
      .ilike('parent_email', storedParentEmail)
      .order('name');
    const linkedStudents = (siblings ?? []) as LinkedStudentOption[];
    const active =
      linkedStudents.find(s => s.id === selectedStudentId) ??
      linkedStudents.find(s => s.id === profile.id) ??
      linkedStudents[0] ??
      profile;

    return {
      id: active.id,
      name: active.name,
      email: session.user.email ?? '',
      role: 'student',
      route_id: active.route_id ?? null,
      phone: active.phone ?? null,
      avatar_url: active.avatar_url ?? null,
      parent_email: profile.parent_email ?? null,
      isParentReadOnly: true,
      linkedParentEmail: storedParentEmail,
      linkedStudents,
    };
  }

  return {
    id: profile.id,
    name: profile.name,
    email: session.user.email ?? '',
    role: profile.role,
    route_id: profile.route_id ?? null,
    phone: profile.phone ?? null,
    avatar_url: profile.avatar_url ?? null,
    parent_email: profile.parent_email ?? null,
    isParentReadOnly: false,
    linkedParentEmail: null,
  };
}

export async function signInWithEmail(email: string, password: string) {
  if (typeof window !== 'undefined') {
    sessionStorage.removeItem(PARENT_READONLY_KEY);
    sessionStorage.removeItem(PARENT_SELECTED_STUDENT_KEY);
  }
  const normalizedEmail = email.trim();
  const { data, error } = await supabase.auth.signInWithPassword({ email: normalizedEmail, password });

  if (error || !data.user) {
    // Fallback: check if logging in with a student's linked parent_email
    const { data: parentRes, error: parentFnErr } = await supabase.functions.invoke('parent-login', {
      method: 'POST',
      body: { parent_email: normalizedEmail, password },
    });
    if (parentFnErr || !parentRes?.session) {
      throw new Error(error?.message || 'Invalid credentials');
    }
    if (typeof window !== 'undefined') {
      sessionStorage.setItem(PARENT_READONLY_KEY, normalizedEmail.toLowerCase());
      if (parentRes.profile?.id) {
        sessionStorage.setItem(PARENT_SELECTED_STUDENT_KEY, parentRes.profile.id);
      }
    }
    await supabase.auth.setSession(parentRes.session);
    const resolved = await getCurrentUser();
    if (!resolved) throw new Error('Linked student profile not found');
    return resolved;
  }

  const resolved = await getCurrentUser();
  if (!resolved) {
    throw new Error('User profile not found in transport schema');
  }
  return resolved;
}

export async function signOutUser() {
  if (typeof window !== 'undefined') {
    sessionStorage.removeItem(PARENT_READONLY_KEY);
    sessionStorage.removeItem(PARENT_SELECTED_STUDENT_KEY);
  }
  await supabase.auth.signOut();
}

export async function sendPasswordReset(email: string) {
  const redirectTo = `${window.location.origin}/reset-password`;
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
  if (error) throw new Error(error.message);
}

export async function fetchRoutesAndStops() {
  const [{ data: routes }, { data: stops }] = await Promise.all([
    supabase.from('routes').select('*').order('name'),
    supabase.from('stops').select('*').order('route_id').order('stop_order'),
  ]);
  return { routes: routes ?? [], stops: stops ?? [] };
}

export async function createRoute(data: { name: string; description?: string; color?: string }) {
  const { data: created, error } = await supabase
    .from('routes')
    .insert({ name: data.name, description: data.description ?? null, color: data.color || '#0D9488' })
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return created;
}

export async function updateRoute(routeId: number, data: { name: string; description?: string | null; color?: string }) {
  const { error } = await supabase
    .from('routes')
    .update({ name: data.name, description: data.description ?? null, color: data.color || '#0D9488' })
    .eq('id', routeId);
  if (error) throw new Error(error.message);
}

export async function deleteRoute(routeId: number) {
  const { error } = await supabase.from('routes').delete().eq('id', routeId);
  if (error) throw new Error(error.message);
}

export async function updateStop(
  stopId: number,
  data: { name: string; lat: number; lng: number; radius?: number }
) {
  const { error } = await supabase
    .from('stops')
    .update({ name: data.name, lat: data.lat, lng: data.lng, radius: data.radius ?? 100 })
    .eq('id', stopId);
  if (error) throw new Error(error.message);
}

export async function fetchDrivers() {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, name, phone')
    .eq('role', 'driver')
    .order('name');
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function createBus(data: {
  number: string;
  model?: string;
  capacity?: number;
  driver_id?: string | null;
  route_id?: number | null;
  status?: 'active' | 'inactive' | 'maintenance';
}) {
  const { data: created, error } = await supabase
    .from('buses')
    .insert({
      number: data.number,
      model: data.model || 'Standard Bus',
      capacity: data.capacity || 45,
      driver_id: data.driver_id || null,
      route_id: data.route_id || null,
      status: data.status || 'active',
    })
    .select('id')
    .single();
  if (error) throw new Error(error.message);
  return created;
}

export async function updateBus(
  busId: number,
  data: Partial<{
    number: string;
    model: string;
    capacity: number;
    driver_id: string | null;
    route_id: number | null;
    status: 'active' | 'inactive' | 'maintenance';
  }>
) {
  const { error } = await supabase.from('buses').update(data).eq('id', busId);
  if (error) throw new Error(error.message);
}

export async function deleteBus(busId: number) {
  const { error } = await supabase.from('buses').delete().eq('id', busId);
  if (error) throw new Error(error.message);
}

export async function createStop(data: {
  route_id: number;
  name: string;
  lat: number;
  lng: number;
  stop_order: number;
  radius?: number;
}) {
  const { data: created, error } = await supabase
    .from('stops')
    .insert({
      route_id: data.route_id,
      name: data.name,
      lat: data.lat,
      lng: data.lng,
      stop_order: data.stop_order,
      radius: data.radius ?? 100,
    })
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return created;
}

export async function updateStopOrder(stopId: number, stop_order: number) {
  const { error } = await supabase.from('stops').update({ stop_order }).eq('id', stopId);
  if (error) throw new Error(error.message);
}

export async function deleteStop(stopId: number) {
  const { error } = await supabase.from('stops').delete().eq('id', stopId);
  if (error) throw new Error(error.message);
}

export async function fetchBuses() {
  const [{ data: buses }, { data: activeTrips }] = await Promise.all([
    supabase
      .from('buses')
      .select('*, driver:profiles!buses_driver_id_fkey(name, phone), route:routes!buses_route_id_fkey(name, color)')
      .order('number'),
    supabase.from('trips').select('*').eq('status', 'active'),
  ]);

  return (buses ?? []).map((b: any) => {
    const trip = (activeTrips ?? []).find((t: any) => t.bus_id === b.id);
    return {
      ...b,
      driver_name: b.driver?.name ?? null,
      driver_phone: b.driver?.phone ?? null,
      route_name: b.route?.name ?? null,
      route_color: b.route?.color ?? null,
      active_trip_id: trip?.id ?? null,
      trip_status: trip?.status ?? null,
      tracking_status: trip?.tracking_status ?? null,
      current_lat: trip?.current_lat ?? null,
      current_lng: trip?.current_lng ?? null,
      current_speed: trip?.current_speed ?? null,
      battery_level: trip?.battery_level ?? null,
      last_seen: trip?.last_seen ?? null,
      trip_start_time: trip?.start_time ?? null,
    };
  });
}

export async function fetchTrips(user: UserProfile, status = 'active', limit = 50) {
  let query = supabase
    .from('trips')
    .select('*, buses!trips_bus_id_fkey(number, model), profiles!trips_driver_id_fkey(name), routes!trips_route_id_fkey(name, color)')
    .order('start_time', { ascending: false })
    .limit(limit);

  if (user.role === 'driver') {
    query = query.eq('driver_id', user.id);
  } else if (user.role === 'student' && user.route_id) {
    query = query.eq('route_id', user.route_id).eq('status', 'active');
  } else if (status !== 'all') {
    query = query.eq('status', status);
  }

  const { data: trips, error } = await query;
  if (error) throw new Error(error.message);

  return (trips ?? []).map((t: any) => ({
    ...t,
    bus_number: t.buses?.number,
    bus_model: t.buses?.model,
    driver_name: t.profiles?.name,
    route_name: t.routes?.name,
    route_color: t.routes?.color,
  }));
}

export async function startDriverTrip(driverId: string) {
  const { data: existing } = await supabase
    .from('trips')
    .select('id')
    .eq('driver_id', driverId)
    .eq('status', 'active')
    .maybeSingle();

  if (existing) {
    throw new Error('You already have an active trip');
  }

  const { data: bus } = await supabase
    .from('buses')
    .select('*')
    .eq('driver_id', driverId)
    .maybeSingle();

  if (!bus) throw new Error('No bus assigned to you');
  if (bus.status && bus.status !== 'active') {
    throw new Error(`Bus ${bus.number} is currently ${bus.status} and cannot start a trip.`);
  }

  const { data: trip, error } = await supabase
    .from('trips')
    .insert({ bus_id: bus.id, driver_id: driverId, route_id: bus.route_id, status: 'active', tracking_status: 'connected' })
    .select('id')
    .single();

  if (error) throw new Error(error.message);

  await supabase.from('alerts').insert({
    type: 'info',
    title: 'Trip Started',
    message: `Bus ${bus.number} has started a new trip.`,
    bus_id: bus.id,
    trip_id: trip.id,
    severity: 'info',
  });

  return trip.id as number;
}

export async function endDriverTrip(tripId: number, driverId: string) {
  const { data: trip } = await supabase
    .from('trips')
    .select('*, buses!trips_bus_id_fkey(number)')
    .eq('id', tripId)
    .eq('driver_id', driverId)
    .maybeSingle();

  if (!trip) throw new Error('Trip not found');

  await supabase
    .from('trips')
    .update({ status: 'completed', end_time: new Date().toISOString(), tracking_status: 'disconnected' })
    .eq('id', tripId);

  await supabase.from('alerts').insert({
    type: 'info',
    title: 'Trip Completed',
    message: `Bus ${trip.buses?.number || ''} has completed its trip.`,
    bus_id: trip.bus_id,
    trip_id: tripId,
    severity: 'info',
  });
}

function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6_371_000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export async function postDriverLocation(params: {
  trip_id: number;
  driver_id: string;
  lat: number;
  lng: number;
  speed?: number;
  battery_level?: number;
}) {
  const { trip_id, driver_id, lat, lng, speed = 0, battery_level = 100 } = params;

  const { data: trip } = await supabase
    .from('trips')
    .select('id, bus_id, route_id, buses!trips_bus_id_fkey(number)')
    .eq('id', trip_id)
    .eq('driver_id', driver_id)
    .eq('status', 'active')
    .maybeSingle();

  if (!trip) throw new Error('Active trip not found');

  await supabase.from('locations').insert({ trip_id, lat, lng, speed, battery_level });
  await supabase
    .from('trips')
    .update({
      current_lat: lat,
      current_lng: lng,
      current_speed: speed,
      battery_level,
      last_seen: new Date().toISOString(),
      tracking_status: 'connected',
    })
    .eq('id', trip_id);

  // Geofence arrival check for stops on this trip's route
  if (trip.route_id) {
    const { data: routeStops } = await supabase
      .from('stops')
      .select('id, name, lat, lng, radius, stop_order')
      .eq('route_id', trip.route_id)
      .order('stop_order', { ascending: true });

    if (routeStops && routeStops.length > 0) {
      const busNum = (trip as any).buses?.number ?? 'Bus';
      for (let i = 0; i < routeStops.length; i++) {
        const stop = routeStops[i];
        const dist = haversineMeters(lat, lng, stop.lat, stop.lng);
        const radius = stop.radius ?? 100;
        if (dist <= radius) {
          const { data: existingAlert } = await supabase
            .from('alerts')
            .select('id')
            .eq('trip_id', trip_id)
            .eq('type', 'geofence')
            .ilike('message', `%[stop:${stop.id}]%`)
            .maybeSingle();

          if (!existingAlert) {
            const isFirstStop = i === 0;
            const coords = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
            await supabase.from('alerts').insert({
              type: 'geofence',
              title: isFirstStop
                ? `🚌 Trip Started — ${busNum} at First Stop (${stop.name})`
                : `📍 ${busNum} Arrived at ${stop.name}`,
              message: isFirstStop
                ? `Bus ${busNum} has started the trip and reached the first stop "${stop.name}" at location (${coords}). [stop:${stop.id}]`
                : `Bus ${busNum} arrived at "${stop.name}" at location (${coords}). [stop:${stop.id}]`,
              bus_id: trip.bus_id,
              trip_id,
              severity: 'info',
            });
          }
        }
      }
    }
  }

  if (battery_level <= 15) {
    const { data: exist } = await supabase
      .from('alerts')
      .select('id')
      .eq('trip_id', trip_id)
      .eq('type', 'low_battery')
      .ilike('title', '%15%%')
      .maybeSingle();
    if (!exist) {
      await supabase.from('alerts').insert({
        type: 'low_battery',
        title: 'Battery Critical (15%)',
        message: `Bus ${(trip as any).buses?.number ?? ''} driver device is at ${battery_level}%.`,
        bus_id: trip.bus_id,
        trip_id,
        severity: 'critical',
      });
    }
  } else if (battery_level <= 20) {
    const { data: exist } = await supabase
      .from('alerts')
      .select('id')
      .eq('trip_id', trip_id)
      .eq('type', 'low_battery')
      .ilike('title', '%20%%')
      .maybeSingle();
    if (!exist) {
      await supabase.from('alerts').insert({
        type: 'low_battery',
        title: 'Battery Low (20%) — Early Warning',
        message: `Bus ${(trip as any).buses?.number ?? ''} driver device is at ${battery_level}%.`,
        bus_id: trip.bus_id,
        trip_id,
        severity: 'info',
      });
    }
  }
}

export async function triggerSosAlert(params: {
  user: UserProfile;
  trip_id?: number;
  lat?: number;
  lng?: number;
  message?: string;
}) {
  const { user, trip_id, lat, lng, message } = params;
  const isDriver = user.role === 'driver';
  const coordsText = lat && lng ? ` (Location: ${lat.toFixed(5)}, ${lng.toFixed(5)})` : '';

  const { error } = await supabase.from('alerts').insert({
    type: isDriver ? 'sos_driver' : 'sos_student',
    title: isDriver ? `🚨 Driver SOS — ${user.name}` : `🚨 Student SOS — ${user.name}`,
    message: (message || 'Emergency SOS triggered!') + coordsText,
    trip_id: trip_id ?? null,
    triggered_by: user.id,
    severity: 'critical',
  });

  if (error) throw new Error(error.message);
}

export async function fetchAlerts() {
  const { data: alerts } = await supabase
    .from('alerts')
    .select('*, buses!alerts_bus_id_fkey(number)')
    .order('created_at', { ascending: false })
    .limit(100);

  return (alerts ?? []).map((a: any) => ({
    ...a,
    bus_number: a.buses?.number ?? null,
  }));
}

export async function markAlertRead(id: number) {
  await supabase.from('alerts').update({ is_read: true }).eq('id', id);
}

export async function fetchAttendance(user: UserProfile, tripId?: number) {
  if (tripId) {
    const { data: records } = await supabase
      .from('attendance')
      .select('*, profiles!attendance_student_id_fkey(name), stops!attendance_stop_id_fkey(name)')
      .eq('trip_id', tripId)
      .order('boarding_time', { ascending: false });

    return (records ?? []).map((r: any) => ({
      ...r,
      student_name: r.profiles?.name,
      stop_name: r.stops?.name,
    }));
  }

  if (user.role === 'student') {
    const { data: records } = await supabase
      .from('attendance')
      .select('*, trips!attendance_trip_id_fkey(start_time, buses!trips_bus_id_fkey(number), routes!trips_route_id_fkey(name)), stops!attendance_stop_id_fkey(name)')
      .eq('student_id', user.id)
      .order('boarding_time', { ascending: false })
      .limit(20);

    return (records ?? []).map((r: any) => ({
      ...r,
      start_time: r.trips?.start_time,
      bus_number: r.trips?.buses?.number,
      route_name: r.trips?.routes?.name,
      stop_name: r.stops?.name,
    }));
  }

  const { data: records } = await supabase
    .from('attendance')
    .select('*, profiles!attendance_student_id_fkey(name), trips!attendance_trip_id_fkey(start_time, routes!trips_route_id_fkey(name), buses!trips_bus_id_fkey(number)), stops!attendance_stop_id_fkey(name)')
    .order('boarding_time', { ascending: false })
    .limit(100);

  return (records ?? []).map((r: any) => ({
    ...r,
    student_name: r.profiles?.name,
    start_time: r.trips?.start_time,
    bus_number: r.trips?.buses?.number,
    route_name: r.trips?.routes?.name,
    stop_name: r.stops?.name,
  }));
}

export async function markManualAttendance(studentId: string, tripId: number, stopId?: number) {
  const { data: trip } = await supabase
    .from('trips')
    .select('id')
    .eq('id', tripId)
    .eq('status', 'active')
    .maybeSingle();

  if (!trip) throw new Error('Trip is not active');

  const { data: existing } = await supabase
    .from('attendance')
    .select('id')
    .eq('trip_id', tripId)
    .eq('student_id', studentId)
    .maybeSingle();

  if (existing) throw new Error('Already checked in for this trip');

  const { error } = await supabase.from('attendance').insert({
    student_id: studentId,
    trip_id: tripId,
    stop_id: stopId ?? null,
    boarding_time: new Date().toISOString(),
  });

  if (error) throw new Error(error.message);
}

export async function generateQrCode() {
  const { data, error } = await supabase.functions.invoke('qr-generate', { method: 'GET' });
  if (error) throw new Error(error.message || 'Failed to generate QR code');
  return data as { trip_id: number; qr_data: string; token: string; expires_in: number };
}

export async function validateQrCode(payload: {
  qr_data?: string;
  trip_id?: number;
  token?: string;
  action?: 'checkin' | 'checkout';
}) {
  const { data, error } = await supabase.functions.invoke('qr-validate', {
    method: 'POST',
    body: payload,
  });
  if (error) throw new Error(error.message || 'QR validation failed');
  if (data?.error) throw new Error(data.error);
  return data as { success: boolean; action?: 'checkin' | 'checkout'; message: string };
}

export async function fetchAdminStats() {
  const today = new Date().toISOString().split('T')[0];
  const [
    { count: totalBuses },
    { count: activeBuses },
    { count: maintenanceBuses },
    { count: inactiveBuses },
    { count: liveTrips },
    { count: completedTodayTrips },
    { count: totalStudents },
    { count: totalDrivers },
    { count: totalRoutes },
    { count: todayAttendance },
    { count: onBoardNow },
    { count: unreadAlerts },
    { count: criticalAlerts },
    { data: recentTrips },
  ] = await Promise.all([
    supabase.from('buses').select('*', { count: 'exact', head: true }),
    supabase.from('buses').select('*', { count: 'exact', head: true }).eq('status', 'active'),
    supabase.from('buses').select('*', { count: 'exact', head: true }).eq('status', 'maintenance'),
    supabase.from('buses').select('*', { count: 'exact', head: true }).eq('status', 'inactive'),
    supabase.from('trips').select('*', { count: 'exact', head: true }).eq('status', 'active'),
    supabase.from('trips').select('*', { count: 'exact', head: true }).eq('status', 'completed').gte('start_time', today),
    supabase.from('profiles').select('*', { count: 'exact', head: true }).eq('role', 'student'),
    supabase.from('profiles').select('*', { count: 'exact', head: true }).eq('role', 'driver'),
    supabase.from('routes').select('*', { count: 'exact', head: true }),
    supabase.from('attendance').select('*', { count: 'exact', head: true }).gte('boarding_time', today),
    supabase.from('attendance').select('*', { count: 'exact', head: true }).is('checkout_time', null).gte('boarding_time', today),
    supabase.from('alerts').select('*', { count: 'exact', head: true }).eq('is_read', false),
    supabase.from('alerts').select('*', { count: 'exact', head: true }).eq('severity', 'critical').eq('is_read', false),
    supabase.from('trips').select('*, buses!trips_bus_id_fkey(number), profiles!trips_driver_id_fkey(name), routes!trips_route_id_fkey(name)').order('start_time', { ascending: false }).limit(5),
  ]);

  return {
    totalBuses: totalBuses ?? 0,
    activeBuses: activeBuses ?? 0,
    maintenanceBuses: maintenanceBuses ?? 0,
    inactiveBuses: inactiveBuses ?? 0,
    liveTrips: liveTrips ?? 0,
    completedTodayTrips: completedTodayTrips ?? 0,
    totalStudents: totalStudents ?? 0,
    totalDrivers: totalDrivers ?? 0,
    totalRoutes: totalRoutes ?? 0,
    todayAttendance: todayAttendance ?? 0,
    onBoardNow: onBoardNow ?? 0,
    unreadAlerts: unreadAlerts ?? 0,
    criticalAlerts: criticalAlerts ?? 0,
    recentTrips: (recentTrips ?? []).map((t: any) => ({
      ...t,
      bus_number: t.buses?.number,
      driver_name: t.profiles?.name,
      route_name: t.routes?.name,
    })),
  };
}

export async function fetchParentDashboard(parentId: string) {
  const { data: links } = await supabase
    .from('parent_students')
    .select('student_id, profiles!parent_students_student_id_fkey(id, name, route_id, phone)')
    .eq('parent_id', parentId);

  const students = (links ?? []).map((l: any) => l.profiles).filter(Boolean);
  if (students.length === 0) {
    return { students: [], buses: [], attendance: [], alerts: [], stops: [] };
  }

  const studentIds = students.map((s: any) => s.id);
  const routeIds = [...new Set(students.map((s: any) => s.route_id).filter(Boolean))];

  const { data: activeTrips } = await supabase
    .from('trips')
    .select('*, buses!trips_bus_id_fkey(id, number, model), routes!trips_route_id_fkey(name, color)')
    .eq('status', 'active')
    .in('route_id', routeIds.length ? routeIds : [-1]);

  const buses = (activeTrips ?? []).map((t: any) => ({
    id: t.buses?.id,
    bus_number: t.buses?.number,
    route_name: t.routes?.name,
    route_color: t.routes?.color ?? '#f59e0b',
    route_id: t.route_id,
    trip_id: t.id,
    current_lat: t.current_lat,
    current_lng: t.current_lng,
    current_speed: t.current_speed,
    battery_level: t.battery_level,
    tracking_status: t.tracking_status,
    last_seen: t.last_seen,
    driver_name: null,
  }));

  const { data: stops } = await supabase
    .from('stops')
    .select('*')
    .in('route_id', routeIds.length ? routeIds : [-1]);

  const { data: attRecords } = await supabase
    .from('attendance')
    .select('*, trips!attendance_trip_id_fkey(start_time, buses!trips_bus_id_fkey(number), routes!trips_route_id_fkey(name)), stops!attendance_stop_id_fkey(name)')
    .in('student_id', studentIds)
    .order('boarding_time', { ascending: false })
    .limit(20);

  const attendance = (attRecords ?? []).map((r: any) => ({
    ...r,
    bus_number: r.trips?.buses?.number,
    route_name: r.trips?.routes?.name,
    stop_name: r.stops?.name,
  }));

  const { data: alerts } = await supabase
    .from('alerts')
    .select('*')
    .eq('is_read', false)
    .order('created_at', { ascending: false })
    .limit(15);

  const routeAlerts = (alerts ?? []).filter((a: any) =>
    a.type === 'geofence' || a.type === 'delay' || a.type === 'info'
  );

  return {
    students,
    buses,
    stops: stops ?? [],
    attendance,
    alerts: routeAlerts,
  };
}

export async function updateProfileInfo(userId: string, data: { name: string; phone?: string | null; route_id?: number | null }) {
  const { error } = await supabase
    .from('profiles')
    .update({ name: data.name, phone: data.phone ?? null, route_id: data.route_id ?? null })
    .eq('id', userId);
  if (error) throw new Error(error.message);
}

export async function updateCredentials(data: { email?: string; password?: string }) {
  if (data.password) {
    const { error } = await supabase.auth.updateUser({ password: data.password });
    if (error) throw new Error(error.message);
  }
  if (data.email) {
    const { error } = await supabase.auth.updateUser({ email: data.email });
    if (error) throw new Error(error.message);
  }
}

export async function uploadAvatar(userId: string, file: File) {
  const ext = file.name.split('.').pop() || 'png';
  const filePath = `${userId}/avatar-${Date.now()}.${ext}`;
  const { error: uploadError } = await supabase.storage
    .from('avatars')
    .upload(filePath, file, { upsert: true });
  if (uploadError) throw new Error(uploadError.message);

  const { data: { publicUrl } } = supabase.storage.from('avatars').getPublicUrl(filePath);
  const { error: updateError } = await supabase
    .from('profiles')
    .update({ avatar_url: publicUrl })
    .eq('id', userId);
  if (updateError) throw new Error(updateError.message);

  return publicUrl;
}

export async function removeAvatar(userId: string) {
  const { error } = await supabase
    .from('profiles')
    .update({ avatar_url: null })
    .eq('id', userId);
  if (error) throw new Error(error.message);
}

export async function fetchLinkedParent(studentId: string) {
  const { data: link } = await supabase
    .from('parent_students')
    .select('id, parent:profiles!parent_students_parent_id_fkey(id, name, phone, avatar_url)')
    .eq('student_id', studentId)
    .maybeSingle();

  return (link as any)?.parent ?? null;
}

export async function updateLinkedParent(parentId: string, data: { name: string; phone?: string | null }) {
  const { error } = await supabase
    .from('profiles')
    .update({ name: data.name, phone: data.phone ?? null })
    .eq('id', parentId);
  if (error) throw new Error(error.message);
}

export async function checkOutAttendance(attendanceId: number, studentId: string) {
  const { error } = await supabase
    .from('attendance')
    .update({ checkout_time: new Date().toISOString() })
    .eq('id', attendanceId)
    .eq('student_id', studentId);

  if (error) throw new Error(error.message);
}

export async function fetchTripAttendanceReport(tripId: number, routeId: number | null) {
  let studentsQuery = supabase
    .from('profiles')
    .select('id, name, phone, route_id')
    .eq('role', 'student')
    .order('name');

  if (routeId != null) {
    studentsQuery = studentsQuery.eq('route_id', routeId);
  }

  const [{ data: students }, { data: records }] = await Promise.all([
    studentsQuery,
    supabase
      .from('attendance')
      .select('id, student_id, boarding_time, checkout_time')
      .eq('trip_id', tripId),
  ]);

  const attMap = new Map<string, any>();
  for (const r of records ?? []) {
    attMap.set(r.student_id, r);
  }

  return (students ?? []).map((s: any) => {
    const att = attMap.get(s.id);
    const status: 'checked_in' | 'checked_out' | 'absent' = !att
      ? 'absent'
      : att.checkout_time
      ? 'checked_out'
      : 'checked_in';
    return {
      student_id: s.id,
      student_name: s.name,
      phone: s.phone,
      status,
      boarding_time: att?.boarding_time ?? null,
      checkout_time: att?.checkout_time ?? null,
    };
  });
}

export async function fetchAllUsers() {
  // Try Edge Function first (includes emails from auth.users)
  const { data, error } = await supabase.functions.invoke('admin-manage-users', {
    method: 'POST',
    body: { action: 'list' },
  });
  if (!error && data?.users) {
    return data.users as any[];
  }
  // Fallback to transport.profiles if Edge Function is not deployed yet
  const { data: profiles } = await supabase
    .from('profiles')
    .select('id, name, role, route_id, phone, created_at')
    .order('created_at', { ascending: false });
  return (profiles ?? []).map((p: any) => ({ ...p, email: '' }));
}

export async function adminCreateUser(payload: {
  name: string;
  email: string;
  password: string;
  role: 'driver' | 'student' | 'transport_head' | 'admin';
  phone?: string;
  parent_email?: string | null;
  route_id?: number | null;
}) {
  const { data, error } = await supabase.functions.invoke('admin-manage-users', {
    method: 'POST',
    body: { action: 'create', ...payload },
  });
  if (error) throw new Error(error.message || 'Deploy admin-manage-users Edge Function to create users');
  if (data?.error) throw new Error(data.error);
  return data;
}

export async function adminUpdateUserProfile(
  userId: string,
  payload: {
    name: string;
    role: 'driver' | 'student' | 'transport_head' | 'admin';
    phone?: string | null;
    parent_email?: string | null;
    route_id?: number | null;
  }
) {
  const { error } = await supabase
    .from('profiles')
    .update({
      name: payload.name,
      role: payload.role,
      phone: payload.phone ?? null,
      parent_email: payload.parent_email ?? null,
      route_id: payload.route_id ?? null,
    })
    .eq('id', userId);
  if (error) throw new Error(error.message);
}

export async function updateStudentParentEmail(studentId: string, parentEmail: string | null) {
  const normalized = parentEmail ? parentEmail.trim().toLowerCase() : null;
  const { error } = await supabase
    .from('profiles')
    .update({ parent_email: normalized })
    .eq('id', studentId);
  if (error) throw new Error(error.message);
  return normalized;
}

export async function adminDeleteUser(userId: string) {
  const { data, error } = await supabase.functions.invoke('admin-manage-users', {
    method: 'POST',
    body: { action: 'delete', user_id: userId },
  });
  if (error) throw new Error(error.message || 'Failed to delete user');
  if (data?.error) throw new Error(data.error);
}

export interface ParentStudentLink {
  id: number;
  parent_id: string;
  student_id: string;
}

export async function getParentStudentLinks(): Promise<ParentStudentLink[]> {
  const { data, error } = await supabase
    .from('parent_students')
    .select('id, parent_id, student_id');
  if (error) return [];
  return (data ?? []) as ParentStudentLink[];
}

export async function setParentStudentLinks(
  userId: string,
  role: 'parent' | 'student',
  linkedUserIds: string[]
) {
  const matchCol = role === 'parent' ? 'parent_id' : 'student_id';
  const targetCol = role === 'parent' ? 'student_id' : 'parent_id';

  const { data: existing, error: fetchErr } = await supabase
    .from('parent_students')
    .select(`id, ${targetCol}`)
    .eq(matchCol, userId);
  if (fetchErr) throw new Error(fetchErr.message);

  const existingRows = (existing ?? []) as Array<Record<string, any>>;
  const existingIds = new Set(existingRows.map(r => String(r[targetCol])));
  const desiredIds = new Set(linkedUserIds);

  const toDeleteIds = existingRows
    .filter(r => !desiredIds.has(String(r[targetCol])))
    .map(r => r.id);
  const toInsertRows = linkedUserIds
    .filter(id => !existingIds.has(id))
    .map(id =>
      role === 'parent'
        ? { parent_id: userId, student_id: id }
        : { parent_id: id, student_id: userId }
    );

  if (toDeleteIds.length > 0) {
    const { error: delErr } = await supabase
      .from('parent_students')
      .delete()
      .in('id', toDeleteIds);
    if (delErr) throw new Error(delErr.message);
  }

  if (toInsertRows.length > 0) {
    const { error: insErr } = await supabase
      .from('parent_students')
      .insert(toInsertRows);
    if (insErr) throw new Error(insErr.message);
  }
}
