/**
 * Formats a Date object as YYYY-MM-DD in the user's LOCAL timezone
 * (avoids UTC rollover bug after 7 PM in Americas timezones).
 */
export function formatDateISO(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getTodayISO() {
  return formatDateISO(new Date());
}

export function getLast7DaysPeriod(date = new Date()) {
  const end = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const start = new Date(end);
  start.setDate(start.getDate() - 6);
  return { start, end };
}

export const DEFAULT_CYCLE_ANCHOR_ISO = '2026-02-21';

export function parseLocalISO(isoStr) {
  if (!isoStr || typeof isoStr !== 'string') return null;
  const parts = isoStr.split('-').map((n) => parseInt(n, 10));
  if (parts.length !== 3 || parts.some(isNaN)) return null;
  const [y, m, d] = parts;
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
  return dt;
}

function utcDayNumber(date) {
  return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000);
}

export function getBiweeklyPeriod(date = new Date(), anchorISO = DEFAULT_CYCLE_ANCHOR_ISO) {
  const anchor = parseLocalISO(anchorISO) || new Date(2026, 1, 21);
  const diffDays = utcDayNumber(date) - utcDayNumber(anchor);
  const cycleIndex = Math.floor(diffDays / 14);
  const start = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() + cycleIndex * 14);
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 13);
  return {
    start,
    end,
    startISO: formatDateISO(start),
    endISO: formatDateISO(end),
  };
}

export function getTwoCyclePeriod(date = new Date(), anchorISO = DEFAULT_CYCLE_ANCHOR_ISO) {
  const anchor = parseLocalISO(anchorISO) || new Date(2026, 1, 21);
  const diffDays = utcDayNumber(date) - utcDayNumber(anchor);
  const pairIndex = Math.floor(diffDays / 28);
  const start = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() + pairIndex * 28);
  const cycle2Start = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 14);
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 27);
  return {
    start,
    end,
    startISO: formatDateISO(start),
    cycle1StartISO: formatDateISO(start),
    cycle2StartISO: formatDateISO(cycle2Start),
    endISO: formatDateISO(end),
  };
}

export function getMonthlyPeriod(date = new Date()) {
  const year = date.getFullYear();
  const month = date.getMonth();
  const start = new Date(year, month, 1);
  const end = new Date(year, month + 1, 0);
  return {
    start,
    end,
    startISO: formatDateISO(start),
    endISO: formatDateISO(end),
  };
}

export function formatDate(date) {
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function getDaysInRange(start, end) {
  const days = [];
  const current = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  const last = new Date(end.getFullYear(), end.getMonth(), end.getDate());
  while (current <= last) {
    days.push(formatDateISO(current));
    current.setDate(current.getDate() + 1);
  }
  return days;
}

export function formatDurationHMS(totalSeconds) {
  const safe = Math.max(0, Math.floor(totalSeconds || 0));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatDurationCompact(totalSeconds) {
  const safe = Math.max(0, Math.floor(totalSeconds || 0));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) return mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h`;
  if (mins > 0) return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
  return `${secs}s`;
}
