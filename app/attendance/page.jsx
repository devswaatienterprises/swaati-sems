'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import Shell from '@/components/Shell';
import { useCrm } from '@/context/CrmContext';
import { formatOfficeDateDisplay, formatDateTimeIST, getOfficeTodayDateStr } from '@/utils/timezone';
import {
  computeAttendanceIndicators,
  formatDurationHM,
  formatLateDuration,
  LATE_GRACE_PERIOD_MINUTES,
} from '@/utils/attendanceIndicators';
import { getHolidayForDate } from '@/utils/holidays';
import {
  Clock,
  CheckCircle2,
  AlertCircle,
  Calendar,
  Filter,
  UserCheck,
  UserX,
  Edit2,
  ShieldCheck,
  Info,
  CalendarDays,
  ExternalLink,
  History,
  FileText,
  User,
  MapPin,
  Globe,
  ShieldAlert,
} from 'lucide-react';

export default function AttendancePage() {
  const {
    currentRole,
    currentUser,
    employees,
    attendance,
    checkedIn,
    isTodayCheckedIn,
    isTodayCompleted,
    todayAttendance,
    isSubmittingAttendance,
    toggleCheckIn,
    correctAttendance,
    systemSettings,
    holidays = [],
    hasPermission,
    t,
  } = useCrm();

  const [statusFilter, setStatusFilter] = useState('ALL');
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [selectedAuditRecord, setSelectedAuditRecord] = useState(null);
  const [selectedVerificationRecord, setSelectedVerificationRecord] = useState(null);
  const [correctionStatus, setCorrectionStatus] = useState('Present');
  const [correctionReason, setCorrectionReason] = useState('');
  const [correctionError, setCorrectionError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Live clock tick (only active while any visible record is ongoing)
  const [nowMs, setNowMs] = useState(() => Date.now());

  const isAdmin = currentRole === 'ADMIN';
  const canViewTeam = hasPermission('attendance.view_team');

  const visibleAttendance = attendance.filter((item) => {
    if (isAdmin || canViewTeam) return true;
    return item.employeeId === currentUser?.id || item.employeeId === currentUser?.realId || item.employeeRealId === currentUser?.realId;
  });

  const officeStartTime = systemSettings?.officeStartTime || '10:00 AM';

  const hasOngoingSession = visibleAttendance.some((item) =>
    computeAttendanceIndicators(item, officeStartTime, nowMs, holidays).isOngoing
  );

  useEffect(() => {
    if (!hasOngoingSession) return;
    setNowMs(Date.now());
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 30000);
    return () => clearInterval(timer);
  }, [hasOngoingSession]);

  const filteredAttendance = visibleAttendance.filter(
    (item) => statusFilter === 'ALL' || item.status === statusFilter
  );

  const todayStr = getOfficeTodayDateStr();
  const todayHoliday = getHolidayForDate(todayStr, holidays);
  const todayAttendanceRows = visibleAttendance.filter((a) => a.date === todayStr);

  const presentCount = todayAttendanceRows.filter((a) => a.status === 'Present').length;
  const lateCount = todayAttendanceRows.filter(
    (a) => a.status === 'Late' || computeAttendanceIndicators(a, officeStartTime, nowMs, holidays).isLateArrival
  ).length;
  const leaveCount = todayAttendanceRows.filter((a) => a.status === 'On Leave').length;
  const absentCount = todayAttendanceRows.filter((a) => a.status === 'Absent').length;

  const todayIndicators = todayAttendance
    ? computeAttendanceIndicators(todayAttendance, officeStartTime, nowMs, holidays)
    : null;
  const graceCutoffLabel = computeAttendanceIndicators(
    { date: todayStr, checkIn: '-', checkOut: '-' },
    officeStartTime,
    nowMs,
    holidays
  ).graceCutoffLabel;

  const openCorrectionModal = (record) => {
    if (!isAdmin) return;
    setSelectedRecord(record);
    setCorrectionStatus(record.status || 'Present');
    setCorrectionReason(record.correctionReason || '');
    setCorrectionError('');
  };

  const handleCorrectSubmit = async (e) => {
    e.preventDefault();
    if (!isAdmin || !selectedRecord) return;
    if (!correctionReason.trim()) return;

    setIsSubmitting(true);
    setCorrectionError('');
    try {
      const res = await correctAttendance(selectedRecord.id, correctionStatus, correctionReason.trim());
      if (res?.success) {
        setSelectedRecord(null);
        setCorrectionReason('');
      } else {
        setCorrectionError(res?.message || 'Failed to save attendance correction.');
      }
    } catch (err) {
      console.error('Error correcting attendance:', err);
      setCorrectionError(err?.message || 'Failed to save attendance correction.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const formatDateTime = (dateStr) => {
    if (!dateStr) return 'N/A';
    return formatDateTimeIST(dateStr);
  };

  const parseVer = (data) => {
    if (!data) return null;
    if (typeof data === 'object') return data;
    try {
      return JSON.parse(data);
    } catch {
      return null;
    }
  };

  const getVerificationBadge = (ver, prefix = '') => {
    if (!ver) return null;
    if (ver.informationalOnly || ver.method === 'IP_DEVICE') {
      return {
        label: `${prefix ? prefix + ': ' : ''}${ver.ip || 'IP Unavailable'}`,
        badgeClass: ver.ip
          ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
          : 'bg-slate-100 text-slate-600 border-slate-200',
        icon: '🖥️',
      };
    }
    if (ver.method === 'NONE' || ver.overallResult === 'NOT_CONFIGURED') {
      return null;
    }
    const res = ver.overallResult;
    if (res === 'VERIFIED') {
      return {
        label: `${prefix ? prefix + ': ' : ''}Legacy Verified`,
        badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        icon: '✅',
      };
    }
    if (res === 'IP_MISMATCH') {
      return {
        label: `${prefix ? prefix + ': ' : ''}IP Differs`,
        badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
        icon: 'ℹ️',
      };
    }
    if (res === 'LOCATION_MISMATCH' || res === 'LOCATION_UNAVAILABLE') {
      return {
        label: `${prefix ? prefix + ': ' : ''}Legacy GPS`,
        badgeClass: 'bg-slate-50 text-slate-600 border-slate-200',
        icon: 'ℹ️',
      };
    }
    if (res === 'IP_UNAVAILABLE') {
      return {
        label: `${prefix ? prefix + ': ' : ''}IP Unavailable`,
        badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
        icon: 'ℹ️',
      };
    }
    return {
      label: `${prefix ? prefix + ': ' : ''}${res}`,
      badgeClass: 'bg-slate-50 text-slate-700 border-slate-200',
      icon: 'ℹ️',
    };
  };

  return (
    <Shell>
      {/* Attendance Correction Modal (Strictly Admin Only) */}
      {isAdmin && selectedRecord && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-md w-full overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center font-bold">
                  <Edit2 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-800 text-sm">Correct Attendance Record</h3>
                  <p className="text-[11px] text-slate-500 font-medium">
                    {selectedRecord.employeeName} • {selectedRecord.date}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedRecord(null)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer p-1"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCorrectSubmit} className="p-6 space-y-4 text-xs">
              {correctionError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-semibold">
                  {correctionError}
                </div>
              )}
              <div className="bg-blue-50/60 rounded-xl p-3 border border-blue-100/80 flex items-center justify-between text-[11px]">
                <div>
                  <span className="text-slate-500 block font-medium">Current Recorded Status</span>
                  <span className="font-bold text-slate-800">{selectedRecord.status}</span>
                </div>
                <div className="text-right">
                  <span className="text-slate-500 block font-medium">Recorded Check-In</span>
                  <span className="font-bold text-slate-800">{selectedRecord.checkIn}</span>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Adjusted Status *</label>
                <select
                  value={correctionStatus}
                  onChange={(e) => setCorrectionStatus(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-slate-900 font-medium focus:ring-2 focus:ring-blue-500 focus:outline-none cursor-pointer"
                >
                  <option value="Present">Present</option>
                  <option value="Late">Late</option>
                  <option value="Half Day">Half Day</option>
                  <option value="On Leave">On Leave</option>
                  <option value="Holiday">Holiday</option>
                  <option value="Weekly Off">Weekly Off</option>
                  <option value="Absent">Absent</option>
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block font-bold text-slate-700">Reason for Correction (Audit Log) *</label>
                  <span className="text-[10px] text-slate-400 font-medium">Saved permanently in audit history</span>
                </div>
                <textarea
                  rows={3}
                  required
                  value={correctionReason}
                  onChange={(e) => setCorrectionReason(e.target.value)}
                  placeholder="e.g. Team member was on approved client visit / authorized holiday..."
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-slate-900 font-medium focus:ring-2 focus:ring-blue-500 focus:outline-none resize-none"
                ></textarea>
              </div>

              <div className="pt-2 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedRecord(null)}
                  className="px-4 py-2 text-slate-600 hover:bg-slate-100 font-semibold rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || !correctionReason.trim()}
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-bold rounded-lg shadow-sm shadow-blue-600/20 cursor-pointer"
                >
                  {isSubmitting ? 'Saving...' : 'Save Correction'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Attendance Audit & Correction Details Modal (Admin View) */}
      {selectedAuditRecord && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-lg w-full overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center font-bold">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-800 text-sm">Attendance Correction Audit Log</h3>
                  <p className="text-[11px] text-slate-500 font-medium">
                    Verified record history & adjustment rationale
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedAuditRecord(null)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer p-1"
              >
                ✕
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs">
              {/* Record Summary Cards */}
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-slate-50 rounded-xl p-3 border border-slate-200/80">
                  <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">Employee</span>
                  <div className="font-bold text-slate-900 mt-0.5">{selectedAuditRecord.employeeName}</div>
                  <div className="text-[10px] text-slate-500 font-mono">{selectedAuditRecord.employeeId} • {selectedAuditRecord.department}</div>
                </div>

                <div className="bg-slate-50 rounded-xl p-3 border border-slate-200/80">
                  <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">Attendance Date</span>
                  <div className="font-bold text-slate-900 mt-0.5">{selectedAuditRecord.date}</div>
                  <div className="text-[10px] text-slate-500">Check-In: {selectedAuditRecord.checkIn}</div>
                </div>
              </div>

              {/* Status Comparison */}
              <div className="bg-slate-50 rounded-xl p-4 border border-slate-200/80 space-y-2.5">
                <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Status Adjustment</div>
                <div className="flex items-center justify-between gap-4">
                  <div className="flex-1 bg-white p-2.5 rounded-lg border border-slate-200 text-center">
                    <span className="text-[10px] text-slate-400 uppercase font-bold block">Original Status</span>
                    <span className="font-bold text-slate-700 mt-0.5 block">{selectedAuditRecord.originalStatus || 'Initial Check-In'}</span>
                  </div>
                  <div className="text-slate-400 font-bold">➔</div>
                  <div className="flex-1 bg-emerald-50 p-2.5 rounded-lg border border-emerald-200 text-center">
                    <span className="text-[10px] text-emerald-600 uppercase font-bold block">Corrected Status</span>
                    <span className="font-bold text-emerald-800 mt-0.5 block">{selectedAuditRecord.status}</span>
                  </div>
                </div>
              </div>

              {/* Reason for Correction */}
              <div>
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                  Reason for Correction (Audit Log)
                </span>
                <div className="bg-amber-50/60 border border-amber-200/80 rounded-xl p-3.5 text-slate-800 font-medium leading-relaxed">
                  &ldquo;{selectedAuditRecord.correctionReason || 'No reason specified'}&rdquo;
                </div>
              </div>

              {/* Audit Metadata */}
              <div className="border-t border-slate-100 pt-3 flex flex-col sm:flex-row sm:items-center justify-between text-[11px] text-slate-500 gap-1.5">
                <div className="flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5 text-slate-400" />
                  <span>Corrected by: <strong className="text-slate-700 font-bold">{selectedAuditRecord.correctedBy || 'Administrator'}</strong></span>
                </div>
                {selectedAuditRecord.correctedAt && (
                  <div className="flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-slate-400" />
                    <span>{formatDateTime(selectedAuditRecord.correctedAt)}</span>
                  </div>
                )}
              </div>

              <div className="pt-2 border-t border-slate-100 flex items-center justify-end">
                <button
                  type="button"
                  onClick={() => setSelectedAuditRecord(null)}
                  className="px-5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-lg cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Attendance Network & System Details Modal (Admin Only) */}
      {isAdmin && selectedVerificationRecord && (() => {
        const inVer = parseVer(selectedVerificationRecord.checkInVerification);
        const outVer = parseVer(selectedVerificationRecord.checkOutVerification);
        const emp = employees.find(
          (e) =>
            e.realId === selectedVerificationRecord.employeeRealId ||
            e.id === selectedVerificationRecord.employeeId ||
            e.userId === selectedVerificationRecord.employeeId
        );
        const configuredMethod = emp?.attendanceVerification || inVer?.method || 'NONE';

        const renderCaptureCard = (title, accentClass, timeLabel, ver) => (
          <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-xs space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <div className="flex items-center gap-1.5 font-bold text-slate-800">
                <Clock className={`w-3.5 h-3.5 ${accentClass}`} />
                <span>{title} ({timeLabel})</span>
              </div>
              {ver?.isEarlyDeparture ? (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold border bg-amber-50 text-amber-700 border-amber-200">
                  Early Departure ({ver.earlyDepartureMinutes}m)
                </span>
              ) : ver ? (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold border bg-indigo-50 text-indigo-700 border-indigo-200">
                  Recorded
                </span>
              ) : (
                <span className="text-slate-400 text-[10px]">No record</span>
              )}
            </div>

            {ver ? (
              <div className="grid grid-cols-2 gap-2.5 text-[11px]">
                <div className="bg-slate-50 p-2 rounded-lg">
                  <span className="text-slate-400 text-[10px] block font-bold">Public IP Address</span>
                  <span className="font-mono text-slate-800 font-semibold">
                    {ver.ip || <span className="italic font-sans text-slate-400">Unavailable</span>}
                  </span>
                  {ver.ipMatchesApproved === true && (
                    <span className="block text-[9px] font-bold mt-0.5 text-emerald-600">Matches approved office IP</span>
                  )}
                  {ver.ipMatchesApproved === false && (
                    <span className="block text-[9px] font-bold mt-0.5 text-amber-600">Differs from approved office IP (informational)</span>
                  )}
                </div>

                <div className="bg-slate-50 p-2 rounded-lg">
                  <span className="text-slate-400 text-[10px] block font-bold">Device Type</span>
                  <span className="text-slate-800 font-semibold">{ver.deviceType || ver.device || 'Unavailable'}</span>
                </div>

                <div className="bg-slate-50 p-2 rounded-lg">
                  <span className="text-slate-400 text-[10px] block font-bold">Operating System</span>
                  <span className="text-slate-800 font-semibold">{ver.os || 'Unavailable'}</span>
                </div>

                <div className="bg-slate-50 p-2 rounded-lg">
                  <span className="text-slate-400 text-[10px] block font-bold">Browser</span>
                  <span className="text-slate-800 font-semibold">{ver.browser || 'Unavailable'}</span>
                </div>

                {/* Read-only preservation of any legacy historical GPS capture */}
                {(ver.lat != null || ver.lng != null) && (
                  <div className="col-span-2 bg-slate-100 border border-slate-200 rounded-lg p-2 text-slate-600 text-[10px]">
                    <strong>Legacy Historical GPS Record (Read-Only):</strong>{' '}
                    <span className="font-mono">
                      {ver.lat != null && ver.lng != null ? `${Number(ver.lat).toFixed(5)}, ${Number(ver.lng).toFixed(5)}` : 'N/A'}
                    </span>
                    {ver.accuracy != null ? ` (±${Math.round(ver.accuracy)}m)` : ''}
                  </div>
                )}

                {ver.capturedAt && (
                  <div className="col-span-2 text-[10px] text-slate-400">
                    Server timestamp (IST): {formatDateTimeIST(ver.capturedAt)}
                  </div>
                )}
              </div>
            ) : (
              <p className="text-[11px] text-slate-500 italic">No IP/system details recorded for this event.</p>
            )}
          </div>
        );

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
            <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-xl w-full max-h-[90vh] overflow-y-auto animate-in fade-in zoom-in-95 duration-150">
              <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between sticky top-0 bg-white/95 backdrop-blur-xs z-10">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center font-bold">
                    <ShieldCheck className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="font-bold text-slate-800 text-sm">Attendance IP & System Details</h3>
                    <p className="text-[11px] text-slate-500 font-medium">
                      {selectedVerificationRecord.employeeName} ({selectedVerificationRecord.employeeId}) • {selectedVerificationRecord.date}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedVerificationRecord(null)}
                  className="text-slate-400 hover:text-slate-600 cursor-pointer p-1"
                >
                  ✕
                </button>
              </div>

              <div className="p-6 space-y-4 text-xs">
                <div className="bg-blue-50/70 border border-blue-200/80 rounded-xl p-3 text-[11px] text-blue-900">
                  <strong>Informational Network Tracking:</strong> IP address, device, OS, and browser are logged for audit reference only — not proof of physical location and never used to block check-in/check-out.
                </div>

                {/* Configured Policy Card */}
                <div className="bg-slate-50 rounded-xl p-3.5 border border-slate-200/80">
                  <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-2">
                    Reference Office IP Setting
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-[11px]">
                    <div>
                      <span className="text-slate-500 block">Tracking Mode</span>
                      <strong className="text-slate-800">{configuredMethod === 'OFFICE_IP' ? 'Office IP (Informational)' : 'IP & System Capture'}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Reference Office IP(s)</span>
                      <strong className="text-slate-800 font-mono text-[10px] break-all">{emp?.approvedIPs || 'None configured'}</strong>
                    </div>
                  </div>
                </div>

                {renderCaptureCard('Check-In Details', 'text-blue-600', selectedVerificationRecord.checkIn, inVer)}

                {selectedVerificationRecord.checkOut &&
                  selectedVerificationRecord.checkOut !== '-' &&
                  renderCaptureCard('Check-Out Details', 'text-indigo-600', selectedVerificationRecord.checkOut, outVer)}

                <div className="pt-2 border-t border-slate-100 flex items-center justify-end">
                  <button
                    type="button"
                    onClick={() => setSelectedVerificationRecord(null)}
                    className="px-5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-lg cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 tracking-tight flex items-center gap-2">
            <Clock className="w-6 h-6 text-emerald-600" />
            <span>{t('attendance.page.title', 'Daily Attendance & Shift Logs')}</span>
          </h1>
          <p className="text-xs text-slate-500 font-medium mt-1">
            {t('attendance.page.subtitle', 'Real-time check-in records, shift duration, late arrival tracking, and attendance audit trail.')}
          </p>
        </div>

        {/* Office Shift Timing Info Badge */}
        <div className="px-3.5 py-2 bg-slate-100 rounded-xl border border-slate-200 text-slate-700 text-xs font-semibold flex flex-wrap items-center gap-x-2 gap-y-1">
          <Info className="w-4 h-4 text-blue-600 shrink-0" />
          <span>
            {t('attendance.office_start_badge', 'Configured Office Start:')}{' '}
            <strong className="text-blue-700 font-bold">{officeStartTime}</strong>
          </span>
          <span className="text-slate-400">•</span>
          <span className="text-slate-600">
            {LATE_GRACE_PERIOD_MINUTES}m grace (On time by <strong className="text-slate-800">{graceCutoffLabel} IST</strong>)
          </span>
        </div>
      </div>

      {/* Holiday Notice Banner (when today is a registered company holiday) */}
      {todayHoliday && (
        <div className="mb-5 px-4 py-3 bg-purple-50 border border-purple-200 rounded-xl flex items-center gap-2.5 text-xs text-purple-900">
          <CalendarDays className="w-4 h-4 text-purple-600 shrink-0" />
          <span>
            Today is a registered company holiday: <strong>{todayHoliday.name}</strong>. Employees are not marked absent; any check-in today is recorded as Holiday Work without late or short-hours warnings.
          </span>
        </div>
      )}

      {/* Attendance Session Status Card */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs mb-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="text-xs font-bold text-slate-400 uppercase tracking-wider">
              {t('attendance.my_session_title', 'My Attendance Status')} ({formatOfficeDateDisplay()})
            </div>
            {isTodayCompleted ? (
              <>
                <div className="text-lg font-extrabold text-slate-900 mt-1 flex items-center gap-2">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                  <span>{t('dashboard.shift_completed', 'Shift Completed • Day Closed')}</span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  {t('attendance.check_in', 'In')}: <strong className="text-slate-800">{todayAttendance?.checkIn}</strong> • {t('attendance.check_out', 'Out')}: <strong className="text-slate-800">{todayAttendance?.checkOut}</strong> • {t('attendance.duration', 'Duration')}:{' '}
                  <strong className={todayIndicators?.isShortHours ? 'text-orange-600 font-bold' : 'text-slate-800'}>
                    {todayIndicators?.actualWorkingMinutes !== null && todayIndicators?.actualWorkingMinutes !== undefined
                      ? formatDurationHM(todayIndicators.actualWorkingMinutes)
                      : (todayIndicators?.actualWorkingHoursLabel || todayAttendance?.workingHours || 'Closed')}
                  </strong>
                </p>
                {todayIndicators?.lateStatus && (
                  <div className="flex flex-wrap items-center gap-1.5 mt-2">
                    {todayIndicators.lateStatus === 'LATE' ? (
                      <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold leading-tight bg-yellow-100 text-yellow-900 border border-yellow-300">
                        Late · {formatLateDuration(todayIndicators.lateDurationMinutes)}
                      </span>
                    ) : (
                      <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium leading-tight bg-emerald-50 text-emerald-700 border border-emerald-200/80">
                        On time
                      </span>
                    )}
                  </div>
                )}
              </>
            ) : isTodayCheckedIn ? (
              <>
                <div className="text-lg font-extrabold text-slate-900 mt-1 flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full bg-emerald-500 animate-pulse"></span>
                  <span>{t('dashboard.checked_in_active', 'Checked In')} ({todayAttendance?.checkIn}) • {t('attendance.session_active', 'Working Session Active')}</span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Elapsed:{' '}
                  <strong className={todayIndicators?.isShortHours ? 'text-orange-600 font-bold' : 'text-slate-800'}>
                    {todayIndicators?.actualWorkingMinutes !== null && todayIndicators?.actualWorkingMinutes !== undefined
                      ? formatDurationHM(todayIndicators.actualWorkingMinutes)
                      : 'Ongoing'}
                  </strong>{' '}
                  • Shift Start: {officeStartTime} (On time by {graceCutoffLabel} IST)
                </p>
                <div className="flex flex-wrap items-center gap-1.5 mt-2">
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium leading-tight bg-sky-50 text-sky-700 border border-sky-200">
                    <span className="w-1.5 h-1.5 rounded-full bg-sky-500 animate-pulse"></span>
                    <span>Ongoing</span>
                  </span>
                  {todayIndicators?.lateStatus === 'LATE' ? (
                    <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold leading-tight bg-yellow-100 text-yellow-900 border border-yellow-300">
                      Late · {formatLateDuration(todayIndicators.lateDurationMinutes)}
                    </span>
                  ) : todayIndicators?.lateStatus === 'ON_TIME' ? (
                    <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium leading-tight bg-emerald-50 text-emerald-700 border border-emerald-200/80">
                      On time
                    </span>
                  ) : null}
                </div>
              </>
            ) : (
              <>
                <div className="text-lg font-extrabold text-slate-900 mt-1 flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full bg-slate-300"></span>
                  <span>{t('dashboard.not_checked_in', 'Not Checked In Yet')}</span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Shift Start: {systemSettings.officeStartTime || '10:00 AM'} • Record your check-in and check-out daily from here.
                </p>
              </>
            )}
          </div>

          <div className="flex items-center gap-3 self-start sm:self-auto">
            {isTodayCompleted ? (
              <div className="px-4 py-2 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-xl font-bold text-xs flex items-center gap-2 shadow-xs">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>{t('dashboard.day_closed', 'Completed / Day Closed')}</span>
              </div>
            ) : (
              <button
                onClick={toggleCheckIn}
                disabled={isSubmittingAttendance}
                className={`px-5 py-2 rounded-xl font-bold text-xs shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 ${
                  isTodayCheckedIn
                    ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-emerald-600/20'
                    : 'bg-amber-600 hover:bg-amber-500 text-white shadow-amber-600/20'
                }`}
              >
                {isTodayCheckedIn ? <UserCheck className="w-4 h-4" /> : <Clock className="w-4 h-4" />}
                <span>
                  {isSubmittingAttendance
                    ? (isTodayCheckedIn ? 'Checking Out...' : 'Checking In...')
                    : (isTodayCheckedIn ? t('dashboard.mark_check_out', 'Check Out') : t('dashboard.mark_check_in', 'Mark Check-In'))}
                </span>
              </button>
            )}

            <Link
              href="/dashboard"
              className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold text-xs flex items-center gap-1.5 transition-colors"
            >
              <span>{t('attendance.go_to_dashboard', 'Go to Dashboard')}</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-500 font-bold uppercase">{t('attendance.kpi.present_today', 'Present Today')}</div>
            <div className="text-2xl font-extrabold text-slate-900 mt-1">{presentCount}</div>
          </div>
          <CheckCircle2 className="w-7 h-7 text-emerald-500 opacity-80" />
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-500 font-bold uppercase">{t('attendance.kpi.late_arrivals', 'Late Arrivals')}</div>
            <div className="text-2xl font-extrabold text-amber-600 mt-1">{lateCount}</div>
          </div>
          <Clock className="w-7 h-7 text-amber-500 opacity-80" />
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-500 font-bold uppercase">{t('attendance.kpi.on_leave', 'On Leave')}</div>
            <div className="text-2xl font-extrabold text-blue-600 mt-1">{leaveCount}</div>
          </div>
          <CalendarDays className="w-7 h-7 text-blue-500 opacity-80" />
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-500 font-bold uppercase">{t('attendance.kpi.absent', 'Absent')}</div>
            <div className="text-2xl font-extrabold text-slate-400 mt-1">{absentCount}</div>
          </div>
          <UserX className="w-7 h-7 text-slate-400 opacity-80" />
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs mb-6 flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-2 text-xs font-bold text-slate-700">
          <Calendar className="w-4 h-4 text-slate-400" />
          <span>{t('common.labels.date', 'Date')}: Today ({todayStr} IST)</span>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 text-xs text-slate-500 font-bold">
            <Filter className="w-3.5 h-3.5 text-slate-400" /> {t('common.labels.status', 'Status')}:
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-700 focus:outline-none cursor-pointer"
          >
            <option value="ALL">{t('common.labels.all', 'All Statuses')} ({visibleAttendance.length})</option>
            <option value="Present">{t('status_present', 'Present')} ({presentCount})</option>
            <option value="Late">{t('status_late', 'Late')} ({lateCount})</option>
            <option value="On Leave">{t('status_on_leave', 'On Leave')} ({leaveCount})</option>
            <option value="Absent">{t('status_absent', 'Absent')} ({absentCount})</option>
          </select>
        </div>
      </div>

      {/* Attendance Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider">
              <tr>
                <th className="py-3.5 px-4">{t('employees.table.team_member', 'Team Member')}</th>
                <th className="py-3.5 px-4">{t('common.labels.date', 'Date')}</th>
                <th className="py-3.5 px-4">{t('attendance.table.checkin_time', 'Check-In Time')}</th>
                <th className="py-3.5 px-4">{t('attendance.table.checkout_time', 'Check-Out Time')}</th>
                <th className="py-3.5 px-4">{t('attendance.table.working_duration', 'Working Hours')}</th>
                <th className="py-3.5 px-4">Late Arrival</th>
                <th className="py-3.5 px-4">{t('common.labels.status', 'Status')}</th>
                {isAdmin && <th className="py-3.5 px-4">IP / System</th>}
                <th className="py-3.5 px-4 text-right">{t('attendance.table.action_audit', 'Action / Audit')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 font-medium text-slate-700">
              {filteredAttendance.map((item) => {
                const indicators = computeAttendanceIndicators(item, officeStartTime, nowMs, holidays);
                return (
                <tr key={item.id} className="hover:bg-slate-50/80 transition-colors">
                  <td className="py-3.5 px-4">
                    <div className="font-bold text-slate-900">{item.employeeName}</div>
                    <div className="text-[10px] text-slate-400 font-mono">{item.employeeId}</div>
                  </td>

                  <td className="py-3.5 px-4 text-slate-600 font-medium whitespace-nowrap">{item.date}</td>

                  <td className="py-3.5 px-4 font-bold text-slate-900 whitespace-nowrap">
                    {item.checkIn}
                  </td>

                  <td className="py-3.5 px-4 font-semibold text-slate-600 whitespace-nowrap">
                    {indicators.isOngoing ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-50 text-sky-700 border border-sky-200">
                        <span className="w-1.5 h-1.5 rounded-full bg-sky-500 animate-pulse"></span>
                        <span>Ongoing</span>
                      </span>
                    ) : (
                      item.checkOut
                    )}
                  </td>

                  <td className="py-3.5 px-4 align-middle whitespace-nowrap">
                    <span
                      className={
                        indicators.isShortHours
                          ? 'font-bold text-orange-600'
                          : 'font-semibold text-slate-800'
                      }
                      title={
                        indicators.isOngoing
                          ? 'Ongoing elapsed working time'
                          : indicators.isShortHours
                          ? 'Below 4h 30m'
                          : undefined
                      }
                    >
                      {indicators.actualWorkingMinutes !== null
                        ? formatDurationHM(indicators.actualWorkingMinutes)
                        : indicators.actualWorkingHoursLabel}
                    </span>
                  </td>

                  <td className="py-3.5 px-4 align-middle whitespace-nowrap">
                    {indicators.lateStatus === 'LATE' ? (
                      <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold leading-tight bg-yellow-100 text-yellow-900 border border-yellow-300 whitespace-nowrap">
                        Late · {formatLateDuration(indicators.lateDurationMinutes)}
                      </span>
                    ) : indicators.lateStatus === 'ON_TIME' ? (
                      <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium leading-tight bg-emerald-50 text-emerald-700 border border-emerald-200/80 whitespace-nowrap">
                        On time
                      </span>
                    ) : (
                      <span className="text-slate-300 text-xs font-mono">—</span>
                    )}
                  </td>

                  <td className="py-3.5 px-4">
                    <div className="flex flex-col gap-1 items-start">
                      <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap ${
                        item.status === 'Present'
                          ? 'bg-emerald-100 text-emerald-800'
                          : item.status === 'Late'
                          ? 'bg-yellow-100 text-yellow-900 border border-yellow-200'
                          : item.status === 'Half Day'
                          ? 'bg-orange-100 text-orange-900 border border-orange-200'
                          : item.status === 'On Leave'
                          ? 'bg-blue-100 text-blue-800'
                          : item.status === 'Holiday'
                          ? 'bg-purple-100 text-purple-800'
                          : item.status === 'Weekly Off'
                          ? 'bg-slate-100 text-slate-800'
                          : 'bg-rose-100 text-rose-800'
                      }`}>
                        {item.status}
                      </span>

                      {indicators.isHolidayWork && (
                        <span
                          className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold leading-tight bg-purple-100 text-purple-800 border border-purple-200 whitespace-nowrap"
                          title={indicators.holidayName ? `Worked on holiday: ${indicators.holidayName}` : 'Worked on holiday'}
                        >
                          Holiday Work{indicators.holidayName ? ` · ${indicators.holidayName}` : ''}
                        </span>
                      )}

                      {!indicators.isHolidayWork && indicators.isHoliday && indicators.holidayName && item.status !== 'Holiday' && (
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold leading-tight bg-purple-50 text-purple-700 border border-purple-200 whitespace-nowrap">
                          {indicators.holidayName}
                        </span>
                      )}

                      {/* Corrected Badge */}
                      {item.isCorrected && (
                        <button
                          type="button"
                          onClick={() => setSelectedAuditRecord(item)}
                          className="inline-flex items-center gap-1 text-[10px] font-bold text-blue-700 bg-blue-50 hover:bg-blue-100 px-2 py-0.5 rounded-md border border-blue-200/60 cursor-pointer transition-colors"
                          title="Click to view correction audit details"
                        >
                          <ShieldCheck className="w-3 h-3 text-blue-600" />
                          <span>Corrected</span>
                        </button>
                      )}
                    </div>
                  </td>

                  {/* Verification Column (Admin Only) */}
                  {isAdmin && (
                    <td className="py-3.5 px-4">
                      {(() => {
                        const inVer = parseVer(item.checkInVerification);
                        const outVer = parseVer(item.checkOutVerification);
                        const inBadge = getVerificationBadge(inVer, 'In');
                        const outBadge = item.checkOut && item.checkOut !== '-' ? getVerificationBadge(outVer, 'Out') : null;

                        if (!inBadge && !outBadge) {
                          return <span className="text-slate-300 text-xs font-mono">—</span>;
                        }

                        return (
                          <div className="flex flex-col gap-1 items-start">
                            {inBadge && (
                              <button
                                type="button"
                                onClick={() => setSelectedVerificationRecord(item)}
                                className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md border cursor-pointer transition-colors ${inBadge.badgeClass}`}
                                title="Click to view check-in verification details"
                              >
                                <span>{inBadge.icon}</span>
                                <span>{inBadge.label}</span>
                              </button>
                            )}
                            {outBadge && (
                              <button
                                type="button"
                                onClick={() => setSelectedVerificationRecord(item)}
                                className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md border cursor-pointer transition-colors ${outBadge.badgeClass}`}
                                title="Click to view check-out verification details"
                              >
                                <span>{outBadge.icon}</span>
                                <span>{outBadge.label}</span>
                              </button>
                            )}
                          </div>
                        );
                      })()}
                    </td>
                  )}

                  <td className="py-3.5 px-4 text-right">
                    {isAdmin ? (
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSelectedVerificationRecord(item)}
                          className="px-2 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-lg text-[11px] font-bold transition-colors inline-flex items-center gap-1 cursor-pointer border border-indigo-200/50"
                          title="View IP & system details"
                        >
                          <ShieldCheck className="w-3 h-3 text-indigo-600" />
                          <span>Details</span>
                        </button>
                        {item.isCorrected && (
                          <button
                            type="button"
                            onClick={() => setSelectedAuditRecord(item)}
                            className="px-2 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-lg text-[11px] font-bold transition-colors inline-flex items-center gap-1 cursor-pointer border border-blue-200/50"
                            title="View correction audit details"
                          >
                            <History className="w-3 h-3 text-blue-600" />
                            <span>Audit</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openCorrectionModal(item)}
                          className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-[11px] font-bold transition-colors inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Edit2 className="w-3 h-3 text-slate-500" />
                          <span>{t('attendance.btn.correct', 'Correct')}</span>
                        </button>
                      </div>
                    ) : (
                      <span className="text-slate-300 text-xs font-mono">-</span>
                    )}
                  </td>
                </tr>
              );
              })}
              {filteredAttendance.length === 0 && (
                <tr>
                  <td colSpan={isAdmin ? 9 : 8} className="py-12 text-center text-slate-400 font-medium">
                    No attendance records found for the selected filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </Shell>
  );
}
