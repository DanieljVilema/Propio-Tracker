/**
 * Multi-Slot Surge / Boosted Rate Window Engine
 *
 * Supports:
 * - Multiple surge windows per day (e.g. 2+ separate time frames in one shift)
 * - Retroactive surge application to logged calls on today OR any archived date
 * - Guaranteed start-time lock carry-over (calls started inside a 'start'-rule
 *   window keep 100% surge billing even after the window ends)
 * - Safe timezone conversion (Local, CT, ET, PT) without double-shifting on edit
 * - Both dot (0.13) and comma (0,13) decimal inputs
 */

export const SURGE_ZONE_OPTIONS = [
  { value: 'local', label: 'Local', iana: null },
  { value: 'CST', label: 'CT (Central)', iana: 'America/Chicago' },
  { value: 'EST', label: 'ET (Eastern)', iana: 'America/New_York' },
  { value: 'PST', label: 'PT (Pacific)', iana: 'America/Los_Angeles' },
];

export function parseDecimalInput(raw) {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : NaN;
  const normalized = String(raw ?? '')
    .trim()
    .replace(/\$/g, '')
    .replace(',', '.');
  if (!normalized) return NaN;
  const num = Number(normalized);
  return Number.isFinite(num) ? num : NaN;
}

export function hhmmToDateMs(hhmm, dateISO) {
  if (!hhmm || typeof hhmm !== 'string' || !hhmm.includes(':') || !dateISO) return null;
  const [hStr, mStr] = hhmm.split(':');
  const h = parseInt(hStr, 10);
  const m = parseInt(mStr, 10);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  const [y, mo, d] = dateISO.split('-').map((n) => parseInt(n, 10));
  if ([y, mo, d].some(Number.isNaN)) return null;
  return new Date(y, mo - 1, d, h, m, 0, 0).getTime();
}

export function addMinutesToHHMM(hhmm, addMins) {
  if (!hhmm || !hhmm.includes(':')) return hhmm;
  const [hStr, mStr] = hhmm.split(':');
  const total = Math.max(
    0,
    Math.min(23 * 60 + 59, parseInt(hStr, 10) * 60 + parseInt(mStr, 10) + addMins)
  );
  const nh = Math.floor(total / 60);
  const nm = total % 60;
  return `${String(nh).padStart(2, '0')}:${String(nm).padStart(2, '0')}`;
}

export function formatHHMM12h(hhmm) {
  if (!hhmm || typeof hhmm !== 'string' || !hhmm.includes(':')) return hhmm || '';
  const [hStr, mStr] = hhmm.split(':');
  const h = parseInt(hStr, 10);
  const m = parseInt(mStr, 10);
  if (Number.isNaN(h) || Number.isNaN(m)) return hhmm;
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${period}`;
}

export function getShortZoneTag(sourceZone) {
  if (sourceZone === 'CST') return 'CT';
  if (sourceZone === 'EST') return 'ET';
  if (sourceZone === 'PST') return 'PT';
  return 'Local';
}

export function convertZoneHHMMToLocal(hhmm, dateISO, sourceZone) {
  if (!hhmm || !hhmm.includes(':') || !sourceZone || sourceZone === 'local') return hhmm;
  const zoneMeta = SURGE_ZONE_OPTIONS.find((z) => z.value === sourceZone);
  const iana = zoneMeta?.iana || null;
  if (!iana || !dateISO) return hhmm;

  const [hStr, mStr] = hhmm.split(':');
  const [y, mo, d] = dateISO.split('-').map((n) => parseInt(n, 10));
  const h = parseInt(hStr, 10);
  const m = parseInt(mStr, 10);
  if ([y, mo, d, h, m].some(Number.isNaN)) return hhmm;

  const guessUtc = Date.UTC(y, mo - 1, d, h, m, 0);
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: iana,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date(guessUtc));
  const getP = (type) => parseInt(parts.find((p) => p.type === type)?.value || '0', 10);
  const zonedAsUtc = Date.UTC(
    getP('year'),
    getP('month') - 1,
    getP('day'),
    getP('hour') % 24,
    getP('minute'),
    0
  );
  const actualInstant = new Date(guessUtc + (guessUtc - zonedAsUtc));
  return `${String(actualInstant.getHours()).padStart(2, '0')}:${String(
    actualInstant.getMinutes()
  ).padStart(2, '0')}`;
}

export function getSingleWindowState(win, nowMs, todayISO) {
  if (!win || !win.dateISO) return { status: 'none', startMs: null, endMs: null };
  const startMs = hhmmToDateMs(win.startTime, win.dateISO);
  const endMs = hhmmToDateMs(win.endTime, win.dateISO);
  if (!startMs || !endMs || endMs <= startMs) return { status: 'none', startMs: null, endMs: null };

  if (win.dateISO < todayISO) return { status: 'expired', startMs, endMs };
  if (win.dateISO > todayISO) return { status: 'scheduled', startMs, endMs };

  if (nowMs >= startMs && nowMs < endMs) return { status: 'active', startMs, endMs };
  if (nowMs < startMs) return { status: 'scheduled', startMs, endMs };
  return { status: 'expired', startMs, endMs };
}

export function getDateISOFromMs(ms) {
  const d = new Date(ms);
  const y = d.getFullYear();
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${mo}-${day}`;
}

/**
 * Evaluates a call [startMs, endMs] against one or more surge windows on callDateISO.
 *
 * - 'start' rule (default): If startMs falls in [wStart, wEnd), 100% of the call's
 *   duration bills at that window's rate — even after wEnd passes!
 *   If multiple 'start' windows match, the highest rate wins.
 * - 'split' rule: Only overlapping seconds inside [wStart, wEnd) bill at that window's
 *   rate (supporting multiple overlapping split windows cleanly via interval sweep).
 */
export function computeCallEarningsWithWindows(
  startMs,
  endMs,
  baseRate,
  rateWindows,
  callDateISO
) {
  const safeEnd = Math.max(startMs, endMs);
  const totalSec = (safeEnd - startMs) / 1000;
  const list = Array.isArray(rateWindows) ? rateWindows : rateWindows ? [rateWindows] : [];

  if (!list.length || !callDateISO) {
    return {
      earnings: (totalSec / 60) * baseRate,
      boostedSec: 0,
      effectiveRate: baseRate,
      matchedWindow: null,
    };
  }

  const dayWindows = list
    .filter((w) => w && w.dateISO === callDateISO)
    .map((w) => {
      const wStart = hhmmToDateMs(w.startTime, callDateISO);
      const wEnd = hhmmToDateMs(w.endTime, callDateISO);
      const rate = Number(w.rate || baseRate);
      return {
        ...w,
        wStart,
        wEnd,
        rate,
        rule: w.rule === 'split' ? 'split' : 'start',
      };
    })
    .filter((w) => w.wStart && w.wEnd && w.wEnd > w.wStart);

  if (!dayWindows.length) {
    return {
      earnings: (totalSec / 60) * baseRate,
      boostedSec: 0,
      effectiveRate: baseRate,
      matchedWindow: null,
    };
  }

  // 1. Check start-time (full-call) windows first — highest rate wins on overlap
  const matchingStartWindows = dayWindows
    .filter((w) => w.rule === 'start' && startMs >= w.wStart && startMs < w.wEnd)
    .sort((a, b) => b.rate - a.rate);

  if (matchingStartWindows.length > 0) {
    const winner = matchingStartWindows[0];
    return {
      earnings: (totalSec / 60) * winner.rate,
      boostedSec: totalSec,
      effectiveRate: winner.rate,
      matchedWindow: winner,
    };
  }

  // 2. Check split-overlap windows via exact boundary sweep
  const splitWindows = dayWindows.filter((w) => w.rule === 'split');
  if (!splitWindows.length || totalSec <= 0) {
    return {
      earnings: (totalSec / 60) * baseRate,
      boostedSec: 0,
      effectiveRate: baseRate,
      matchedWindow: null,
    };
  }

  const pointsSet = new Set([startMs, safeEnd]);
  splitWindows.forEach((w) => {
    if (w.wStart > startMs && w.wStart < safeEnd) pointsSet.add(w.wStart);
    if (w.wEnd > startMs && w.wEnd < safeEnd) pointsSet.add(w.wEnd);
  });
  const points = [...pointsSet].sort((a, b) => a - b);

  let earnings = 0;
  let boostedSec = 0;
  let primarySplitMatch = null;

  for (let i = 0; i < points.length - 1; i += 1) {
    const segStart = points[i];
    const segEnd = points[i + 1];
    const segSec = (segEnd - segStart) / 1000;
    if (segSec <= 0) continue;

    const mid = (segStart + segEnd) / 2;
    let bestWin = null;
    for (const w of splitWindows) {
      if (mid >= w.wStart && mid < w.wEnd) {
        if (!bestWin || w.rate > bestWin.rate) bestWin = w;
      }
    }

    if (bestWin) {
      earnings += (segSec / 60) * bestWin.rate;
      boostedSec += segSec;
      if (!primarySplitMatch || bestWin.rate > primarySplitMatch.rate) {
        primarySplitMatch = bestWin;
      }
    } else {
      earnings += (segSec / 60) * baseRate;
    }
  }

  const effectiveRate = totalSec > 0 ? (earnings / totalSec) * 60 : baseRate;
  return {
    earnings,
    boostedSec,
    effectiveRate,
    matchedWindow: boostedSec > 0 ? primarySplitMatch : null,
  };
}

/**
 * Checks whether a logged call qualifies for a specific surge window and computes
 * its updated rate & earnings if applied.
 */
export function evaluateCallAgainstWindow(call, dateISO, win, getBaseRateFn) {
  if (!call || !win || !call.startTimeMs) return null;
  const baseRate = getBaseRateFn(call.type || 'OPI');
  const durationSec = Math.max(0, Number(call.durationSec || 0));
  const billedEndMs = call.startTimeMs + durationSec * 1000;
  const calc = computeCallEarningsWithWindows(
    call.startTimeMs,
    billedEndMs,
    baseRate,
    [win],
    dateISO
  );
  if (calc.boostedSec <= 0) return null;
  return {
    ...call,
    surge: true,
    rate: Number(calc.effectiveRate.toFixed(4)),
    earnings: calc.earnings,
    surgeWindowId: win.id || null,
  };
}

/**
 * Live preview for the Surge Window form: counts how many existing calls on `dateISO`
 * fall inside `candidateWindow` and computes the net dollar change.
 */
export function previewWindowCallImpact(calls, dateISO, candidateWindow, getBaseRateFn) {
  if (!Array.isArray(calls) || !calls.length || !candidateWindow || !dateISO) {
    return { matchedCount: 0, deltaDollars: 0, projectedSurgeTotal: 0 };
  }
  let matchedCount = 0;
  let deltaDollars = 0;
  let projectedSurgeTotal = 0;

  calls.forEach((c) => {
    const updated = evaluateCallAgainstWindow(c, dateISO, candidateWindow, getBaseRateFn);
    if (updated) {
      matchedCount += 1;
      deltaDollars += updated.earnings - Number(c.earnings || 0);
      projectedSurgeTotal += updated.earnings;
    }
  });

  return { matchedCount, deltaDollars, projectedSurgeTotal };
}

/**
 * Applies a surge window retroactively to all qualifying calls on `dateISO`.
 * Non-matching calls remain untouched.
 */
export function applyWindowToCalls(calls, dateISO, targetWindow, getBaseRateFn) {
  if (!Array.isArray(calls) || !calls.length || !targetWindow) {
    return { updatedCalls: calls || [], changedCount: 0, deltaDollars: 0 };
  }
  let changedCount = 0;
  let deltaDollars = 0;

  const updatedCalls = calls.map((c) => {
    const next = evaluateCallAgainstWindow(c, dateISO, targetWindow, getBaseRateFn);
    if (!next) return c;
    changedCount += 1;
    deltaDollars += next.earnings - Number(c.earnings || 0);
    return next;
  });

  return { updatedCalls, changedCount, deltaDollars };
}

/**
 * Reverts calls that matched a deleted window by re-evaluating them against the
 * remaining windows on that date (falling back to baseRate if no other window covers them).
 */
export function revertCallsForDeletedWindow(
  calls,
  dateISO,
  deletedWindow,
  remainingWindows,
  getBaseRateFn
) {
  if (!Array.isArray(calls) || !calls.length || !deletedWindow) {
    return { updatedCalls: calls || [], changedCount: 0, deltaDollars: 0 };
  }
  let changedCount = 0;
  let deltaDollars = 0;

  const updatedCalls = calls.map((c) => {
    const matchedDeleted = evaluateCallAgainstWindow(c, dateISO, deletedWindow, getBaseRateFn);
    if (!matchedDeleted) return c;
    const baseRate = getBaseRateFn(c.type || 'OPI');
    const durationSec = Math.max(0, Number(c.durationSec || 0));
    const billedEndMs = c.startTimeMs + durationSec * 1000;
    const recalc = computeCallEarningsWithWindows(
      c.startTimeMs,
      billedEndMs,
      baseRate,
      remainingWindows,
      dateISO
    );
    changedCount += 1;
    deltaDollars += recalc.earnings - Number(c.earnings || 0);
    return {
      ...c,
      surge: recalc.boostedSec > 0,
      rate: Number(recalc.effectiveRate.toFixed(4)),
      earnings: recalc.earnings,
      surgeWindowId: recalc.matchedWindow?.id || null,
    };
  });

  return { updatedCalls, changedCount, deltaDollars };
}
