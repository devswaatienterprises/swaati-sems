import { TIMEZONE, getOfficeTodayDateStr } from './timezone';
import { getHolidayForDate } from './holidays';

// Working hours indicator threshold: less than 4 hours 30 minutes (270 minutes)
export const SHORT_HOURS_THRESHOLD_MINUTES = 270;

// Late arrival grace period: 20 minutes after configured office start time (Asia/Kolkata)
export const LATE_GRACE_PERIOD_MINUTES = 20;

export function parseShiftTimeToMinutes(timeStr, fallbackMinutes = -1) {
  if (!timeStr || typeof timeStr !== 'string') return fallbackMinutes;
  const trimmed = timeStr.trim();
  const match12 = trimmed.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (match12) {
    let hour = parseInt(match12[1], 10);
    const minute = parseInt(match12[2], 10);
    const meridiem = match12[3].toUpperCase();
    if (meridiem === 'PM' && hour !== 12) hour += 12;
    if (meridiem === 'AM' && hour === 12) hour = 0;
    return hour * 60 + minute;
  }
  const match24 = trimmed.match(/^(\d{1,2}):(\d{2})$/);
  if (match24) {
    const hour = parseInt(match24[1], 10);
    const minute = parseInt(match24[2], 10);
    if (hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59) {
      return hour * 60 + minute;
    }
  }
  return fallbackMinutes;
}

export function getISTMinutesFromMidnight(date) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const hour = parseInt(parts.find((p) => p.type === 'hour')?.value || '0', 10) % 24;
  const minute = parseInt(parts.find((p) => p.type === 'minute')?.value || '0', 10);
  return hour * 60 + minute;
}

export function getISTDayOfWeek(date) {
  const dateStr = getOfficeTodayDateStr(date);
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function formatDurationHM(totalMinutes) {
  if (totalMinutes === null || totalMinutes === undefined || !Number.isFinite(totalMinutes)) {
    return '—';
  }
  const safe = Math.max(0, Math.floor(totalMinutes));
  const hours = Math.floor(safe / 60);
  const mins = safe % 60;
  return `${hours}h ${String(mins).padStart(2, '0')}m`;
}

export function formatLateDuration(lateMinutes) {
  if (!lateMinutes || !Number.isFinite(lateMinutes) || lateMinutes <= 0) return '';
  const safe = Math.floor(lateMinutes);
  if (safe < 60) return `${safe}m`;
  const hours = Math.floor(safe / 60);
  const mins = safe % 60;
  return `${hours}h ${String(mins).padStart(2, '0')}m`;
}

function buildISTDateFromTime(istDateStr, timeStr) {
  if (!istDateStr || !timeStr || typeof timeStr !== 'string') return null;
  const trimmed = timeStr.trim();
  if (!trimmed || trimmed === '-' || trimmed.startsWith('Auto-Closed')) return null;

  if (trimmed.includes('T')) {
    const isoDate = new Date(trimmed);
    return isNaN(isoDate.getTime()) ? null : isoDate;
  }

  const mins = parseShiftTimeToMinutes(trimmed, -1);
  if (mins < 0) return null;

  const hh = String(Math.floor(mins / 60)).padStart(2, '0');
  const mm = String(mins % 60).padStart(2, '0');
  const constructed = new Date(`${istDateStr}T${hh}:${mm}:00+05:30`);
  return isNaN(constructed.getTime()) ? null : constructed;
}

/**
 * Pure read-only calculation of working-hours and late-arrival indicators in Asia/Kolkata (IST).
 * Uses backend-computed timestamps when available so non-admin users never need IP/device fields.
 * Never mutates records and has zero connection to payroll/salary logic.
 */
export function computeAttendanceIndicators(record, configuredOfficeStartTime = '10:00 AM', nowMs = Date.now(), holidays = null) {
  const effectiveOfficeStart = record?.officeStartTime || configuredOfficeStartTime || '10:00 AM';
  const officeStartMinutes = parseShiftTimeToMinutes(effectiveOfficeStart, 600);
  const now = new Date(nowMs);
  const todayIST = getOfficeTodayDateStr(now);
  const attDateStr = typeof record?.date === 'string' && /^\d{4}-\d{2}-\d{2}/.test(record.date)
    ? record.date.slice(0, 10)
    : '';
  const matchedHoliday = attDateStr && holidays ? getHolidayForDate(attDateStr, holidays) : null;
  const isHolidayRecord = Boolean(
    record?.isHoliday || matchedHoliday || record?.attendanceStatus === 'HOLIDAY' || record?.status === 'Holiday'
  );
  const holidayName = record?.holidayName || matchedHoliday?.name || null;

  const checkInRaw = typeof record?.checkIn === 'string' ? record.checkIn.trim() : '';
  const checkOutRaw = typeof record?.checkOut === 'string' ? record.checkOut.trim() : '';
  const hasCheckIn = Boolean(checkInRaw && checkInRaw !== '-');
  const isAutoClosed = checkOutRaw.startsWith('Auto-Closed');
  const hasCheckOut = Boolean(checkOutRaw && checkOutRaw !== '-' && !isAutoClosed);
  const isHolidayWork = Boolean(isHolidayRecord && hasCheckIn);

  const checkInDate = hasCheckIn
    ? (record?.checkInTimestamp && !isNaN(new Date(record.checkInTimestamp).getTime())
        ? new Date(record.checkInTimestamp)
        : buildISTDateFromTime(attDateStr, checkInRaw))
    : null;

  const checkOutDate = hasCheckOut
    ? (record?.checkOutTimestamp && !isNaN(new Date(record.checkOutTimestamp).getTime())
        ? new Date(record.checkOutTimestamp)
        : buildISTDateFromTime(attDateStr, checkOutRaw))
    : null;

  // Late arrival indicator (20-minute grace period, Asia/Kolkata, Sunday & registered holidays exempted)
  let lateStatus = null;
  let isLateArrival = false;
  let lateDurationMinutes = 0;

  if (hasCheckIn) {
    let checkInMinutesIST = null;
    let isSunday = false;

    if (checkInDate) {
      checkInMinutesIST = getISTMinutesFromMidnight(checkInDate);
      isSunday = getISTDayOfWeek(checkInDate) === 0;
    } else {
      const parsedMins = parseShiftTimeToMinutes(checkInRaw, -1);
      if (parsedMins >= 0) {
        checkInMinutesIST = parsedMins;
        if (attDateStr) {
          const [y, m, d] = attDateStr.split('-').map(Number);
          isSunday = new Date(Date.UTC(y, m - 1, d)).getUTCDay() === 0;
        }
      }
    }

    if (checkInMinutesIST !== null) {
      const diff = checkInMinutesIST - officeStartMinutes;
      if (!isSunday && !isHolidayRecord && diff > LATE_GRACE_PERIOD_MINUTES) {
        isLateArrival = true;
        lateDurationMinutes = diff;
        lateStatus = 'LATE';
      } else {
        isLateArrival = false;
        lateDurationMinutes = 0;
        lateStatus = 'ON_TIME';
      }
    }
  }

  // Working hours indicator (actual check-in to check-out, or live elapsed for ongoing today)
  const isOngoing = Boolean(
    hasCheckIn && !hasCheckOut && !isAutoClosed && attDateStr === todayIST && checkInDate
  );

  let actualWorkingMinutes = null;
  let actualWorkingHoursLabel = '—';

  if (isOngoing && checkInDate) {
    const elapsedMs = Math.max(0, now.getTime() - checkInDate.getTime());
    actualWorkingMinutes = Math.floor(elapsedMs / 60000);
    actualWorkingHoursLabel = `${formatDurationHM(actualWorkingMinutes)} (Ongoing)`;
  } else if (hasCheckIn && hasCheckOut && checkInDate && checkOutDate) {
    const diffMs = Math.max(0, checkOutDate.getTime() - checkInDate.getTime());
    actualWorkingMinutes = Math.floor(diffMs / 60000);
    actualWorkingHoursLabel = formatDurationHM(actualWorkingMinutes);
  } else if (isHolidayRecord && !hasCheckIn) {
    actualWorkingHoursLabel = 'Holiday';
  } else if (typeof record?.actualWorkingMinutes === 'number') {
    actualWorkingMinutes = record.actualWorkingMinutes;
    actualWorkingHoursLabel = formatDurationHM(actualWorkingMinutes);
  } else if (isAutoClosed) {
    actualWorkingHoursLabel = 'Missing Check-Out';
  } else if (hasCheckIn && !hasCheckOut) {
    actualWorkingHoursLabel = 'Missing Check-Out';
  } else if (typeof record?.workingHours === 'string' && record.workingHours.trim()) {
    actualWorkingHoursLabel = record.workingHours;
  }

  const isShortHours =
    !isHolidayRecord &&
    actualWorkingMinutes !== null &&
    actualWorkingMinutes < SHORT_HOURS_THRESHOLD_MINUTES;

  // Late cutoff label (e.g. "10:20 AM") in Asia/Kolkata
  const cutoffTotal = (officeStartMinutes + LATE_GRACE_PERIOD_MINUTES) % (24 * 60);
  const cutoffHour24 = Math.floor(cutoffTotal / 60);
  const cutoffMin = cutoffTotal % 60;
  const cutoffPeriod = cutoffHour24 >= 12 ? 'PM' : 'AM';
  const cutoffHour12 = cutoffHour24 % 12 === 0 ? 12 : cutoffHour24 % 12;
  const graceCutoffLabel = `${String(cutoffHour12).padStart(2, '0')}:${String(cutoffMin).padStart(2, '0')} ${cutoffPeriod}`;

  return {
    officeStartTime: effectiveOfficeStart,
    gracePeriodMinutes: LATE_GRACE_PERIOD_MINUTES,
    graceCutoffLabel,
    actualWorkingMinutes,
    actualWorkingHoursLabel,
    isOngoing,
    isShortHours,
    lateStatus,
    isLateArrival,
    lateDurationMinutes,
    isHoliday: isHolidayRecord,
    holidayName,
    isHolidayWork,
  };
}
