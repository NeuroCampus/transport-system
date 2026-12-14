import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppShell } from '@/components/common/AppShell';
import { StatCard } from '@/components/common/StatCard';
import { StatusBadge } from '@/components/common/StatusBadge';
import { useRealtime } from '@/hooks/use-realtime';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription,
} from '@/components/ui/dialog';
import { Clock, CheckCircle, Radio, RefreshCw, ArrowLeft, Eye, Users, Download } from 'lucide-react';
import { fetchTrips, fetchTripAttendanceReport } from '@/src/lib/api';
import { useAuth } from '@/src/context/AuthContext';
import { formatDateTime12, formatTime12 } from '@/lib/utils';

let driverHistoryCache: any[] | null = null;

type ReportFilter = 'all' | 'checked_in' | 'checked_out' | 'absent';

function formatLocalPhone(phone?: string | null): string {
  if (!phone) return '—';
  const cleaned = phone.trim().replace(/^(\+?91[\s-]*)/, '');
  return cleaned || '—';
}

function formatTripDuration(start?: string | null, end?: string | null): string {
  if (!start) return '—';
  const s = new Date(start.endsWith('Z') || start.includes('+') ? start : `${start}Z`).getTime();
  const e = end
    ? new Date(end.endsWith('Z') || end.includes('+') ? end : `${end}Z`).getTime()
    : Date.now();
  if (Number.isNaN(s) || Number.isNaN(e)) return '—';
  const totalSec = Math.max(0, Math.floor((e - s) / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

export default function DriverHistoryPage() {
  const navigate = useNavigate();
  const { user, authLoading } = useAuth();
  const [trips, setTrips] = useState<any[]>(driverHistoryCache ?? []);
  const [loading, setLoading] = useState(!driverHistoryCache);
  const [refreshing, setRefreshing] = useState(false);

  // Per-trip attendance modal
  const [selectedTrip, setSelectedTrip] = useState<any | null>(null);
  const [reportRows, setReportRows] = useState<any[]>([]);
  const [reportLoading, setReportLoading] = useState(false);
  const [reportFilter, setReportFilter] = useState<ReportFilter>('all');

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

  const openTripReport = async (trip: any) => {
    setSelectedTrip(trip);
    setReportFilter('all');
    setReportLoading(true);
    try {
      const rows = await fetchTripAttendanceReport(trip.id, trip.route_id ?? null);
      setReportRows(rows);
    } finally {
      setReportLoading(false);
    }
  };

  if (authLoading || loading || !user) {
    const exportExcelReport = () => {
    if (!selectedTrip) return;
    const esc = (v: unknown) =>
      String(v ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');

    const rowsHtml = reportRows
      .map((r, idx) => {
        const bg = idx % 2 === 0 ? '#FFFFFF' : '#F8FAFC';
        const statusStyle =
          r.status === 'checked_in'
            ? 'background:#DCFCE7;color:#166534;font-weight:bold;'
            : r.status === 'checked_out'
            ? 'background:#DBEAFE;color:#1E40AF;font-weight:bold;'
            : 'background:#FEE2E2;color:#991B1B;font-weight:bold;';
        const statusLabel =
          r.status === 'checked_in' ? 'Checked In' : r.status === 'checked_out' ? 'Checked Out' : 'Absent';

        return `
          <tr style="background:${bg};">
            <td style="border:1px solid #CBD5E1;padding:8px;text-align:center;">${idx + 1}</td>
            <td style="border:1px solid #CBD5E1;padding:8px;font-weight:bold;color:#0F172A;">${esc(r.student_name)}</td>
            <td style="border:1px solid #CBD5E1;padding:8px;color:#475569;text-align:left;mso-number-format:'\@';">${esc(formatLocalPhone(r.phone))}</td>
            <td style="border:1px solid #CBD5E1;padding:8px;text-align:center;${statusStyle}">${statusLabel}</td>
            <td style="border:1px solid #CBD5E1;padding:8px;text-align:center;color:#334155;">${r.boarding_time ? esc(formatTime12(r.boarding_time)) : '—'}</td>
            <td style="border:1px solid #CBD5E1;padding:8px;text-align:center;color:#334155;">${r.checkout_time ? esc(formatTime12(r.checkout_time)) : '—'}</td>
          </tr>`;
      })
      .join('');

    const html = `
      <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
      <head><meta charset="UTF-8" /></head>
      <body style="font-family:Inter,Calibri,Arial,sans-serif;">
        <table style="border-collapse:collapse;width:100%;">
          <tr>
            <td colspan="6" style="background:#0B1437;color:#FFFFFF;font-size:16px;font-weight:bold;padding:14px 12px;border:1px solid #0B1437;">
              Where Is My Bus — Trip #${selectedTrip.id} Attendance Report
            </td>
          </tr>
          <tr>
            <td colspan="6" style="background:#F1F5F9;color:#334155;font-size:12px;padding:10px 12px;border:1px solid #CBD5E1;">
              <strong>Bus:</strong> ${esc(selectedTrip.bus_number || '—')} &nbsp;|&nbsp;
              <strong>Route:</strong> ${esc(selectedTrip.route_name || '—')} &nbsp;|&nbsp;
              <strong>Started:</strong> ${esc(formatDateTime12(selectedTrip.start_time))} &nbsp;|&nbsp;
              <strong>Ended:</strong> ${selectedTrip.end_time ? esc(formatDateTime12(selectedTrip.end_time)) : 'In progress'} &nbsp;|&nbsp;
              <strong>Duration:</strong> ${esc(formatTripDuration(selectedTrip.start_time, selectedTrip.end_time))}
            </td>
          </tr>
          <tr>
            <td colspan="2" style="background:#EEF2FF;color:#1E1B4B;font-weight:bold;padding:8px 12px;border:1px solid #CBD5E1;">Total Students: ${reportRows.length}</td>
            <td style="background:#DCFCE7;color:#166534;font-weight:bold;padding:8px 12px;border:1px solid #CBD5E1;">Checked In: ${checkedInCount}</td>
            <td style="background:#DBEAFE;color:#1E40AF;font-weight:bold;padding:8px 12px;border:1px solid #CBD5E1;">Checked Out: ${checkedOutCount}</td>
            <td colspan="2" style="background:#FEE2E2;color:#991B1B;font-weight:bold;padding:8px 12px;border:1px solid #CBD5E1;">Absent: ${absentCount}</td>
          </tr>
          <tr><td colspan="6" style="height:8px;"></td></tr>
          <tr>
            <th style="background:#0D3833;color:#FFFFFF;padding:10px 8px;border:1px solid #0D3833;text-align:center;">#</th>
            <th style="background:#0D3833;color:#FFFFFF;padding:10px 8px;border:1px solid #0D3833;text-align:left;">Student Name</th>
            <th style="background:#0D3833;color:#FFFFFF;padding:10px 8px;border:1px solid #0D3833;text-align:left;">Phone</th>
            <th style="background:#0D3833;color:#FFFFFF;padding:10px 8px;border:1px solid #0D3833;text-align:center;">Status</th>
            <th style="background:#0D3833;color:#FFFFFF;padding:10px 8px;border:1px solid #0D3833;text-align:center;">Check-In Time</th>
            <th style="background:#0D3833;color:#FFFFFF;padding:10px 8px;border:1px solid #0D3833;text-align:center;">Check-Out Time</th>
          </tr>
          ${rowsHtml}
        </table>
      </body>
      </html>
    `;

    const blob = new Blob([html], { type: 'application/vnd.ms-excel;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Trip-${selectedTrip.id}-Attendance-Report.xls`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
      <div className="min-h-screen bg-[#f0f4f8] flex items-center justify-center">
        <div className="w-10 h-10 border-2 border-slate-200 border-t-[#0B1437] rounded-full animate-spin" />
      </div>
    );
  }

  const completedCount = trips.filter(t => t.status === 'completed').length;
  const activeCount = trips.filter(t => t.status === 'active').length;

  const checkedInCount = reportRows.filter(r => r.status === 'checked_in').length;
  const checkedOutCount = reportRows.filter(r => r.status === 'checked_out').length;
  const absentCount = reportRows.filter(r => r.status === 'absent').length;
  const filteredReport = reportFilter === 'all'
    ? reportRows
    : reportRows.filter(r => r.status === reportFilter);

  const exportExcelReport = () => {
    if (!selectedTrip) return;
    const esc = (v: unknown) =>
      String(v ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');

    const rowsHtml = reportRows
      .map((r, idx) => {
        const bg = idx % 2 === 0 ? '#FFFFFF' : '#F8FAFC';
        const statusStyle =
          r.status === 'checked_in'
            ? 'background:#DCFCE7;color:#166534;font-weight:bold;'
            : r.status === 'checked_out'
            ? 'background:#DBEAFE;color:#1E40AF;font-weight:bold;'
            : 'background:#FEE2E2;color:#991B1B;font-weight:bold;';
        const statusLabel =
          r.status === 'checked_in' ? 'Checked In' : r.status === 'checked_out' ? 'Checked Out' : 'Absent';

        return `
          <tr style="background:${bg};">
            <td style="border:1px solid #CBD5E1;padding:8px;text-align:center;">${idx + 1}</td>
            <td style="border:1px solid #CBD5E1;padding:8px;font-weight:bold;color:#0F172A;">${esc(r.student_name)}</td>
            <td style="border:1px solid #CBD5E1;padding:8px;color:#475569;text-align:left;mso-number-format:'\@';">${esc(formatLocalPhone(r.phone))}</td>
            <td style="border:1px solid #CBD5E1;padding:8px;text-align:center;${statusStyle}">${statusLabel}</td>
            <td style="border:1px solid #CBD5E1;padding:8px;text-align:center;color:#334155;">${r.boarding_time ? esc(formatTime12(r.boarding_time)) : '—'}</td>
            <td style="border:1px solid #CBD5E1;padding:8px;text-align:center;color:#334155;">${r.checkout_time ? esc(formatTime12(r.checkout_time)) : '—'}</td>
          </tr>`;
      })
      .join('');

    const html = `
      <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
      <head><meta charset="UTF-8" /></head>
      <body style="font-family:Inter,Calibri,Arial,sans-serif;">
        <table style="border-collapse:collapse;width:100%;">
          <tr>
            <td colspan="6" style="background:#0B1437;color:#FFFFFF;font-size:16px;font-weight:bold;padding:14px 12px;border:1px solid #0B1437;">
              Where Is My Bus — Trip #${selectedTrip.id} Attendance Report
            </td>
          </tr>
          <tr>
            <td colspan="6" style="background:#F1F5F9;color:#334155;font-size:12px;padding:10px 12px;border:1px solid #CBD5E1;">
              <strong>Bus:</strong> ${esc(selectedTrip.bus_number || '—')} &nbsp;|&nbsp;
              <strong>Route:</strong> ${esc(selectedTrip.route_name || '—')} &nbsp;|&nbsp;
              <strong>Started:</strong> ${esc(formatDateTime12(selectedTrip.start_time))} &nbsp;|&nbsp;
              <strong>Ended:</strong> ${selectedTrip.end_time ? esc(formatDateTime12(selectedTrip.end_time)) : 'In progress'} &nbsp;|&nbsp;
              <strong>Duration:</strong> ${esc(formatTripDuration(selectedTrip.start_time, selectedTrip.end_time))}
            </td>
          </tr>
          <tr>
            <td colspan="2" style="background:#EEF2FF;color:#1E1B4B;font-weight:bold;padding:8px 12px;border:1px solid #CBD5E1;">Total Students: ${reportRows.length}</td>
            <td style="background:#DCFCE7;color:#166534;font-weight:bold;padding:8px 12px;border:1px solid #CBD5E1;">Checked In: ${checkedInCount}</td>
            <td style="background:#DBEAFE;color:#1E40AF;font-weight:bold;padding:8px 12px;border:1px solid #CBD5E1;">Checked Out: ${checkedOutCount}</td>
            <td colspan="2" style="background:#FEE2E2;color:#991B1B;font-weight:bold;padding:8px 12px;border:1px solid #CBD5E1;">Absent: ${absentCount}</td>
          </tr>
          <tr><td colspan="6" style="height:8px;"></td></tr>
          <tr>
            <th style="background:#0D3833;color:#FFFFFF;padding:10px 8px;border:1px solid #0D3833;text-align:center;">#</th>
            <th style="background:#0D3833;color:#FFFFFF;padding:10px 8px;border:1px solid #0D3833;text-align:left;">Student Name</th>
            <th style="background:#0D3833;color:#FFFFFF;padding:10px 8px;border:1px solid #0D3833;text-align:left;">Phone</th>
            <th style="background:#0D3833;color:#FFFFFF;padding:10px 8px;border:1px solid #0D3833;text-align:center;">Status</th>
            <th style="background:#0D3833;color:#FFFFFF;padding:10px 8px;border:1px solid #0D3833;text-align:center;">Check-In Time</th>
            <th style="background:#0D3833;color:#FFFFFF;padding:10px 8px;border:1px solid #0D3833;text-align:center;">Check-Out Time</th>
          </tr>
          ${rowsHtml}
        </table>
      </body>
      </html>
    `;

    const blob = new Blob([html], { type: 'application/vnd.ms-excel;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Trip-${selectedTrip.id}-Attendance-Report.xls`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <AppShell user={user}>
      {/* Hero Banner */}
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

      {/* Stat Cards */}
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

      {/* Trip History Table */}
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
                      onClick={() => openTripReport(t)}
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

      {/* Per-Trip Full Attendance Report Modal */}
      <Dialog open={!!selectedTrip} onOpenChange={(o) => { if (!o) setSelectedTrip(null); }}>
        <DialogContent className="rounded-3xl bg-white border-slate-200 sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="text-slate-900 flex items-center gap-2">
              <Users className="w-4 h-4 text-[#0B1437]" />
              Trip #{selectedTrip?.id} — Attendance Report
            </DialogTitle>
            <DialogDescription className="text-slate-500">
              {selectedTrip?.bus_number} · {selectedTrip?.route_name} · {formatDateTime12(selectedTrip?.start_time)} · Duration: {formatTripDuration(selectedTrip?.start_time, selectedTrip?.end_time)}
            </DialogDescription>
          </DialogHeader>

          {reportLoading ? (
            <div className="py-12 flex justify-center">
              <div className="w-8 h-8 border-2 border-slate-200 border-t-[#0B1437] rounded-full animate-spin" />
            </div>
          ) : (
            <div className="space-y-4">
              {/* Summary & Filter Pills + Excel Export */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-2">
                  {([
                    ['all', `All (${reportRows.length})`, 'bg-[#0B1437] text-white'],
                    ['checked_in', `Checked In (${checkedInCount})`, 'bg-emerald-600 text-white'],
                    ['checked_out', `Checked Out (${checkedOutCount})`, 'bg-blue-600 text-white'],
                    ['absent', `Absent (${absentCount})`, 'bg-rose-600 text-white'],
                  ] as [ReportFilter, string, string][]).map(([key, label, activeCls]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setReportFilter(key)}
                      className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer ${
                        reportFilter === key
                          ? activeCls
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={exportExcelReport}
                  className="bg-emerald-400 text-teal-950 hover:bg-emerald-300 font-bold rounded-full px-4 py-1.5 text-xs flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export Excel
                </button>
              </div>

              {/* Scrollable Student List */}
              <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                {filteredReport.map((r: any, idx: number) => (
                  <div key={r.student_id} className="flex items-center justify-between p-3 rounded-2xl bg-slate-50 border border-slate-200/70 gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-6 h-6 rounded-full bg-white border border-slate-200 text-[10px] font-bold text-slate-700 flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 truncate">{r.student_name}</div>
                        <div className="text-[11px] text-slate-500">
                          {r.status === 'absent'
                            ? 'Did not board this trip'
                            : `In: ${formatTime12(r.boarding_time)}${r.checkout_time ? ` · Out: ${formatTime12(r.checkout_time)}` : ''}`}
                        </div>
                      </div>
                    </div>
                    <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${
                      r.status === 'checked_in'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : r.status === 'checked_out'
                        ? 'bg-blue-50 text-blue-700 border-blue-200'
                        : 'bg-rose-50 text-rose-700 border-rose-200'
                    }`}>
                      {r.status === 'checked_in' ? 'Checked In' : r.status === 'checked_out' ? 'Checked Out' : 'Absent'}
                    </span>
                  </div>
                ))}
                {filteredReport.length === 0 && (
                  <p className="text-sm text-slate-400 text-center py-8">No students in this category.</p>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
