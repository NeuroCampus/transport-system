import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppShell } from '@/components/common/AppShell';
import { StatCard } from '@/components/common/StatCard';
import { StatusBadge } from '@/components/common/StatusBadge';
import { TripAttendanceModal, formatTripDuration } from '@/components/common/TripAttendanceModal';
import { useRealtime } from '@/hooks/use-realtime';
import { Clock, CheckCircle, Radio, RefreshCw, ArrowLeft, Eye } from 'lucide-react';
import { fetchTrips } from '@/src/lib/api';
import { useAuth } from '@/src/context/AuthContext';
import { formatDateTime12 } from '@/lib/utils';

let driverHistoryCache: any[] | null = null;

export default function DriverHistoryPage() {
  const navigate = useNavigate();
  const { user, authLoading } = useAuth();
  const [trips, setTrips] = useState<any[]>(driverHistoryCache ?? []);
  const [loading, setLoading] = useState(!driverHistoryCache);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedTrip, setSelectedTrip] = useState<any | null>(null);

  useEffect(() => {
    if (authLoading) return;
    if (!user) { navigate('/'); return; }
    if (user.role !== 'driver') { navigate('/student'); return; }
  }, [authLoading, user, navigate]);

  const loadTrips = useCallback(async () => {
    if (!user) return;
    const data = await fetchTrips(user, 'all', 50);
    driverHistoryCache = data;
    setTrips(data);
  }, [user]);

  useEffect(() => {
    if (!user) return;
    if (!driverHistoryCache) setLoading(true);
    loadTrips().finally(() => setLoading(false));
  }, [user, loadTrips]);

  useRealtime({
    table: 'trips',
    enabled: !!user,
    onData: loadTrips,
  });

  const handleRefresh = async () => {
    setRefreshing(true);
    await loadTrips();
    setRefreshing(false);
  };

  if (authLoading || loading || !user) {
    return (
      <div className="min-h-screen bg-[#f0f4f8] flex items-center justify-center">
        <div className="w-10 h-10 border-2 border-slate-200 border-t-[#0B1437] rounded-full animate-spin" />
      </div>
    );
  }

  const completedCount = trips.filter(t => t.status === 'completed').length;
  const activeCount = trips.filter(t => t.status === 'active').length;

  return (
    <AppShell user={user}>
      <div className="rounded-3xl bg-gradient-to-r from-[#0B1437] to-[#082925] text-white p-6 sm:p-8 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-300 mb-1">
            Driver Logs
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Trip History</h1>
          <p className="text-sm text-slate-300 mt-1">
            Complete log of your active and completed campus trips
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => navigate('/driver')}
            className="bg-white/10 text-white border border-white/20 hover:bg-white/20 rounded-full px-4 py-2 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Driver Console
          </button>
          <button
            onClick={handleRefresh}
            disabled={refreshing}
            className="bg-emerald-400 text-teal-950 font-bold rounded-full px-5 py-2 text-xs hover:bg-emerald-300 flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard
          title="Total Trips"
          value={trips.length}
          subtitle="Last 50 recorded trips"
          variant="primary"
          icon={<Clock className="w-4 h-4 text-[#0B1437]" />}
        />
        <StatCard
          title="Completed"
          value={completedCount}
          subtitle="Finished trips"
          variant="secondary"
          icon={<CheckCircle className="w-4 h-4 text-indigo-900" />}
        />
        <StatCard
          title="Active Now"
          value={activeCount}
          subtitle="Currently running"
          variant="accent"
          icon={<Radio className="w-4 h-4 text-sky-900" />}
        />
      </div>

      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200/80">
          <h2 className="text-base font-bold text-slate-900">All Trips ({trips.length})</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200/80 bg-slate-50/70 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">
                <th className="px-6 py-3">Trip</th>
                <th className="px-6 py-3">Bus</th>
                <th className="px-6 py-3">Route</th>
                <th className="px-6 py-3">Started</th>
                <th className="px-6 py-3">Ended</th>
                <th className="px-6 py-3">Duration</th>
                <th className="px-6 py-3">Status</th>
                <th className="px-6 py-3 text-right">Attendance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {trips.map((t: any) => (
                <tr key={t.id} className="hover:bg-slate-50/80">
                  <td className="px-6 py-3.5 font-bold text-slate-900">#{t.id}</td>
                  <td className="px-6 py-3.5 text-slate-700 font-medium">{t.bus_number || '—'}</td>
                  <td className="px-6 py-3.5 text-slate-600">{t.route_name || '—'}</td>
                  <td className="px-6 py-3.5 text-slate-500 text-xs">{formatDateTime12(t.start_time)}</td>
                  <td className="px-6 py-3.5 text-slate-500 text-xs">{t.end_time ? formatDateTime12(t.end_time) : 'In progress'}</td>
                  <td className="px-6 py-3.5 text-slate-700 font-semibold text-xs">{formatTripDuration(t.start_time, t.end_time)}</td>
                  <td className="px-6 py-3.5"><StatusBadge status={t.status || 'completed'} /></td>
                  <td className="px-6 py-3.5 text-right">
                    <button
                      type="button"
                      onClick={() => setSelectedTrip(t)}
                      className="inline-flex items-center gap-1.5 bg-[#0B1437] text-white hover:bg-[#111f54] rounded-full px-3.5 py-1.5 text-xs font-bold cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      View Report
                    </button>
                  </td>
                </tr>
              ))}
              {trips.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-6 py-10 text-center text-slate-400 text-sm">No trips recorded yet.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <TripAttendanceModal trip={selectedTrip} onClose={() => setSelectedTrip(null)} />
    </AppShell>
  );
}
