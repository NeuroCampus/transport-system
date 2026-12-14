import { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppShell } from '@/components/common/AppShell';
import { StatCard } from '@/components/common/StatCard';
import { StatusBadge } from '@/components/common/StatusBadge';
import BusMap from '@/components/bus-map';
import { useRealtime } from '@/hooks/use-realtime';
import { QRCodeSVG } from 'qrcode.react';
import {
  Play, Square, Navigation, Battery, Shield, Users, Clock,
  CheckCircle, QrCode, Radio
} from 'lucide-react';
import {
  fetchTrips, fetchRoutesAndStops, postDriverLocation,
  generateQrCode, fetchAttendance, startDriverTrip, endDriverTrip, triggerSosAlert,
} from '@/src/lib/api';
import { useAuth } from '@/src/context/AuthContext';

const GPS_WAYPOINTS = [
  { lat: 12.9340, lng: 77.6230 },
  { lat: 12.9352, lng: 77.6245 },
  { lat: 12.9364, lng: 77.6258 },
  { lat: 12.9378, lng: 77.6280 },
  { lat: 12.9390, lng: 77.6295 },
  { lat: 12.9401, lng: 77.6310 },
  { lat: 12.9415, lng: 77.6322 },
  { lat: 12.9430, lng: 77.6340 },
];

export default function DriverDashboard() {
  const navigate = useNavigate();
  const { user, authLoading } = useAuth();
  const [tripActive, setTripActive] = useState(false);
  const [tripId, setTripId] = useState<number | null>(null);
  const [gpsIndex, setGpsIndex] = useState(0);
  const [currentPos, setCurrentPos] = useState(GPS_WAYPOINTS[0]);
  const [speed, setSpeed] = useState(0);
  const [battery, setBattery] = useState(88);
  const [tripDuration, setTripDuration] = useState(0);
  const [attendance, setAttendance] = useState<any[]>([]);
  const [stops, setStops] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [sosActive, setSosActive] = useState(false);
  const [msg, setMsg] = useState('');
  const [msgType, setMsgType] = useState<'success' | 'error'>('success');
  const [qrData, setQrData] = useState<string | null>(null);
  const [qrExpiresIn, setQrExpiresIn] = useState(120);

  const gpsTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const tripTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const qrTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const qrCountdown = useRef<ReturnType<typeof setInterval> | null>(null);

  const showMsg = (text: string, type: 'success' | 'error' = 'success') => {
    setMsg(text);
    setMsgType(type);
    setTimeout(() => setMsg(''), 4000);
  };

  useEffect(() => {
    if (authLoading) return;
    if (!user) { navigate('/'); return; }
    if (user.role !== 'driver') { navigate('/student'); return; }
  }, [authLoading, user, navigate]);

  useEffect(() => {
    if (!user) return;
    fetchTrips(user, 'active').then(trips => {
      const myTrip = trips.find((t: any) => t.driver_id === user.id && t.status === 'active');
      if (myTrip) { setTripId(myTrip.id); setTripActive(true); }
      setLoading(false);
    });
    fetchRoutesAndStops().then(d => setStops(d.stops || []));
  }, [user]);

  useEffect(() => {
    if (!tripActive || !tripId || !user) return;

    gpsTimer.current = setInterval(() => {
      setGpsIndex(prev => {
        const next = (prev + 1) % GPS_WAYPOINTS.length;
        const pos = GPS_WAYPOINTS[next];
        setCurrentPos(pos);
        const spd = Math.floor(Math.random() * 20) + 25;
        setSpeed(spd);
        setBattery(b => {
          const nextBat = Math.max(10, Math.round(b - Math.random() * 0.3));
          postDriverLocation({
            trip_id: tripId,
            driver_id: user.id,
            lat: pos.lat,
            lng: pos.lng,
            speed: spd,
            battery_level: nextBat,
          }).catch(() => {});
          return nextBat;
        });
        return next;
      });
    }, 5000);

    tripTimer.current = setInterval(() => setTripDuration(d => d + 1), 1000);

    return () => {
      if (gpsTimer.current) clearInterval(gpsTimer.current);
      if (tripTimer.current) clearInterval(tripTimer.current);
    };
  }, [tripActive, tripId, user]);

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

  useRealtime({
    table: 'attendance',
    event: 'INSERT',
    enabled: !!tripId,
    onData: loadAttendance,
  });

  const startTrip = async () => {
    if (!user) return;
    setActionLoading(true);
    try {
      const newTripId = await startDriverTrip(user.id);
      setTripId(newTripId);
      setTripActive(true);
      setGpsIndex(0);
      setCurrentPos(GPS_WAYPOINTS[0]);
      setTripDuration(0);
      setSpeed(0);
      showMsg('Trip started! GPS simulation active.');
    } catch (err: any) {
      showMsg(err?.message || 'Failed to start trip', 'error');
    } finally {
      setActionLoading(false);
    }
  };

  const endTrip = async () => {
    if (!tripId || !user) return;
    setActionLoading(true);
    try {
      await endDriverTrip(tripId, user.id);
      setTripActive(false);
      setTripId(null);
      setSpeed(0);
      setTripDuration(0);
      if (gpsTimer.current) clearInterval(gpsTimer.current);
      if (tripTimer.current) clearInterval(tripTimer.current);
      showMsg('Trip ended successfully.');
    } catch {
      showMsg('Failed to end trip', 'error');
    } finally {
      setActionLoading(false);
    }
  };

  const triggerSOS = async () => {
    if (!tripId || !user) { showMsg('Start a trip first', 'error'); return; }
    setSosActive(true);
    try {
      await triggerSosAlert({
        user,
        trip_id: tripId,
        message: 'Driver triggered SOS. Immediate assistance required.',
        lat: currentPos.lat,
        lng: currentPos.lng,
      });
      showMsg('SOS alert sent to admin!', 'success');
    } catch {
      showMsg('SOS failed', 'error');
    }
    setTimeout(() => setSosActive(false), 5000);
  };

  const formatDuration = (s: number) => {
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    return h > 0 ? `${h}:${m.toString().padStart(2, '0')}:${sec.toString().padStart(2, '0')}` : `${m}:${sec.toString().padStart(2, '0')}`;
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
            {tripActive ? `Active Trip #${tripId} · GPS Waypoint ${gpsIndex + 1}/${GPS_WAYPOINTS.length}` : 'Ready to start your scheduled campus route'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {!tripActive ? (
            <button
              onClick={startTrip}
              disabled={actionLoading}
              className="bg-emerald-400 text-teal-950 font-bold rounded-full px-5 py-2.5 text-xs hover:bg-emerald-300 transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              Start Trip
            </button>
          ) : (
            <button
              onClick={endTrip}
              disabled={actionLoading}
              className="bg-white/10 text-white border border-white/20 hover:bg-white/20 font-bold rounded-full px-5 py-2.5 text-xs transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <Square className="w-3.5 h-3.5" />
              End Trip
            </button>
          )}
          <button
            onClick={triggerSOS}
            disabled={sosActive}
            className="bg-rose-600 text-white font-bold rounded-full px-5 py-2.5 text-xs hover:bg-rose-700 transition-all flex items-center gap-1.5 cursor-pointer"
          >
            <Shield className="w-3.5 h-3.5" />
            {sosActive ? 'SOS Sent!' : 'Emergency SOS'}
          </button>
        </div>
      </div>

      {msg && (
        <div className={`px-5 py-3 rounded-2xl border text-sm font-semibold ${
          msgType === 'error'
            ? 'bg-rose-50 border-rose-200 text-rose-700'
            : 'bg-emerald-50 border-emerald-200 text-emerald-700'
        }`}>
          {msg}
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
          subtitle={`${currentPos.lat.toFixed(4)}, ${currentPos.lng.toFixed(4)}`}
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
          value={`${battery}%`}
          subtitle={`${attendance.length} students boarded`}
          variant={battery <= 20 ? 'danger' : 'muted'}
          icon={<Battery className="w-4 h-4 text-slate-800" />}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Live Map */}
        <div className="lg:col-span-7 bg-white rounded-3xl border border-slate-200/80 shadow-sm p-5 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">Live Route Map</h2>
              <p className="text-xs text-slate-500">Your current GPS position &amp; stops</p>
            </div>
            <StatusBadge status={tripActive ? 'connected' : 'inactive'} label={tripActive ? 'GPS Active' : 'Standby'} />
          </div>
          <BusMap
            buses={tripActive ? [{
              id: tripId || 1,
              bus_number: 'My Bus',
              route_name: 'Active Route',
              route_color: '#f59e0b',
              current_lat: currentPos.lat,
              current_lng: currentPos.lng,
              current_speed: speed,
              tracking_status: 'connected',
              driver_name: user.name,
            }] : []}
            stops={stops}
            height="h-80"
          />
        </div>

        {/* QR Code + Boarding List */}
        <div className="lg:col-span-5 space-y-6">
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

          <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-5 sm:p-6">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Users className="w-4 h-4 text-[#0B1437]" />
                Checked-in Students ({attendance.length})
              </h2>
            </div>
            <div className="space-y-2 max-h-52 overflow-y-auto">
              {attendance.map((a: any) => (
                <div key={a.id} className="flex items-center justify-between p-3 rounded-2xl bg-slate-50 border border-slate-200/70">
                  <div className="flex items-center gap-2.5">
                    <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span className="text-xs font-bold text-slate-900">{a.student_name || 'Student'}</span>
                  </div>
                  <span className="text-[11px] text-slate-500">
                    {new Date(a.boarding_time).toLocaleTimeString()}
                  </span>
                </div>
              ))}
              {attendance.length === 0 && (
                <p className="text-sm text-slate-400 text-center py-6">No students checked in yet.</p>
              )}
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
