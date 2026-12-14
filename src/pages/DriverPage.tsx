import { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppShell } from '@/components/common/AppShell';
import { StatCard } from '@/components/common/StatCard';
import { StatusBadge } from '@/components/common/StatusBadge';
import BusMap from '@/components/bus-map';
import { useMultiRealtime } from '@/hooks/use-realtime';
import { QRCodeSVG } from 'qrcode.react';
import {
  Play, Square, Navigation, Battery, Shield, Users, Clock,
  CheckCircle, QrCode, Radio, ExternalLink, MapPin, Bus, Search
} from 'lucide-react';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { toast } from 'sonner';
import {
  fetchTrips, fetchRoutesAndStops, fetchBuses, postDriverLocation,
  generateQrCode, fetchAttendance, startDriverTrip, endDriverTrip, triggerSosAlert,
} from '@/src/lib/api';
import { useAuth } from '@/src/context/AuthContext';
import { formatTime12 } from '@/lib/utils';

export default function DriverDashboard() {
  const navigate = useNavigate();
  const { user, authLoading } = useAuth();
  const [tripActive, setTripActive] = useState(false);
  const [tripId, setTripId] = useState<number | null>(null);
  const [tripStartTime, setTripStartTime] = useState<string | null>(null);
  const [currentPos, setCurrentPos] = useState<{ lat: number; lng: number } | null>(null);
  const [speed, setSpeed] = useState(0);
  const [battery, setBattery] = useState<number | null>(null);
  const [tripDuration, setTripDuration] = useState(0);
  const [attendance, setAttendance] = useState<any[]>([]);
  const [attSearch, setAttSearch] = useState('');
  const [stops, setStops] = useState<any[]>([]);
  const [assignedBus, setAssignedBus] = useState<any | null>(null);
  const [direction, setDirection] = useState<'pickup' | 'drop'>('pickup');
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [sosActive, setSosActive] = useState(false);
  const [confirmStartOpen, setConfirmStartOpen] = useState(false);
  const [confirmEndOpen, setConfirmEndOpen] = useState(false);
  const [confirmSosOpen, setConfirmSosOpen] = useState(false);
  const [qrData, setQrData] = useState<string | null>(null);
  const [qrExpiresIn, setQrExpiresIn] = useState(120);

  const lastSentRef = useRef<number>(0);
  const batteryRef = useRef<number | null>(null);
  const tripTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const qrTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const qrCountdown = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (authLoading) return;
    if (!user) { navigate('/'); return; }
    if (user.role !== 'driver') { navigate('/student'); return; }
  }, [authLoading, user, navigate]);

  // Read real device battery level if browser supports Battery Status API
  useEffect(() => {
    const nav = navigator as Navigator & { getBattery?: () => Promise<{ level: number; addEventListener: (e: string, cb: () => void) => void; removeEventListener: (e: string, cb: () => void) => void }> };
    if (!nav.getBattery) return;
    let batManager: Awaited<ReturnType<NonNullable<typeof nav.getBattery>>> | null = null;
    const syncBattery = () => {
      if (!batManager) return;
      const pct = Math.round(batManager.level * 100);
      batteryRef.current = pct;
      setBattery(pct);
    };
    nav.getBattery().then((bm) => {
      batManager = bm;
      syncBattery();
      bm.addEventListener('levelchange', syncBattery);
    }).catch(() => {});
    return () => {
      if (batManager) batManager.removeEventListener('levelchange', syncBattery);
    };
  }, []);

  const loadBusAndStops = useCallback(() => {
    if (!user) return;
    Promise.all([fetchRoutesAndStops(), fetchBuses()]).then(([routeData, busesData]) => {
      const myBus = busesData.find((b: any) => b.driver_id === user.id) ?? null;
      setAssignedBus(myBus);
      const assignedRouteId = myBus?.route_id ?? user.route_id;
      const allStops = routeData.stops || [];
      setStops(assignedRouteId ? allStops.filter((s: any) => s.route_id === assignedRouteId) : allStops);
    });
  }, [user]);

  const loadTrips = useCallback(() => {
    if (!user) return;
    fetchTrips(user, 'active').then(trips => {
      const myTrip = trips.find((t: any) => t.driver_id === user.id && t.status === 'active');
      if (myTrip) {
        setTripId(myTrip.id);
        setTripActive(true);
        setTripStartTime(myTrip.start_time ?? null);
        if (myTrip.current_lat != null && myTrip.current_lng != null) {
          setCurrentPos({ lat: myTrip.current_lat, lng: myTrip.current_lng });
        }
        if (myTrip.current_speed != null) {
          setSpeed(Math.round(myTrip.current_speed));
        }
      }
      setLoading(false);
    });
  }, [user]);

  useEffect(() => {
    if (!user) return;
    loadTrips();
    loadBusAndStops();
  }, [user, loadTrips, loadBusAndStops]);

  // Real device GPS tracking + real elapsed duration from tripStartTime
  useEffect(() => {
    if (!tripActive || !tripId || !user) return;

    const updateDuration = () => {
      if (!tripStartTime) {
        setTripDuration(d => d + 1);
      } else {
        const secs = Math.max(0, Math.floor((Date.now() - new Date(tripStartTime).getTime()) / 1000));
        setTripDuration(secs);
      }
    };
    updateDuration();
    tripTimer.current = setInterval(updateDuration, 1000);

    if (!('geolocation' in navigator)) {
      toast.error('Geolocation is not supported by this browser.');
      return () => {
        if (tripTimer.current) clearInterval(tripTimer.current);
      };
    }

    const watchId = navigator.geolocation.watchPosition(
      (position) => {
        const { latitude, longitude, speed: rawSpeed } = position.coords;
        const kmh = rawSpeed != null && rawSpeed >= 0 ? Math.round(rawSpeed * 3.6) : 0;
        setCurrentPos({ lat: latitude, lng: longitude });
        setSpeed(kmh);

        const now = Date.now();
        if (now - lastSentRef.current >= 4000) {
          lastSentRef.current = now;
          postDriverLocation({
            trip_id: tripId,
            driver_id: user.id,
            lat: latitude,
            lng: longitude,
            speed: kmh,
            battery_level: batteryRef.current ?? 100,
          }).catch(() => {});
        }
      },
      (err) => {
        toast.error(`GPS error: ${err.message}`);
      },
      { enableHighAccuracy: true, maximumAge: 3000, timeout: 10000 }
    );

    return () => {
      navigator.geolocation.clearWatch(watchId);
      if (tripTimer.current) clearInterval(tripTimer.current);
    };
  }, [tripActive, tripId, tripStartTime, user]);

  useEffect(() => {
    if (!tripActive) {
      setQrData(null);
      if (qrTimer.current) clearInterval(qrTimer.current);
      if (qrCountdown.current) clearInterval(qrCountdown.current);
      return;
    }
    const fetchQr = async () => {
      try {
        const data = await generateQrCode();
        setQrData(data.qr_data);
        setQrExpiresIn(data.expires_in);
      } catch { /* ignore */ }
    };
    fetchQr();
    qrTimer.current = setInterval(fetchQr, 115_000);
    qrCountdown.current = setInterval(() => {
      setQrExpiresIn(prev => (prev <= 1 ? 120 : prev - 1));
    }, 1000);
    return () => {
      if (qrTimer.current) clearInterval(qrTimer.current);
      if (qrCountdown.current) clearInterval(qrCountdown.current);
    };
  }, [tripActive]);

  const loadAttendance = useCallback(() => {
    if (!tripId || !user) return;
    fetchAttendance(user, tripId).then(setAttendance);
  }, [tripId, user]);

  useEffect(() => {
    if (!tripId) return;
    loadAttendance();
    const i = setInterval(loadAttendance, 30_000);
    return () => clearInterval(i);
  }, [tripId, loadAttendance]);

  useMultiRealtime(
    [{ table: 'attendance' }, { table: 'buses' }, { table: 'trips' }],
    (table) => {
      if (table === 'attendance' && tripId) loadAttendance();
      if (table === 'buses') loadBusAndStops();
      if (table === 'trips') loadTrips();
    },
    !!user
  );

  const startTrip = async () => {
    if (!user) return;
    setConfirmStartOpen(false);
    setActionLoading(true);
    try {
      const newTripId = await startDriverTrip(user.id);
      setTripId(newTripId);
      setTripActive(true);
      setTripStartTime(new Date().toISOString());
      setTripDuration(0);
      setSpeed(0);
      lastSentRef.current = 0;
      loadTrips();
      toast.success('Trip started! Live GPS tracking active.');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to start trip');
    } finally {
      setActionLoading(false);
    }
  };

  const endTrip = async () => {
    if (!tripId || !user) return;
    setConfirmEndOpen(false);
    setActionLoading(true);
    try {
      await endDriverTrip(tripId, user.id);
      setTripActive(false);
      setTripId(null);
      setTripStartTime(null);
      setSpeed(0);
      setTripDuration(0);
      if (tripTimer.current) clearInterval(tripTimer.current);
      loadTrips();
      toast.success('Trip ended successfully.');
    } catch {
      toast.error('Failed to end trip');
    } finally {
      setActionLoading(false);
    }
  };

  const triggerSOS = async () => {
    if (!tripId || !user) { toast.error('Start a trip first'); return; }
    setConfirmSosOpen(false);
    setSosActive(true);
    try {
      await triggerSosAlert({
        user,
        trip_id: tripId,
        message: 'Driver triggered SOS. Immediate assistance required.',
        lat: currentPos?.lat,
        lng: currentPos?.lng,
      });
      toast.success('SOS alert sent to admin!');
    } catch {
      toast.error('SOS failed');
    }
    setTimeout(() => setSosActive(false), 5000);
  };

  const formatDuration = (s: number) => {
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    return h > 0 ? `${h}:${m.toString().padStart(2, '0')}:${sec.toString().padStart(2, '0')}` : `${m}:${sec.toString().padStart(2, '0')}`;
  };

  const checkedInCount = attendance.filter((a: any) => !a.checkout_time).length;
  const checkedOutCount = attendance.filter((a: any) => Boolean(a.checkout_time)).length;
  const filteredAttendance = attSearch.trim()
    ? attendance.filter((a: any) => (a.student_name || '').toLowerCase().includes(attSearch.trim().toLowerCase()))
    : attendance;
  const checkedInList = filteredAttendance.filter((a: any) => !a.checkout_time);
  const checkedOutList = filteredAttendance.filter((a: any) => Boolean(a.checkout_time));

  const busUnavailable = !assignedBus || (assignedBus.status && assignedBus.status !== 'active');

  const orderedStops = [...stops].sort((a, b) =>
    direction === 'pickup'
      ? (a.stop_order ?? 0) - (b.stop_order ?? 0)
      : (b.stop_order ?? 0) - (a.stop_order ?? 0)
  );

  const openGoogleMapsDirections = () => {
    if (orderedStops.length === 0) return;
    const dest = orderedStops[orderedStops.length - 1];
    const waypoints = orderedStops.slice(0, -1).map(s => `${s.lat},${s.lng}`).join('|');
    const originParam = currentPos ? `&origin=${currentPos.lat},${currentPos.lng}` : '';
    const wpParam = waypoints ? `&waypoints=${encodeURIComponent(waypoints)}` : '';
    window.open(
      `https://www.google.com/maps/dir/?api=1${originParam}&destination=${dest.lat},${dest.lng}${wpParam}&travelmode=driving`,
      '_blank'
    );
  };

  if (authLoading || loading || !user) {
    return (
      <div className="min-h-screen bg-[#f0f4f8] flex items-center justify-center">
        <div className="w-10 h-10 border-2 border-slate-200 border-t-[#0B1437] rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <AppShell user={user}>
      {/* Hero Banner */}
      <div className="rounded-3xl bg-gradient-to-r from-[#0B1437] to-[#082925] text-white p-6 sm:p-8 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-300 mb-1">
            Driver Trip Console
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
            Hi, {user.name}!
          </h1>
          <p className="text-sm text-slate-300 mt-1">
            {assignedBus
              ? `Assigned Bus: ${assignedBus.number} · ${assignedBus.route_name || 'No route assigned'}`
              : 'No bus assigned yet'}
            {tripActive ? ` · Trip #${tripId} (${currentPos ? 'GPS connected' : 'Acquiring GPS…'})` : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Select value={direction} onValueChange={(v) => setDirection(v as 'pickup' | 'drop')}>
            <SelectTrigger className="w-36 rounded-full bg-white/10 border-white/20 text-white text-xs font-bold">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="rounded-2xl bg-white border-slate-200">
              <SelectItem value="pickup">Pickup Order</SelectItem>
              <SelectItem value="drop">Drop (Reverse)</SelectItem>
            </SelectContent>
          </Select>
          {orderedStops.length > 0 && (
            <button
              type="button"
              onClick={openGoogleMapsDirections}
              className="bg-white/10 text-white border border-white/20 hover:bg-white/20 font-bold rounded-full px-4 py-2.5 text-xs transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Directions
            </button>
          )}
          {!tripActive ? (
            <button
              onClick={() => setConfirmStartOpen(true)}
              disabled={actionLoading || busUnavailable}
              className="bg-emerald-400 text-teal-950 font-bold rounded-full px-5 py-2.5 text-xs hover:bg-emerald-300 disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center gap-1.5 cursor-pointer"
              title={busUnavailable ? `Bus is ${assignedBus?.status || 'unassigned'}` : 'Start Trip'}
            >
              <Play className="w-3.5 h-3.5" />
              {busUnavailable ? `Bus ${assignedBus?.status || 'Unassigned'}` : 'Start Trip'}
            </button>
          ) : (
            <button
              onClick={() => setConfirmEndOpen(true)}
              disabled={actionLoading}
              className="bg-white/10 text-white border border-white/20 hover:bg-white/20 font-bold rounded-full px-5 py-2.5 text-xs transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <Square className="w-3.5 h-3.5" />
              End Trip
            </button>
          )}
          <button
            onClick={() => {
              if (!tripId) { toast.error('Start a trip first'); return; }
              setConfirmSosOpen(true);
            }}
            disabled={sosActive}
            className="bg-rose-600 text-white font-bold rounded-full px-5 py-2.5 text-xs hover:bg-rose-700 transition-all flex items-center gap-1.5 cursor-pointer"
          >
            <Shield className="w-3.5 h-3.5" />
            {sosActive ? 'SOS Sent!' : 'Emergency SOS'}
          </button>
        </div>
      </div>

      {busUnavailable && !tripActive && (
        <div className="px-5 py-3 rounded-2xl border bg-amber-50 border-amber-200 text-amber-900 text-sm font-semibold">
          {!assignedBus
            ? 'No bus is assigned to your account yet. Ask an Admin to assign a bus.'
            : `Bus ${assignedBus.number} is currently marked as "${assignedBus.status}". Trips can only be started when the bus status is Active.`}
        </div>
      )}

      {/* Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="Trip Status"
          value={tripActive ? 'Live' : 'Idle'}
          subtitle={tripActive ? `Trip #${tripId}` : 'Not started'}
          variant="primary"
          icon={<Radio className="w-4 h-4 text-[#0B1437]" />}
        />
        <StatCard
          title="Current Speed"
          value={`${speed} km/h`}
          subtitle={currentPos ? `${currentPos.lat.toFixed(4)}, ${currentPos.lng.toFixed(4)}` : 'Acquiring GPS…'}
          variant="accent"
          icon={<Navigation className="w-4 h-4 text-sky-900" />}
        />
        <StatCard
          title="Trip Duration"
          value={formatDuration(tripDuration)}
          subtitle="Elapsed time"
          variant="secondary"
          icon={<Clock className="w-4 h-4 text-indigo-900" />}
        />
        <StatCard
          title="Device Battery"
          value={battery != null ? `${battery}%` : 'N/A'}
          subtitle={`${checkedInCount} on board · ${checkedOutCount} checked out`}
          variant={battery != null && battery <= 20 ? 'danger' : 'muted'}
          icon={<Battery className="w-4 h-4 text-slate-800" />}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Live Map */}
        <div className="lg:col-span-7 bg-white rounded-3xl border border-slate-200/80 shadow-sm p-5 sm:p-6 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">Live Route Map</h2>
              <p className="text-xs text-slate-500">Your current GPS position &amp; stops</p>
            </div>
            <StatusBadge
              status={tripActive && currentPos ? 'connected' : 'inactive'}
              label={tripActive ? (currentPos ? 'GPS Active' : 'Acquiring GPS') : 'Standby'}
            />
          </div>
          <div className="flex-1 min-h-[360px]">
            <BusMap
              buses={tripActive && currentPos ? [{
                id: tripId || 1,
                bus_number: assignedBus?.number || 'My Bus',
                route_name: assignedBus?.route_name || 'Active Route',
                route_color: assignedBus?.route_color || '#f59e0b',
                current_lat: currentPos.lat,
                current_lng: currentPos.lng,
                current_speed: speed,
                tracking_status: 'connected',
                driver_name: user.name,
              }] : []}
              stops={orderedStops}
              height="h-full min-h-[360px]"
            />
          </div>
          {orderedStops.length > 0 && (
            <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center gap-2">
              {orderedStops.map((s: any, idx: number) => (
                <div key={s.id} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-50 border border-slate-200/80 text-xs font-semibold text-slate-700">
                  <span className="w-4 h-4 rounded-full bg-[#0B1437] text-white text-[10px] flex items-center justify-center font-bold">{idx + 1}</span>
                  <MapPin className="w-3 h-3 text-sky-600" />
                  {s.name}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Assigned Bus + QR Code + Boarding List */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-5 sm:p-6">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Bus className="w-4 h-4 text-[#0B1437]" />
                Assigned Bus &amp; Route
              </h2>
              {assignedBus && <StatusBadge status={assignedBus.status || 'active'} />}
            </div>
            {assignedBus ? (
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200/70">
                  <div className="text-slate-400 font-semibold uppercase text-[10px]">Bus Number</div>
                  <div className="font-bold text-slate-900 text-sm mt-0.5">{assignedBus.number}</div>
                </div>
                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200/70">
                  <div className="text-slate-400 font-semibold uppercase text-[10px]">Model &amp; Capacity</div>
                  <div className="font-bold text-slate-900 text-sm mt-0.5">{assignedBus.model || 'Standard'} · {assignedBus.capacity ?? 45}</div>
                </div>
                <div className="col-span-2 p-3 rounded-2xl bg-slate-50 border border-slate-200/70">
                  <div className="text-slate-400 font-semibold uppercase text-[10px]">Assigned Route</div>
                  <div className="font-bold text-slate-900 text-sm mt-0.5">
                    {assignedBus.route_name || 'No route assigned'} ({orderedStops.length} {orderedStops.length === 1 ? 'stop' : 'stops'})
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-sm text-slate-400 py-2">No bus assigned to your account.</p>
            )}
          </div>

          <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-5 sm:p-6 text-center">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <QrCode className="w-4 h-4 text-[#0B1437]" />
                Boarding QR Code
              </h2>
              {tripActive && (
                <span className="text-xs font-semibold text-slate-500 bg-slate-100 px-2.5 py-1 rounded-full">
                  Rotates in {qrExpiresIn}s
                </span>
              )}
            </div>
            {tripActive && qrData ? (
              <div className="inline-block p-4 bg-white rounded-2xl border border-slate-200 shadow-xs">
                <QRCodeSVG value={qrData} size={170} />
              </div>
            ) : (
              <div className="py-10 text-sm text-slate-400">
                Start a trip to generate the rotating boarding QR code.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Student Attendance (Separate Full-Width Section: Checked In vs Checked Out) */}
      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-4 gap-3">
          <div className="flex items-center gap-3 flex-wrap">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Users className="w-4 h-4 text-[#0B1437]" />
              Student Attendance ({attendance.length})
            </h2>
            <div className="flex items-center gap-2 text-xs font-bold">
              <span className="px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                {checkedInCount} Checked In
              </span>
              <span className="px-3 py-1 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                {checkedOutCount} Checked Out
              </span>
            </div>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={attSearch}
              onChange={(e) => setAttSearch(e.target.value)}
              placeholder="Search student name…"
              className="w-full pl-9 pr-3.5 py-2 rounded-full bg-slate-50 border border-slate-200 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#0B1437] focus:bg-white"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Checked In */}
          <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/30 p-4 flex flex-col">
            <div className="text-xs font-bold text-emerald-800 uppercase tracking-wider mb-3 shrink-0">
              Checked In ({checkedInList.length})
            </div>
            <div className="space-y-2 h-72 overflow-y-auto pr-1.5">
              {checkedInList.map((a: any, idx: number) => (
                <div key={a.id} className="flex items-center justify-between p-3 rounded-2xl bg-white border border-emerald-200/70 gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-6 h-6 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 truncate">{a.student_name || 'Student'}</div>
                      <div className="text-[11px] text-slate-500">In: {formatTime12(a.boarding_time)}</div>
                    </div>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                    Checked In
                  </span>
                </div>
              ))}
              {checkedInList.length === 0 && (
                <p className="text-xs text-slate-400 text-center py-8">No students currently on board.</p>
              )}
            </div>
          </div>

          {/* Checked Out */}
          <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 flex flex-col">
            <div className="text-xs font-bold text-slate-600 uppercase tracking-wider mb-3 shrink-0">
              Checked Out ({checkedOutList.length})
            </div>
            <div className="space-y-2 h-72 overflow-y-auto pr-1.5">
              {checkedOutList.map((a: any, idx: number) => (
                <div key={a.id} className="flex items-center justify-between p-3 rounded-2xl bg-white border border-slate-200/70 gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-6 h-6 rounded-full bg-slate-100 text-slate-600 border border-slate-200 text-[10px] font-bold flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 truncate">{a.student_name || 'Student'}</div>
                      <div className="text-[11px] text-slate-500">
                        In: {formatTime12(a.boarding_time)} · Out: {formatTime12(a.checkout_time)}
                      </div>
                    </div>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200 shrink-0">
                    Checked Out
                  </span>
                </div>
              ))}
              {checkedOutList.length === 0 && (
                <p className="text-xs text-slate-400 text-center py-8">No students checked out yet.</p>
              )}
            </div>
          </div>
        </div>
      </div>
      {/* Start Trip Confirmation */}
      <AlertDialog open={confirmStartOpen} onOpenChange={setConfirmStartOpen}>
        <AlertDialogContent className="rounded-3xl bg-white border-slate-200">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-slate-900">Start Trip?</AlertDialogTitle>
            <AlertDialogDescription className="text-slate-500">
              Start a new trip for <strong>{assignedBus?.number || 'your bus'}</strong> ({assignedBus?.route_name || 'Assigned Route'})? Live GPS tracking and QR boarding will begin immediately.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-full border-slate-200">Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={startTrip}
              className="rounded-full bg-[#0B1437] text-white hover:bg-[#111f54]"
            >
              Confirm Start Trip
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* End Trip Confirmation */}
      <AlertDialog open={confirmEndOpen} onOpenChange={setConfirmEndOpen}>
        <AlertDialogContent className="rounded-3xl bg-white border-slate-200">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-slate-900">End Active Trip?</AlertDialogTitle>
            <AlertDialogDescription className="text-slate-500">
              This will mark Trip #{tripId} as completed and stop live GPS tracking.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-full border-slate-200">Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={endTrip}
              className="rounded-full bg-[#0B1437] text-white hover:bg-[#111f54]"
            >
              Confirm End Trip
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Emergency SOS Confirmation */}
      <AlertDialog open={confirmSosOpen} onOpenChange={setConfirmSosOpen}>
        <AlertDialogContent className="rounded-3xl bg-white border-slate-200">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-rose-700">Trigger Emergency SOS?</AlertDialogTitle>
            <AlertDialogDescription className="text-slate-600">
              This will immediately send a critical SOS alert with your live GPS coordinates to the Admin and Transport Head.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-full border-slate-200">Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={triggerSOS}
              className="rounded-full bg-rose-600 text-white hover:bg-rose-700"
            >
              Send SOS Alert
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppShell>
  );
}
