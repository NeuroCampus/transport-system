import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppShell } from '@/components/common/AppShell';
import { StatCard } from '@/components/common/StatCard';
import { StatusBadge } from '@/components/common/StatusBadge';
import { useRealtime } from '@/hooks/use-realtime';
import { Bell, Shield, MapPin, BatteryLow, Clock, XCircle, RefreshCw } from 'lucide-react';
import { fetchAlerts } from '@/src/lib/api';
import { useAuth } from '@/src/context/AuthContext';
import { formatDateTime12 } from '@/lib/utils';

const ALERT_ICON: Record<string, any> = {
  sos_driver: Shield,
  sos_student: Shield,
  device_failure: XCircle,
  low_battery: BatteryLow,
  delay: Clock,
  geofence: MapPin,
  info: Bell,
};

type FilterType = 'all' | 'critical' | 'geofence' | 'info';

let alertsCache: any[] | null = null;

export default function AlertsPage() {
  const navigate = useNavigate();
  const { user, authLoading } = useAuth();
  const [alerts, setAlerts] = useState<any[]>(alertsCache ?? []);
  const [filter, setFilter] = useState<FilterType>('all');
  const [loading, setLoading] = useState(!alertsCache);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    if (authLoading) return;
    if (!user) { navigate('/'); return; }
  }, [authLoading, user, navigate]);

  const loadAlerts = useCallback(async () => {
    if (!user) return;
    const data = await fetchAlerts();
    alertsCache = data;
    setAlerts(data);
  }, [user]);

  useEffect(() => {
    if (!user) return;
    if (!alertsCache) setLoading(true);
    loadAlerts().finally(() => {
      setLoading(false);
      localStorage.setItem(`alerts_seen_at_${user.id}`, new Date().toISOString());
    });
  }, [user, loadAlerts]);

  useRealtime({
    table: 'alerts',
    enabled: !!user,
    onData: loadAlerts,
  });

  const handleRefresh = async () => {
    setRefreshing(true);
    await loadAlerts();
    setRefreshing(false);
  };

  if (authLoading || loading || !user) {
    return (
      <div className="min-h-screen bg-[#f0f4f8] flex items-center justify-center">
        <div className="w-10 h-10 border-2 border-slate-200 border-t-[#0B1437] rounded-full animate-spin" />
      </div>
    );
  }

  const isStudentOrParent = user.role === 'student' || user.role === 'parent';
  const roleFilteredAlerts = isStudentOrParent
    ? alerts.filter(a => a.type === 'geofence' || a.type === 'delay' || a.type === 'info')
    : alerts;

  const criticalCount = roleFilteredAlerts.filter(a => a.severity === 'critical').length;
  const geofenceCount = roleFilteredAlerts.filter(a => a.type === 'geofence').length;
  const unreadCount = isStudentOrParent
    ? 0
    : roleFilteredAlerts.filter(a => !a.is_read).length;

  const visibleAlerts = roleFilteredAlerts.filter(a => {
    if (filter === 'critical') return a.severity === 'critical';
    if (filter === 'geofence') return a.type === 'geofence';
    if (filter === 'info') return a.severity === 'info' && a.type !== 'geofence';
    return true;
  });

  return (
    <AppShell user={user} unreadAlerts={unreadCount}>
      {/* Hero Banner */}
      <div className="rounded-3xl bg-gradient-to-r from-[#0B1437] to-[#082925] text-white p-6 sm:p-8 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-300 mb-1">
            Live Transit Feed
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Alerts &amp; Notifications</h1>
          <p className="text-sm text-slate-300 mt-1">
            Real-time stop arrivals, trip updates, and safety alerts
          </p>
        </div>
        <button
          onClick={handleRefresh}
          disabled={refreshing}
          className="bg-emerald-400 text-teal-950 font-bold rounded-full px-5 py-2.5 text-xs hover:bg-emerald-300 flex items-center gap-1.5 self-start sm:self-auto cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Stat Cards */}
      <div className={`grid grid-cols-1 ${isStudentOrParent ? 'sm:grid-cols-2' : 'sm:grid-cols-3'} gap-4`}>
        <StatCard
          title="Total Alerts"
          value={roleFilteredAlerts.length}
          subtitle={`${unreadCount} unread`}
          variant="primary"
          icon={<Bell className="w-4 h-4 text-[#0B1437]" />}
        />
        <StatCard
          title="Stop Arrivals"
          value={geofenceCount}
          subtitle="Geofence updates"
          variant="accent"
          icon={<MapPin className="w-4 h-4 text-sky-900" />}
        />
        {!isStudentOrParent && (
          <StatCard
            title="Critical / SOS"
            value={criticalCount}
            subtitle="Emergency & low battery"
            variant={criticalCount > 0 ? 'danger' : 'muted'}
            icon={<Shield className="w-4 h-4 text-slate-800" />}
          />
        )}
      </div>

      {/* Alerts List */}
      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-bold text-slate-900">Recent Notifications ({visibleAlerts.length})</h2>
          <div className="flex flex-wrap gap-2">
            {([
              ['all', 'All'],
              ['geofence', 'Stop Arrivals'],
              ...(!isStudentOrParent ? [['critical', 'SOS & Critical']] : []),
              ['info', 'Trip Updates'],
            ] as [FilterType, string][]).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer ${
                  filter === key
                    ? 'bg-[#0B1437] text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-3 max-h-[480px] overflow-y-auto pr-1">
          {visibleAlerts.map(a => {
            const Icon = ALERT_ICON[a.type] || Bell;
            const cleanMessage = String(a.message || '').replace(/\s*\[stop:\d+\]/g, '');
            return (
              <div
                key={a.id}
                className={`p-4 rounded-2xl border flex items-start gap-3 ${
                  a.severity === 'critical'
                    ? 'bg-rose-50/70 border-rose-200'
                    : a.type === 'geofence'
                    ? 'bg-blue-50/50 border-blue-200/80'
                    : 'bg-slate-50 border-slate-200/80'
                }`}
              >
                <div className="w-9 h-9 rounded-2xl bg-white border border-slate-200/80 flex items-center justify-center shrink-0">
                  <Icon className="w-4 h-4 text-slate-700" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-sm text-slate-900">{a.title}</span>
                    <StatusBadge status={a.severity || 'info'} />
                    {a.bus_number && (
                      <span className="text-xs font-semibold text-slate-500">· {a.bus_number}</span>
                    )}
                  </div>
                  <p className="text-sm text-slate-600 mt-0.5">{cleanMessage}</p>
                  <p className="text-xs text-slate-400 mt-1">{formatDateTime12(a.created_at)}</p>
                </div>
              </div>
            );
          })}
          {visibleAlerts.length === 0 && (
            <p className="text-sm text-slate-400 text-center py-10">No alerts in this category.</p>
          )}
        </div>
      </div>
    </AppShell>
  );
}
