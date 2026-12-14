import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppShell } from '@/components/common/AppShell';
import { StatCard } from '@/components/common/StatCard';
import { StatusBadge } from '@/components/common/StatusBadge';
import BusMap from '@/components/bus-map';
import { useMultiRealtime } from '@/hooks/use-realtime';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import {
  Bus, MapPin, Clock, Users, CheckCircle, Bell, BatteryLow,
  Navigation, RefreshCw, XCircle, Shield
} from 'lucide-react';
import { fetchParentDashboard } from '@/src/lib/api';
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

const ALERT_ICON: Record<string, any> = {
  sos_driver: Shield, sos_student: Shield, device_failure: XCircle,
  low_battery: BatteryLow, delay: Clock, geofence: MapPin, info: Bell,
};

let parentCache: { students: any[]; buses: any[]; stops: any[]; attendance: any[]; alerts: any[] } | null = null;

export default function ParentDashboard() {
  const navigate = useNavigate();
  const { user, authLoading } = useAuth();
  const [data, setData] = useState<{
    students: any[]; buses: any[]; stops: any[]; attendance: any[]; alerts: any[];
  }>(parentCache ?? { students: [], buses: [], stops: [], attendance: [], alerts: [] });
  const [loading, setLoading] = useState(!parentCache);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedStudent, setSelectedStudent] = useState<string | null>(null);

  useEffect(() => {
    if (authLoading) return;
    if (!user) { navigate('/'); return; }
    if (user.role !== 'parent') {
      if (user.role === 'admin' || user.role === 'transport_head') navigate('/admin', { replace: true });
      else if (user.role === 'driver') navigate('/driver', { replace: true });
      else navigate('/student', { replace: true });
    }
  }, [authLoading, user, navigate]);

  const fetchData = useCallback(async () => {
    if (!user) return;
    const d = await fetchParentDashboard(user.id);
    parentCache = d;
    setData(d);
    if (!selectedStudent && d.students.length > 0) {
      setSelectedStudent(d.students[0]?.id ?? null);
    }
  }, [user, selectedStudent]);

  useEffect(() => {
    if (!user) return;
    if (!parentCache) setLoading(true);
    fetchData().finally(() => setLoading(false));
    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission().catch(() => {});
    }
    const interval = setInterval(fetchData, 30_000);
    return () => clearInterval(interval);
  }, [user, fetchData]);

  useMultiRealtime(
    [{ table: 'trips' }, { table: 'locations', event: 'INSERT' }, { table: 'attendance', event: 'INSERT' }, { table: 'alerts', event: 'INSERT' }],
    (table, payload) => {
      if (!user) return;
      if (table === 'alerts' && payload.new) {
        const alert = payload.new as { title?: string; message?: string; type?: string };
        if (alert.type === 'geofence' || alert.type === 'delay' || alert.type === 'info') {
          const title = alert.title || 'Transit Alert';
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

  if (authLoading || loading || !user) {
    return (
      <div className="min-h-screen bg-[#f0f4f8] flex items-center justify-center">
        <div className="w-10 h-10 border-2 border-slate-200 border-t-[#0B1437] rounded-full animate-spin" />
      </div>
    );
  }

  const currentStudent = data.students.find((s: any) => s.id === selectedStudent) ?? data.students[0];
  const studentRouteId = currentStudent?.route_id;
  const studentBus = data.buses.find((b: any) => b.route_id === studentRouteId);
  const studentAttendance = data.attendance.filter((a: any) => a.student_id === currentStudent?.id);
  const visibleStops = data.stops.filter((s: any) => s.route_id === studentRouteId);

  return (
    <AppShell user={user} unreadAlerts={data.alerts.length}>
      {/* Hero Banner */}
      <div className="rounded-3xl bg-gradient-to-r from-[#0B1437] to-[#082925] text-white p-6 sm:p-8 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-300 mb-1">
            Parent Transit Portal
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
            Hi, {user.name}!
          </h1>
          <p className="text-sm text-slate-300 mt-1">
            {currentStudent ? `Tracking ${currentStudent.name}'s assigned campus bus` : 'No linked student yet — link from the student profile'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {data.students.length > 1 && (
            <Select value={selectedStudent ?? ''} onValueChange={setSelectedStudent}>
              <SelectTrigger className="w-48 rounded-full bg-white/10 border-white/20 text-white text-xs font-semibold">
                <SelectValue placeholder="Select Student" />
              </SelectTrigger>
              <SelectContent className="rounded-2xl bg-white border-slate-200">
                {data.students.map((s: any) => (
                  <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <button
            onClick={handleRefresh}
            disabled={refreshing}
            className="bg-emerald-400 text-teal-950 font-bold rounded-full px-5 py-2 text-xs hover:bg-emerald-300 transition-all flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="Assigned Bus"
          value={studentBus?.bus_number || 'Inactive'}
          subtitle={studentBus?.route_name || 'No active trip'}
          variant="primary"
          icon={<Bus className="w-4 h-4 text-[#0B1437]" />}
        />
        <StatCard
          title="Live Speed"
          value={studentBus ? `${studentBus.current_speed ?? 0} km/h` : '—'}
          subtitle={studentBus ? `Updated ${timeAgo(studentBus.last_seen)}` : 'Waiting for trip'}
          variant="accent"
          icon={<Navigation className="w-4 h-4 text-sky-900" />}
        />
        <StatCard
          title="Recent Boardings"
          value={studentAttendance.length}
          subtitle={studentAttendance[0] ? `Last: ${formatDateTime12(studentAttendance[0].boarding_time)}` : 'No rides yet'}
          variant="secondary"
          icon={<Users className="w-4 h-4 text-indigo-900" />}
        />
        <StatCard
          title="Route Alerts"
          value={data.alerts.length}
          subtitle="Active safety notices"
          variant={data.alerts.length > 0 ? 'danger' : 'muted'}
          icon={<Bell className="w-4 h-4 text-slate-800" />}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Live Map */}
        <div className="lg:col-span-7 bg-white rounded-3xl border border-slate-200/80 shadow-sm p-5 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">Live Bus Location</h2>
              <p className="text-xs text-slate-500">Real-time route map for {currentStudent?.name || 'your student'}</p>
            </div>
            {studentBus && <StatusBadge status={studentBus.tracking_status || 'connected'} />}
          </div>
          <BusMap buses={studentBus ? [studentBus] : []} stops={visibleStops} height="h-80" />
        </div>

        {/* Recent Boardings & Alerts */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-5 sm:p-6">
            <h2 className="text-base font-bold text-slate-900 mb-3">Recent Boarding History</h2>
            <div className="space-y-2.5 max-h-56 overflow-y-auto">
              {studentAttendance.map((a: any) => (
                <div key={a.id} className="flex items-center justify-between p-3 rounded-2xl bg-slate-50 border border-slate-200/70">
                  <div className="flex items-center gap-2.5">
                    <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
                    <div>
                      <div className="text-xs font-bold text-slate-900">{a.bus_number || 'Campus Bus'}</div>
                      <div className="text-[11px] text-slate-500">{a.route_name || 'Route'}</div>
                    </div>
                  </div>
                  <span className="text-[11px] font-medium text-slate-500">
                    {formatDateTime12(a.boarding_time)}
                  </span>
                </div>
              ))}
              {studentAttendance.length === 0 && (
                <p className="text-sm text-slate-400 text-center py-6">No boarding records yet.</p>
              )}
            </div>
          </div>

          <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-5 sm:p-6">
            <h2 className="text-base font-bold text-slate-900 mb-3">Safety Alerts</h2>
            <div className="space-y-2.5 max-h-48 overflow-y-auto">
              {data.alerts.map((a: any) => {
                const Icon = ALERT_ICON[a.type] || Bell;
                return (
                  <div key={a.id} className="p-3 rounded-2xl bg-rose-50/60 border border-rose-200/80 flex items-start gap-2.5">
                    <Icon className="w-4 h-4 text-rose-600 mt-0.5 shrink-0" />
                    <div>
                      <div className="text-xs font-bold text-slate-900">{a.title}</div>
                      <div className="text-xs text-slate-600">{a.message}</div>
                    </div>
                  </div>
                );
              })}
              {data.alerts.length === 0 && (
                <p className="text-sm text-slate-400 text-center py-4">No active alerts.</p>
              )}
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
