import { getOfficeTodayDateStr } from './timezone';

const DAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

const SHORT_MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

export const DEFAULT_HOLIDAYS_2027 = [
  { id: 'hol-2027-01-26', date: '2027-01-26', name: 'Republic Day', dayOfWeek: 'Tuesday', isSunday: false },
  { id: 'hol-2027-03-22', date: '2027-03-22', name: 'Dhulivandan', dayOfWeek: 'Monday', isSunday: false },
  { id: 'hol-2027-05-01', date: '2027-05-01', name: 'Maharashtra Din / Labour Day', dayOfWeek: 'Saturday', isSunday: false },
  { id: 'hol-2027-08-15', date: '2027-08-15', name: 'Independence Day', dayOfWeek: 'Sunday', isSunday: true },
  { id: 'hol-2027-09-04', date: '2027-09-04', name: 'Ganesh Chaturthi', dayOfWeek: 'Saturday', isSunday: false },
  { id: 'hol-2027-10-09', date: '2027-10-09', name: 'Dusshera', dayOfWeek: 'Saturday', isSunday: false },
  { id: 'hol-2027-10-28', date: '2027-10-28', name: 'Narak Chaturdashi', dayOfWeek: 'Thursday', isSunday: false },
  { id: 'hol-2027-10-29', date: '2027-10-29', name: 'Lakshmipujan', dayOfWeek: 'Friday', isSunday: false },
  { id: 'hol-2027-10-30', date: '2027-10-30', name: 'Diwali Padwa', dayOfWeek: 'Saturday', isSunday: false },
  { id: 'hol-2027-10-31', date: '2027-10-31', name: 'Bhaubij', dayOfWeek: 'Sunday', isSunday: true },
];

export function isValidDateKey(dateStr) {
  if (typeof dateStr !== 'string') return false;
  const match = dateStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return false;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function normalizeDateKey(value) {
  if (!value) return null;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    const prefix = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
    if (prefix && isValidDateKey(prefix[1])) return prefix[1];
    const parsed = new Date(trimmed);
    return isNaN(parsed.getTime()) ? null : getOfficeTodayDateStr(parsed);
  }
  if (value instanceof Date && !isNaN(value.getTime())) {
    if (
      value.getUTCHours() === 0 &&
      value.getUTCMinutes() === 0 &&
      value.getUTCSeconds() === 0 &&
      value.getUTCMilliseconds() === 0
    ) {
      return value.toISOString().split('T')[0];
    }
    return getOfficeTodayDateStr(value);
  }
  return null;
}

export function getDayOfWeekIndex(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function getDayName(dateStr) {
  if (!isValidDateKey(dateStr)) return '';
  return DAY_NAMES[getDayOfWeekIndex(dateStr)] || '';
}

export function isSundayDate(dateStr) {
  if (!isValidDateKey(dateStr)) return false;
  return getDayOfWeekIndex(dateStr) === 0;
}

export function formatHolidayDateDisplay(dateStr) {
  const key = normalizeDateKey(dateStr);
  if (!key) return dateStr || '—';
  const [y, m, d] = key.split('-').map(Number);
  return `${d} ${SHORT_MONTHS[m - 1] || ''} ${y}`;
}

export function enrichHolidayEntry(entry) {
  const date = normalizeDateKey(entry?.date) || String(entry?.date || '');
  const valid = isValidDateKey(date);
  const dayIdx = valid ? getDayOfWeekIndex(date) : -1;
  return {
    id: entry?.id || `hol-${date}`,
    date,
    name: String(entry?.name || '').trim(),
    dayOfWeek: dayIdx >= 0 ? DAY_NAMES[dayIdx] : '',
    isSunday: dayIdx === 0,
  };
}

export function parseHolidayCalendar(rawValue) {
  let list;
  if (Array.isArray(rawValue)) {
    list = rawValue;
  } else if (rawValue === null || rawValue === undefined || rawValue === '') {
    list = DEFAULT_HOLIDAYS_2027;
  } else {
    try {
      const parsed = JSON.parse(rawValue);
      list = Array.isArray(parsed) ? parsed : DEFAULT_HOLIDAYS_2027;
    } catch {
      list = DEFAULT_HOLIDAYS_2027;
    }
  }

  const byDate = new Map();
  for (const item of list) {
    const key = normalizeDateKey(item?.date);
    const name = String(item?.name || '').trim();
    if (!key || !name) continue;
    if (!byDate.has(key)) {
      byDate.set(key, enrichHolidayEntry({ id: item?.id || `hol-${key}`, date: key, name }));
    }
  }

  return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
}

export function buildHolidayMap(holidays = []) {
  const map = new Map();
  for (const h of holidays) {
    const key = normalizeDateKey(h?.date);
    if (key) map.set(key, enrichHolidayEntry(h));
  }
  return map;
}

export function getHolidayForDate(value, holidays = []) {
  const key = normalizeDateKey(value);
  if (!key) return null;
  if (holidays instanceof Map) {
    return holidays.get(key) || null;
  }
  return holidays.find((h) => normalizeDateKey(h?.date) === key) || null;
}

export function getUpcomingHolidays(holidays = [], limit = 5, fromDate = new Date()) {
  const fromKey = normalizeDateKey(fromDate) || getOfficeTodayDateStr();
  return parseHolidayCalendar(holidays)
    .filter((h) => h.date >= fromKey)
    .slice(0, limit);
}

export function getHolidaysInRange(startDate, endDate, holidays = []) {
  const startKey = normalizeDateKey(startDate);
  const endKey = normalizeDateKey(endDate);
  if (!startKey || !endKey || endKey < startKey) return [];
  return parseHolidayCalendar(holidays).filter((h) => h.date >= startKey && h.date <= endKey);
}

export function calculateChargeableLeaveDays(startDate, endDate, holidays = []) {
  const startKey = normalizeDateKey(startDate);
  const endKey = normalizeDateKey(endDate);
  if (!startKey || !endKey || endKey < startKey) return 0;

  const holidaySet =
    holidays instanceof Set
      ? holidays
      : holidays instanceof Map
      ? new Set(holidays.keys())
      : new Set(parseHolidayCalendar(holidays).map((h) => h.date));

  const [sy, sm, sd] = startKey.split('-').map(Number);
  const [ey, em, ed] = endKey.split('-').map(Number);
  const cursor = new Date(Date.UTC(sy, sm - 1, sd));
  const limit = new Date(Date.UTC(ey, em - 1, ed));

  let chargeable = 0;
  while (cursor.getTime() <= limit.getTime()) {
    const dateKey = cursor.toISOString().split('T')[0];
    const isSun = cursor.getUTCDay() === 0;
    const isHol = holidaySet.has(dateKey);
    if (!isSun && !isHol) {
      chargeable++;
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return chargeable;
}

export function getMonthHolidayStats(year, monthIndex, holidays = []) {
  const totalDaysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const monthPrefix = `${year}-${String(monthIndex + 1).padStart(2, '0')}`;

  const sundayDates = new Set();
  for (let d = 1; d <= totalDaysInMonth; d++) {
    const dt = new Date(Date.UTC(year, monthIndex, d));
    if (dt.getUTCDay() === 0) {
      sundayDates.add(dt.toISOString().split('T')[0]);
    }
  }

  const normalized = parseHolidayCalendar(holidays);
  const monthHolidays = normalized.filter((h) => h.date.startsWith(`${monthPrefix}-`));
  const holidayDateSet = new Set(monthHolidays.map((h) => h.date));

  let holidaySundayOverlaps = 0;
  let nonSundayHolidays = 0;
  const overlappingDates = [];

  for (const h of monthHolidays) {
    if (sundayDates.has(h.date)) {
      holidaySundayOverlaps++;
      overlappingDates.push(h.date);
    } else {
      nonSundayHolidays++;
    }
  }

  const uniqueOffDays = new Set([...sundayDates, ...holidayDateSet]);
  const weeklyOffs = sundayDates.size - holidaySundayOverlaps;
  const scheduledWorkingDays = totalDaysInMonth - uniqueOffDays.size;

  return {
    totalDaysInMonth,
    totalSundays: sundayDates.size,
    sundayDates,
    registeredHolidays: monthHolidays.length,
    nonSundayHolidays,
    holidaySundayOverlaps,
    overlappingDates,
    uniqueOffDays,
    weeklyOffs,
    scheduledWorkingDays,
    monthHolidays,
    holidayDateSet,
  };
}
