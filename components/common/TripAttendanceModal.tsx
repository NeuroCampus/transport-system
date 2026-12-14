import React, { useState, useEffect } from 'react';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription,
} from '@/components/ui/dialog';
import { Users, Download } from 'lucide-react';
import { fetchTripAttendanceReport } from '@/src/lib/api';
import { formatDateTime12, formatTime12 } from '@/lib/utils';

type ReportFilter = 'all' | 'checked_in' | 'checked_out' | 'absent';

export function formatLocalPhone(phone?: string | null): string {
  if (!phone) return '—';
  const cleaned = phone.trim().replace(/^(\+?91[\s-]*)/, '');
  return cleaned || '—';
}

export function formatTripDuration(start?: string | null, end?: string | null): string {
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

interface TripAttendanceModalProps {
  trip: any | null;
  onClose: () => void;
}

export const TripAttendanceModal: React.FC<TripAttendanceModalProps> = ({ trip, onClose }) => {
  const [reportRows, setReportRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState<ReportFilter>('all');

  useEffect(() => {
    if (!trip) return;
    setFilter('all');
    setLoading(true);
    fetchTripAttendanceReport(trip.id, trip.route_id ?? null)
      .then(setReportRows)
      .finally(() => setLoading(false));
  }, [trip]);

  const checkedInCount = reportRows.filter(r => r.status === 'checked_in').length;
  const checkedOutCount = reportRows.filter(r => r.status === 'checked_out').length;
  const absentCount = reportRows.filter(r => r.status === 'absent').length;
  const filteredReport = filter === 'all' ? reportRows : reportRows.filter(r => r.status === filter);

  const exportExcelReport = () => {
    if (!trip) return;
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
            <td style="border:1px solid #CBD5E1;padding:8px;color:#475569;text-align:left;mso-number-format:'\\@';">${esc(formatLocalPhone(r.phone))}</td>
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
              Where Is My Bus — Trip #${trip.id} Attendance Report
            </td>
          </tr>
          <tr>
            <td colspan="6" style="background:#F1F5F9;color:#334155;font-size:12px;padding:10px 12px;border:1px solid #CBD5E1;">
              <strong>Driver:</strong> ${esc(trip.driver_name || '—')} &nbsp;|&nbsp;
              <strong>Bus:</strong> ${esc(trip.bus_number || '—')} &nbsp;|&nbsp;
              <strong>Route:</strong> ${esc(trip.route_name || '—')} &nbsp;|&nbsp;
              <strong>Started:</strong> ${esc(formatDateTime12(trip.start_time))} &nbsp;|&nbsp;
              <strong>Ended:</strong> ${trip.end_time ? esc(formatDateTime12(trip.end_time)) : 'In progress'} &nbsp;|&nbsp;
              <strong>Duration:</strong> ${esc(formatTripDuration(trip.start_time, trip.end_time))}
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
    a.download = `Trip-${trip.id}-Attendance-Report.xls`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Dialog open={!!trip} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="rounded-3xl bg-white border-slate-200 sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="text-slate-900 flex items-center gap-2">
            <Users className="w-4 h-4 text-[#0B1437]" />
            Trip #{trip?.id} — Attendance Report
          </DialogTitle>
          <DialogDescription className="text-slate-500">
            {trip?.bus_number} · {trip?.route_name || 'No route'} · {formatDateTime12(trip?.start_time)} · Duration: {formatTripDuration(trip?.start_time, trip?.end_time)}
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <div className="py-12 flex justify-center">
            <div className="w-8 h-8 border-2 border-slate-200 border-t-[#0B1437] rounded-full animate-spin" />
          </div>
        ) : (
          <div className="space-y-4">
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
                    onClick={() => setFilter(key)}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer ${
                      filter === key ? activeCls : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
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
  );
};
