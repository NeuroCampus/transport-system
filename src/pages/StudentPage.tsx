import { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppShell } from '@/components/common/AppShell';
import { StatCard } from '@/components/common/StatCard';
import { StatusBadge } from '@/components/common/StatusBadge';
import BusMap from '@/components/bus-map';
import { useMultiRealtime } from '@/hooks/use-realtime';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription,
} from '@/components/ui/dialog';
import {
  Bus, MapPin, Clock, Battery, QrCode, CheckCircle, AlertTriangle, RefreshCw, Navigation, Bell
} from 'lucide-react';
import {
  fetchBuses, fetchRoutesAndStops, fetchAttendance,
  validateQrCode,
} from '@/src/lib/api';
import { useAuth } from '@/src/context/AuthContext';
import { toast } from 'sonner';
import { formatDateTime12 } from '@/lib/utils';

function timeAgo(ts: string | null): string {
  if (!ts) return 'Never';
  const normalized = ts.endsWith('Z') || ts.includes('+') ? ts : `${ts}Z`;
  const ms = new Date(normalized).getTime();
  if (Number.isNaN(ms)) return 'Never';
  const diff = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diff < 60) return `${diff}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  return `${Math.floor(diff / 3600)}h ago`;
}

let studentCache: { buses: any[]; stops: any[]; attendance: any[] } | null = null;

export default function StudentDashboard() {
  const navigate = useNavigate();
  const { user, authLoading } = useAuth();
  const [buses, setBuses] = useState<any[]>(studentCache?.buses ?? []);
  const [stops, setStops] = useState<any[]>(studentCache?.stops ?? []);
  const [attendance, setAttendance] = useState<any[]>(studentCache?.attendance ?? []);
  const [loading, setLoading] = useState(!studentCache);
  const [refreshing, setRefreshing] = useState(false);
  const [focusBusId, setFocusBusId] = useState<number | null>(null);
  const [checkingIn, setCheckingIn] = useState(false);

  const [scannerOpen, setScannerOpen] = useState(false);
  const [scanMode, setScanMode] = useState<'checkin' | 'checkout'>('checkin');
  const [scanning, setScanning] = useState(false);
  const [scanResult, setScanResult] = useState<'success' | 'error' | null>(null);
  const [scanMsg, setScanMsg] = useState('');
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (authLoading) return;
    if (!user) { navigate('/'); return; }
    if (user.role !== 'student' && user.role !== 'parent') { navigate('/admin'); return; }
  }, [authLoading, user, navigate]);

  const fetchData = useCallback(async () => {
    if (!user) return;
    const [busesData, routeData, attData] = await Promise.all([
      fetchBuses(),
      fetchRoutesAndStops(),
      fetchAttendance(user),
    ]);
    studentCache = { buses: busesData, stops: routeData.stops || [], attendance: attData };
    setBuses(busesData);
    setStops(routeData.stops || []);
    setAttendance(attData);
  }, [user]);

  useEffect(() => {
    if (!user) return;
    if (!studentCache) setLoading(true);
    fetchData().finally(() => setLoading(false));
    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission().catch(() => {});
    }
    const interval = setInterval(fetchData, 30_000);
    return () => clearInterval(interval);
  }, [user, fetchData]);

  useMultiRealtime(
    [{ table: 'trips' }, { table: 'locations', event: 'INSERT' }, { table: 'alerts', event: 'INSERT' }],
    (table, payload) => {
      if (!user) return;
      if (table === 'alerts' && payload.new) {
        const alert = payload.new as { title?: string; message?: string; type?: string };
        if (alert.type === 'geofence' || alert.type === 'delay' || alert.type === 'info') {
          const title = alert.title || 'Transit Update';
          const message = (alert.message || '').replace(/\s*\[stop:\d+\]/g, '');
          toast.info(title, { description: message });
          if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
            try { new Notification(title, { body: message }); } catch { /* ignore */ }
          }
        }
      }
      fetchData();
    },
    !!user
  );

  const handleRefresh = async () => {
    setRefreshing(true);
    await fetchData();
    setRefreshing(false);
  };

  const openScanner = (mode: 'checkin' | 'checkout' = 'checkin') => {
    setScanMode(mode);
    setScanResult(null);
    setScanMsg('');
    setScannerOpen(true);
  };

  const closeScanner = () => {
    setScannerOpen(false);
    setScanning(false);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop());
      streamRef.current = null;
    }
    if (scanIntervalRef.current) {
      clearInterval(scanIntervalRef.current);
      scanIntervalRef.current = null;
    }
  };

  const handleQrScanned = async (qrDataStr: string) => {
    setCheckingIn(true);
    const currentMode = scanModeRef.current;
    try {
      const data = await validateQrCode({ qr_data: qrDataStr, action: currentMode });
      setScanResult('success');
      setScanMsg(data.message || (currentMode === 'checkout' ? 'Checked out!' : 'Checked in!'));
      await fetchData();
      setTimeout(() => closeScanner(), 2500);
    } catch (err: any) {
      const msg = err?.message || 'Scan failed. Try again.';
      if (msg.toLowerCase().includes('already checked')) {
        setScanResult('success');
        setScanMsg(msg);
        setTimeout(() => closeScanner(), 2500);
      } else {
        setScanResult('error');
        setScanMsg(msg);
        setTimeout(() => setScanResult(null), 2500);
      }
    }
    setCheckingIn(false);
  };

  useEffect(() => {
    if (!scannerOpen) return;
    let active = true;
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: 'environment' } })
      .then(stream => {
        if (!active) { stream.getTracks().forEach(t => t.stop()); return; }
        streamRef.current = stream;
        if (videoRef.current) videoRef.current.srcObject = stream;
        setScanning(true);
        scanIntervalRef.current = setInterval(async () => {
          if (!videoRef.current || !canvasRef.current || scanResult === 'success') return;
          const video = videoRef.current;
          if (video.readyState < video.HAVE_ENOUGH_DATA) return;
          const canvas = canvasRef.current;
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
          const ctx = canvas.getContext('2d');
          if (!ctx) return;
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const jsQR = (await import('jsqr')).default;
          const code = jsQR(imageData.data, imageData.width, imageData.height);
          if (code?.data) {
            if (scanIntervalRef.current) { clearInterval(scanIntervalRef.current); scanIntervalRef.current = null; }
            if (streamRef.current) { streamRef.current.getTracks().forEach(t => t.stop()); streamRef.current = null; }
            await handleQrScanned(code.data);
          }
        }, 350);
      })
      .catch(() => {
        setScanResult('error');
        setScanMsg('Camera access denied. Please allow camera permissions and try again.');
      });
    return () => {
      active = false;
      if (streamRef.current) { streamRef.current.getTracks().forEach(t => t.stop()); streamRef.current = null; }
      if (scanIntervalRef.current) { clearInterval(scanIntervalRef.current); scanIntervalRef.current = null; }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scannerOpen]);

  const scanModeRef = useRef(scanMode);
  scanModeRef.current = scanMode;

  if (authLoading || loading || !user) {
    return (
      <div className="min-h-screen bg-[#f0f4f8] flex items-center justify-center">
        <div className="w-10 h-10 border-2 border-slate-200 border-t-[#0B1437] rounded-full animate-spin" />
      </div>
    );
  }

  const assignedBuses = user.route_id ? buses.filter(b => b.route_id === user.route_id) : buses;
  const assignedStops = user.route_id ? stops.filter(s => s.route_id === user.route_id) : stops;
  const activeBuses = assignedBuses.filter(b => b.active_trip_id);
  const myBus = activeBuses[0] ?? assignedBuses[0];
  const isReadOnly = Boolean(user.isParentReadOnly);

  return (
    <AppShell user={user}>
      {isReadOnly && (
        <div className="rounded-2xl bg-indigo-50 border border-indigo-200 px-4 py-3 flex items-center justify-between gap-3 text-xs text-indigo-900">
          <div>
            <span className="font-bold">Parent Read-Only View</span>
            <span className="text-indigo-700 ml-2">
              Signed in via {user.linkedParentEmail || 'linked parent email'} · Viewing {user.name}&apos;s live bus &amp; attendance (check-in/out and edits disabled).
            </span>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-indigo-100 text-indigo-800 font-bold shrink-0">Read Only</span>
        </div>
      )}
      {/* Hero Banner */}
      <div className="rounded-3xl bg-gradient-to-r from-[#0B1437] to-[#082925] text-white p-6 sm:p-8 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-300 mb-1">
            {isReadOnly ? 'Student Transit · Parent View' : 'Student Transit Dashboard'}
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
            {isReadOnly ? `${user.name}'s Transit` : `Hi, ${user.name}!`}
          </h1>
          <p className="text-sm text-slate-300 mt-1">
            {activeBuses.length} active bus{activeBuses.length === 1 ? '' : 'es'} currently live on campus routes
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {!isReadOnly && (
            <button
              onClick={() => openScanner('checkin')}
              className="bg-emerald-400 text-teal-950 font-bold rounded-full px-5 py-2.5 text-xs hover:bg-emerald-300 transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <QrCode className="w-4 h-4" />
              Scan Boarding QR
            </button>
          )}
          <button
            onClick={handleRefresh}
            disabled={refreshing}
            className="bg-white/10 text-white border border-white/20 hover:bg-white/20 rounded-full px-4 py-2.5 text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="Active Buses"
          value={activeBuses.length}
          subtitle={user.route_id ? `${assignedBuses.length} bus on your route` : `${buses.length} total fleet buses`}
          variant="primary"
          icon={<Bus className="w-4 h-4 text-[#0B1437]" />}
        />
        <StatCard
          title="My Route Bus"
          value={myBus?.number || 'Standby'}
          subtitle={myBus?.route_name || 'No active trip'}
          variant="accent"
          icon={<Navigation className="w-4 h-4 text-sky-900" />}
        />
        <StatCard
          title="My Boardings"
          value={attendance.length}
          subtitle="Recorded check-ins"
          variant="secondary"
          icon={<CheckCircle className="w-4 h-4 text-indigo-900" />}
        />
        <StatCard
          title="Route Stops"
          value={assignedStops.length}
          subtitle="Mapped pickup points"
          variant="muted"
          icon={<MapPin className="w-4 h-4 text-slate-800" />}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Live Map */}
        <div className="lg:col-span-7 bg-white rounded-3xl border border-slate-200/80 shadow-sm p-5 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">Live Bus Tracker</h2>
              <p className="text-xs text-slate-500">Click any bus on the map or list to inspect telemetry</p>
            </div>
            <StatusBadge status={activeBuses.length > 0 ? 'active' : 'inactive'} label={`${activeBuses.length} Live`} />
          </div>
          <BusMap
            key={user.route_id ?? 'all'}
            buses={assignedBuses.map(b => ({
              id: b.id,
              bus_number: b.number,
              route_name: b.route_name || 'Route',
              route_color: b.route_color || '#f59e0b',
              current_lat: b.current_lat,
              current_lng: b.current_lng,
              current_speed: b.current_speed ?? 0,
              tracking_status: b.tracking_status || 'disconnected',
              driver_name: b.driver_name || 'N/A',
              battery_level: b.battery_level,
              last_seen: b.last_seen,
            }))}
            stops={assignedStops}
            focusBusId={focusBusId}
            height="h-80"
          />
        </div>

        {/* Active Buses + Boarding History */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-5 sm:p-6">
            <h2 className="text-base font-bold text-slate-900 mb-3">Active Buses</h2>
            <div className="space-y-3 max-h-60 overflow-y-auto">
              {activeBuses.map(b => {
                const tripAtt = attendance.find((a: any) => a.trip_id === b.active_trip_id);
                const isCheckedIn = Boolean(tripAtt && !tripAtt.checkout_time);
                const isCheckedOut = Boolean(tripAtt && tripAtt.checkout_time);

                return (
                  <div
                    key={b.id}
                    onClick={() => setFocusBusId(b.id)}
                    className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 hover:border-[#0B1437]/40 transition-all cursor-pointer flex items-center justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-sm text-slate-900">{b.number}</span>
                        <StatusBadge status={b.tracking_status || 'connected'} />
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">{b.route_name} · {b.current_speed ?? 0} km/h</div>
                      <div className="text-[11px] text-slate-400 flex items-center gap-2 mt-1">
                        <span className="flex items-center gap-1"><Clock className="w-3 h-3" /> {timeAgo(b.last_seen)}</span>
                        <span className="flex items-center gap-1"><Battery className="w-3 h-3" /> {b.battery_level ?? 100}%</span>
                      </div>
                    </div>

                    {isCheckedOut ? (
                      <span className="px-3 py-1.5 rounded-full text-xs font-bold bg-slate-100 text-slate-600 border border-slate-200 shrink-0">
                        Checked Out ✓
                      </span>
                    ) : isCheckedIn ? (
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          Checked In ✓
                        </span>
                        {!isReadOnly && (
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); openScanner('checkout'); }}
                            disabled={checkingIn}
                            className="bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 font-bold rounded-full px-3 py-1.5 text-xs shrink-0 cursor-pointer"
                          >
                            Check Out
                          </button>
                        )}
                      </div>
                    ) : !isReadOnly ? (
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); openScanner('checkin'); }}
                        disabled={checkingIn}
                        className="bg-[#0B1437] text-white font-bold rounded-full px-3.5 py-1.5 text-xs hover:bg-[#111f54] shrink-0 cursor-pointer"
                      >
                        Check In
                      </button>
                    ) : (
                      <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-500 border border-slate-200 shrink-0">
                        Not Boarded
                      </span>
                    )}
                  </div>
                );
              })}
              {activeBuses.length === 0 && (
                <p className="text-sm text-slate-400 text-center py-6">No active buses right now.</p>
              )}
            </div>
          </div>

          <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-5 sm:p-6">
            <h2 className="text-base font-bold text-slate-900 mb-3">My Boarding History</h2>
            <div className="space-y-2.5 max-h-48 overflow-y-auto">
              {attendance.map((a: any) => (
                <div key={a.id} className="flex items-center justify-between p-3 rounded-2xl bg-slate-50 border border-slate-200/70">
                  <div className="flex items-center gap-2.5">
                    <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
                    <div>
                      <div className="text-xs font-bold text-slate-900">{a.bus_number || 'Campus Bus'}</div>
                      <div className="text-[11px] text-slate-500">{a.route_name || 'Route'}</div>
                    </div>
                  </div>
                  <div className="text-right">
                    <span className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded-full border mb-0.5 ${
                      a.checkout_time
                        ? 'bg-slate-100 text-slate-600 border-slate-200'
                        : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    }`}>
                      {a.checkout_time ? 'Checked Out' : 'Checked In'}
                    </span>
                    <div className="text-[11px] text-slate-500">
                      {formatDateTime12(a.boarding_time)}
                    </div>
                  </div>
                </div>
              ))}
              {attendance.length === 0 && (
                <p className="text-sm text-slate-400 text-center py-4">No boarding records yet.</p>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Radix Dialog QR Scanner */}
      <Dialog open={scannerOpen} onOpenChange={(open) => { if (!open) closeScanner(); }}>
        <DialogContent className="rounded-3xl bg-white border-slate-200 sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-slate-900">
              {scanMode === 'checkout' ? 'Scan Driver QR to Check Out' : 'Scan Driver QR to Check In'}
            </DialogTitle>
            <DialogDescription className="text-slate-500">
              Point your camera at the bus driver&apos;s boarding QR code to {scanMode === 'checkout' ? 'check out' : 'check in'}.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="relative aspect-square rounded-2xl overflow-hidden bg-slate-900 flex items-center justify-center">
              <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
              <canvas ref={canvasRef} className="hidden" />
              {!scanning && !scanResult && (
                <div className="absolute inset-0 flex items-center justify-center text-white text-xs">
                  Starting camera…
                </div>
              )}
            </div>

            {scanResult && (
              <div className={`p-4 rounded-2xl border flex items-center gap-2.5 text-sm font-semibold ${
                scanResult === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  : 'bg-rose-50 border-rose-200 text-rose-700'
              }`}>
                {scanResult === 'success' ? <CheckCircle className="w-5 h-5 shrink-0" /> : <AlertTriangle className="w-5 h-5 shrink-0" />}
                <span>{scanMsg}</span>
              </div>
            )}

            <button
              onClick={closeScanner}
              className="w-full py-2.5 rounded-full bg-slate-100 text-slate-700 font-bold text-sm hover:bg-slate-200 transition-colors"
            >
              Close Scanner
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
