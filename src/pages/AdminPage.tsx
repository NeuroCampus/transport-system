import { useState, useEffect, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AppShell } from '@/components/common/AppShell';
import { StatCard } from '@/components/common/StatCard';
import { StatusBadge } from '@/components/common/StatusBadge';
import BusMap from '@/components/bus-map';
import { useMultiRealtime } from '@/hooks/use-realtime';
import { AreaChart, Area, BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import {
  Bus, Users, MapPin, Bell, CheckCircle, XCircle,
  Shield, BatteryLow, Clock, RefreshCw, Download, Navigation
} from 'lucide-react';
import {
  fetchAdminStats, fetchBuses, fetchRoutesAndStops,
  fetchAlerts, fetchAttendance, markAlertRead as apiMarkAlertRead,
} from '@/src/lib/api';
import { useAuth } from '@/src/context/AuthContext';

let adminCache: {
  stats: any;
  buses: any[];
  stops: any[];
  alerts: any[];
  attendance: any[];
} | null = null;

const MOCK_CHART_DATA = [
  { time: '6AM', students: 12, trips: 1 },
  { time: '7AM', students: 38, trips: 3 },
  { time: '8AM', students: 82, trips: 3 },
  { time: '9AM', students: 45, trips: 2 },
  { time: '10AM', students: 18, trips: 1 },
  { time: '11AM', students: 8, trips: 1 },
  { time: '12PM', students: 22, trips: 2 },
  { time: '1PM', students: 55, trips: 3 },
  { time: '2PM', students: 40, trips: 2 },
  { time: '3PM', students: 28, trips: 2 },
  { time: '4PM', students: 65, trips: 3 },
  { time: '5PM', students: 90, trips: 3 },
];

const ALERT_ICON: Record<string, any> = {
  sos_driver: Shield, sos_student: Shield, device_failure: XCircle,
  low_battery: BatteryLow, delay: Clock, geofence: MapPin, info: Bell,
};

type Tab = 'overview' | 'fleet' | 'alerts' | 'attendance';

function timeAgo(ts: string | null): string {
  if (!ts) return 'Never';
  const diff = Math.floor((Date.now() - new Date(ts + (ts.endsWith('Z') ? '' : 'Z')).getTime()) / 1000);
  if (diff < 60) return `${diff}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  return `${Math.floor(diff / 3600)}h ago`;
}

export default function AdminDashboard() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = (searchParams.get('tab') as Tab) || 'overview';
  const tab: Tab = ['overview', 'fleet', 'alerts', 'attendance'].includes(tabParam) ? tabParam : 'overview';

  const { user, authLoading } = useAuth();
  const [stats, setStats] = useState<any>(adminCache?.stats ?? null);
  const [buses, setBuses] = useState<any[]>(adminCache?.buses ?? []);
  const [stops, setStops] = useState<any[]>(adminCache?.stops ?? []);
  const [alerts, setAlerts] = useState<any[]>(adminCache?.alerts ?? []);
  const [attendance, setAttendance] = useState<any[]>(adminCache?.attendance ?? []);
  const [loading, setLoading] = useState(!adminCache);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    if (authLoading) return;
    if (!user) { navigate('/'); return; }
    if (user.role === 'student') { navigate('/student'); return; }
    if (user.role === 'driver') { navigate('/driver'); return; }
    if (user.role === 'parent') { navigate('/parent'); return; }
  }, [authLoading, user, navigate]);

  const fetchAll = useCallback(async () => {
    if (!user) return;
    const [statsData, busesData, routeData, alertsData, attData] = await Promise.all([
      fetchAdminStats(),
      fetchBuses(),
      fetchRoutesAndStops(),
      fetchAlerts(),
      fetchAttendance(user),
    ]);
    adminCache = {
      stats: statsData,
      buses: busesData,
      stops: routeData.stops || [],
      alerts: alertsData,
      attendance: attData,
    };
    setStats(statsData);
    setBuses(busesData);
    setStops(routeData.stops || []);
    setAlerts(alertsData);
    setAttendance(attData);
  }, [user]);

  useEffect(() => {
    if (!user) return;
    if (!adminCache) setLoading(true);
    fetchAll().finally(() => setLoading(false));
    const i = setInterval(fetchAll, 30_000);
    return () => clearInterval(i);
  }, [user, fetchAll]);

  useMultiRealtime(
    [{ table: 'trips' }, { table: 'locations', event: 'INSERT' }, { table: 'alerts', event: 'INSERT' }, { table: 'attendance', event: 'INSERT' }],
    () => { if (user) fetchAll(); },
    !!user
  );

  const markAlertRead = async (id: number) => {
    await apiMarkAlertRead(id);
    setAlerts(prev => prev.map(a => a.id === id ? { ...a, is_read: true } : a));
    if (stats) setStats((prev: any) => prev ? { ...prev, unreadAlerts: Math.max(0, prev.unreadAlerts - 1) } : prev);
  };

  const exportAttendanceCsv = () => {
    const header = ['Student', 'Bus', 'Route', 'Stop', 'Boarding Time'];
    const rows = attendance.map((r: any) => [
      r.student_name ?? '', r.bus_number ?? '', r.route_name ?? '', r.stop_name ?? '', r.boarding_time ?? '',
    ]);
    const csv = [header, ...rows].map(row => row.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `attendance-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    await fetchAll();
    setRefreshing(false);
  };

  if (authLoading || !user || loading) {
    return (
      <div className="min-h-screen bg-[#f0f4f8] flex items-center justify-center">
        <div className="w-10 h-10 border-2 border-slate-200 border-t-[#0B1437] rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <AppShell user={user} unreadAlerts={stats?.unreadAlerts ?? 0}>
      {/* Hero Banner */}
      <div className="rounded-3xl bg-gradient-to-r from-[#0B1437] to-[#082925] text-white p-6 sm:p-8 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-300 mb-1">
            Fleet Operations &amp; Telemetry
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
            Welcome back, {user.name}!
          </h1>
          <p className="text-sm text-slate-300 mt-1">
            {stats?.activeBuses ?? 0} of {stats?.totalBuses ?? 0} buses currently active across {stats?.totalRoutes ?? 0} campus routes
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => setSearchParams({ tab: 'alerts' })}
            className="bg-white/10 text-white border border-white/20 hover:bg-white/20 rounded-full px-4 py-2 text-xs font-bold transition-all cursor-pointer"
          >
            Alerts ({stats?.unreadAlerts ?? 0})
          </button>
          <button
            onClick={handleRefresh}
            disabled={refreshing}
            className="bg-emerald-400 text-teal-950 font-bold rounded-full px-5 py-2 text-xs hover:bg-emerald-300 transition-all flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh Live
          </button>
        </div>
      </div>

      {/* KPI Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="Active Buses"
          value={`${stats?.activeBuses ?? 0} / ${stats?.totalBuses ?? 0}`}
          subtitle={`${stats?.totalDrivers ?? 0} drivers assigned`}
          variant="primary"
          icon={<Bus className="w-4 h-4 text-[#0B1437]" />}
        />
        <StatCard
          title="Today's Boardings"
          value={stats?.todayAttendance ?? 0}
          subtitle={`${stats?.totalStudents ?? 0} registered students`}
          variant="secondary"
          icon={<Users className="w-4 h-4 text-indigo-900" />}
        />
        <StatCard
          title="Active Routes"
          value={stats?.totalRoutes ?? 0}
          subtitle={`${stops.length} mapped bus stops`}
          variant="accent"
          icon={<Navigation className="w-4 h-4 text-sky-900" />}
        />
        <StatCard
          title="Unread Alerts"
          value={stats?.unreadAlerts ?? 0}
          subtitle={`${stats?.criticalAlerts ?? 0} critical SOS / battery`}
          variant={stats?.criticalAlerts > 0 ? 'danger' : 'muted'}
          icon={<Bell className="w-4 h-4 text-slate-800" />}
        />
      </div>

      {/* Overview */}
      {tab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 bg-white rounded-3xl border border-slate-200/80 shadow-sm p-5 sm:p-6">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="text-base font-bold text-slate-900">Live Fleet Map</h2>
                  <p className="text-xs text-slate-500">Real-time bus coordinates &amp; route stops</p>
                </div>
                <StatusBadge status="active" label={`${buses.filter(b => b.tracking_status === 'connected').length} Live`} />
              </div>
              <BusMap
                buses={buses.map(b => ({
                  id: b.id,
                  bus_number: b.number,
                  route_name: b.route_name || 'Unassigned',
                  route_color: b.route_color || '#f59e0b',
                  current_lat: b.current_lat,
                  current_lng: b.current_lng,
                  current_speed: b.current_speed ?? 0,
                  tracking_status: b.tracking_status || 'disconnected',
                  driver_name: b.driver_name || 'N/A',
                  battery_level: b.battery_level,
                  last_seen: b.last_seen,
                }))}
                stops={stops}
                height="h-80"
              />
            </div>

            <div className="lg:col-span-5 bg-white rounded-3xl border border-slate-200/80 shadow-sm p-5 sm:p-6 flex flex-col">
              <div className="mb-4">
                <h2 className="text-base font-bold text-slate-900">Hourly Ridership Trend</h2>
                <p className="text-xs text-slate-500">Student boarding distribution across campus hours</p>
              </div>
              <div className="flex-1 min-h-[260px]">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={MOCK_CHART_DATA}>
                    <defs>
                      <linearGradient id="hmsBlueGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#0B1437" stopOpacity={0.25} />
                        <stop offset="95%" stopColor="#0B1437" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="time" tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <Tooltip contentStyle={{ borderRadius: '16px', border: '1px solid #e2e8f0', backgroundColor: '#fff' }} />
                    <Area type="monotone" dataKey="students" stroke="#0B1437" strokeWidth={2.5} fill="url(#hmsBlueGrad)" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 bg-white rounded-3xl border border-slate-200/80 shadow-sm p-5 sm:p-6">
              <div className="mb-4">
                <h2 className="text-base font-bold text-slate-900">Trips Per Hour</h2>
                <p className="text-xs text-slate-500">Scheduled &amp; active campus dispatches</p>
              </div>
              <div className="h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={MOCK_CHART_DATA}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="time" tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <Tooltip contentStyle={{ borderRadius: '16px', border: '1px solid #e2e8f0', backgroundColor: '#fff' }} />
                    <Bar dataKey="trips" fill="#0D9488" radius={[8, 8, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="lg:col-span-7 bg-white rounded-3xl border border-slate-200/80 shadow-sm p-5 sm:p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-base font-bold text-slate-900">Recent Trips</h2>
                <button
                  onClick={() => setSearchParams({ tab: 'fleet' })}
                  className="text-xs font-bold text-[#0B1437] hover:underline"
                >
                  View Full Fleet →
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200/80 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">
                      <th className="py-2.5 pr-4">Bus</th>
                      <th className="py-2.5 pr-4">Driver</th>
                      <th className="py-2.5 pr-4">Route</th>
                      <th className="py-2.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(stats?.recentTrips || []).map((t: any) => (
                      <tr key={t.id} className="hover:bg-slate-50/80">
                        <td className="py-3 pr-4 font-bold text-slate-900">{t.bus_number || '—'}</td>
                        <td className="py-3 pr-4 text-slate-600">{t.driver_name || '—'}</td>
                        <td className="py-3 pr-4 text-slate-600">{t.route_name || '—'}</td>
                        <td className="py-3"><StatusBadge status={t.status || 'active'} /></td>
                      </tr>
                    ))}
                    {(!stats?.recentTrips || stats.recentTrips.length === 0) && (
                      <tr>
                        <td colSpan={4} className="py-8 text-center text-slate-400 text-sm">No trips recorded yet.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Fleet Tab */}
      {tab === 'fleet' && (
        <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200/80 flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">Fleet Directory ({buses.length})</h2>
              <p className="text-xs text-slate-500">Live bus assignments, driver telemetry, and battery health</p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200/80 bg-slate-50/70 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  <th className="px-6 py-3">Bus</th>
                  <th className="px-6 py-3">Driver</th>
                  <th className="px-6 py-3">Route</th>
                  <th className="px-6 py-3">Tracking</th>
                  <th className="px-6 py-3">Speed</th>
                  <th className="px-6 py-3">Battery</th>
                  <th className="px-6 py-3">Last Seen</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {buses.map(b => (
                  <tr key={b.id} className="hover:bg-slate-50/80">
                    <td className="px-6 py-3.5 font-bold text-slate-900">{b.number}</td>
                    <td className="px-6 py-3.5 text-slate-600">{b.driver_name || 'Unassigned'}</td>
                    <td className="px-6 py-3.5 text-slate-600">{b.route_name || 'Unassigned'}</td>
                    <td className="px-6 py-3.5"><StatusBadge status={b.tracking_status || 'inactive'} /></td>
                    <td className="px-6 py-3.5 text-slate-700 font-medium">{b.current_speed != null ? `${b.current_speed} km/h` : '—'}</td>
                    <td className="px-6 py-3.5 text-slate-700 font-medium">{b.battery_level != null ? `${b.battery_level}%` : '—'}</td>
                    <td className="px-6 py-3.5 text-slate-500 text-xs">{timeAgo(b.last_seen)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Alerts Tab */}
      {tab === 'alerts' && (
        <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">Alerts &amp; SOS Feed ({alerts.length})</h2>
              <p className="text-xs text-slate-500">Emergency SOS, low battery, and trip notifications</p>
            </div>
          </div>
          <div className="space-y-3">
            {alerts.map(a => {
              const Icon = ALERT_ICON[a.type] || Bell;
              return (
                <div
                  key={a.id}
                  className={`p-4 rounded-2xl border flex items-start justify-between gap-4 ${
                    a.severity === 'critical'
                      ? 'bg-rose-50/70 border-rose-200'
                      : a.severity === 'warning'
                      ? 'bg-amber-50/70 border-amber-200'
                      : 'bg-slate-50 border-slate-200/80'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-2xl bg-white border border-slate-200/80 flex items-center justify-center shrink-0">
                      <Icon className="w-4 h-4 text-slate-700" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-sm text-slate-900">{a.title}</span>
                        <StatusBadge status={a.severity || 'info'} />
                        {a.bus_number && (
                          <span className="text-xs font-semibold text-slate-500">· {a.bus_number}</span>
                        )}
                      </div>
                      <p className="text-sm text-slate-600 mt-0.5">{a.message}</p>
                      <p className="text-xs text-slate-400 mt-1">{timeAgo(a.created_at)}</p>
                    </div>
                  </div>
                  {!a.is_read && (
                    <button
                      onClick={() => markAlertRead(a.id)}
                      className="shrink-0 bg-white text-slate-700 border border-slate-200 hover:bg-slate-100 rounded-full px-3 py-1.5 text-xs font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <CheckCircle className="w-3.5 h-3.5 text-emerald-600" />
                      Mark Read
                    </button>
                  )}
                </div>
              );
            })}
            {alerts.length === 0 && (
              <div className="py-12 text-center text-slate-400 text-sm">No alerts recorded.</div>
            )}
          </div>
        </div>
      )}

      {/* Attendance Tab */}
      {tab === 'attendance' && (
        <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200/80 flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">All Boarding Records ({attendance.length})</h2>
              <p className="text-xs text-slate-500">Last 100 QR and manual student check-ins</p>
            </div>
            <button
              type="button"
              onClick={exportAttendanceCsv}
              className="bg-[#0B1437] text-white font-bold rounded-full px-4 py-2 text-xs hover:bg-[#111f54] flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200/80 bg-slate-50/70 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  {['Student', 'Bus', 'Route', 'Stop', 'Time'].map(h => (
                    <th key={h} className="px-6 py-3">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {attendance.map((r: any) => (
                  <tr key={r.id} className="hover:bg-slate-50/80">
                    <td className="px-6 py-3.5 font-semibold text-slate-900">{r.student_name || '—'}</td>
                    <td className="px-6 py-3.5 text-slate-600">{r.bus_number || '—'}</td>
                    <td className="px-6 py-3.5 text-slate-600">{r.route_name || '—'}</td>
                    <td className="px-6 py-3.5 text-slate-600">{r.stop_name || 'QR Scan'}</td>
                    <td className="px-6 py-3.5 text-slate-500 text-xs">{new Date(r.boarding_time).toLocaleString()}</td>
                  </tr>
                ))}
                {attendance.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-6 py-10 text-center text-slate-400">No attendance records yet.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </AppShell>
  );
}
