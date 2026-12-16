import {
  getBiweeklyPeriod,
  getTwoCyclePeriod,
  parseLocalISO,
  DEFAULT_CYCLE_ANCHOR_ISO,
  getDaysInRange,
  formatDate,
} from './dateUtils';

export function getDefaultWorkdayOn(dateStr) {
  const dObj = new Date(`${dateStr}T12:00:00`);
  const dow = dObj.getDay(); // 0 Sun, 6 Sat
  return dow !== 0 && dow !== 6;
}

export function formatHoursClean(hoursFloat) {
  const mins = Math.max(0, Math.round((Number(hoursFloat) || 0) * 60));
  if (mins === 0) return '0m';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

export function estimateNetAmount(grossAmount, taxReservePct = 0, transferFeeFlat = 0) {
  const gross = Math.max(0, Number(grossAmount || 0));
  const pct = Math.min(60, Math.max(0, Number(taxReservePct || 0)));
  const fee = Math.max(0, Number(transferFeeFlat || 0));
  if (pct <= 0 && fee <= 0) return gross;
  const afterTax = gross * (1 - pct / 100);
  return Math.max(0, afterTax - fee);
}

/**
 * Simple, Honest Pay-Period & "Hours-Per-Day -> Goal" Projection Engine.
 * Separates:
 *   1) Prior cycle balance + today's earned so far
 *   2) Explicit remaining shift today (restOfTodayDollars, toggleable)
 *   3) Explicit future workdays stepper (activePlannedDays of calendarDaysRemainingAfterToday)
 */
export function computePayPeriodSnapshot({
  cycleMode = 'biweekly', // 'biweekly' (14d) | 'monthly' (2-cycle 28d)
  cycleAnchorISO = DEFAULT_CYCLE_ANCHOR_ISO,
  todayISO,
  mergedHistory = {},
  paycheckGoal = 600,
  effectiveRatePerMin = 0.11,
  opiRate,
  dailyHoursGoal = 8,
  priorCycleAdj = 0,
  plannedFutureDays = null,
  includeRestOfToday = true,
  simHoursPerDay = null,
  isAutoFitGoal = false,
  goals = [],
  paydayLagDays = 5,
  locale = 'en-US',
}) {
  const baseRate = Math.max(0.01, Number(opiRate ?? effectiveRatePerMin ?? 0.11));
  const safeDailyHours = Math.max(1, Number(dailyHoursGoal || 8));
  const safeGoal = Math.max(0, Number(paycheckGoal || 0));

  const refDate = parseLocalISO(todayISO) || new Date();
  const biweeklyPeriod = getBiweeklyPeriod(refDate, cycleAnchorISO);
  const period =
    cycleMode === 'monthly'
      ? getTwoCyclePeriod(refDate, cycleAnchorISO)
      : biweeklyPeriod;
  const days = getDaysInRange(period.start, period.end);
  const totalDays = Math.max(1, days.length);

  const rawTodayIdx = days.indexOf(todayISO);
  const todayIdx = rawTodayIdx >= 0 ? rawTodayIdx : totalDays - 1;

  let periodTalkSecondsSoFar = 0;
  let periodCallsSoFar = 0;
  let activeDaysWorked = 0;
  let earnedBeforeToday = 0;
  let completedPastDaysCount = 0;
  let completedPastEarnings = 0;

  const rawDayBars = days.map((dateStr, idx) => {
    const isFuture = idx > todayIdx;
    const isToday = idx === todayIdx;
    const entry = !isFuture ? mergedHistory[dateStr] : null;
    const earnings = entry ? Math.max(0, Number(entry.earnings || 0)) : 0;
    const seconds = entry ? Math.max(0, Number(entry.seconds || 0)) : 0;
    const callsCount = entry ? Math.max(0, Number(entry.callsCount || 0)) : 0;

    if (!isFuture) {
      periodTalkSecondsSoFar += seconds;
      periodCallsSoFar += callsCount;
      if (idx < todayIdx) {
        earnedBeforeToday += earnings;
        if (earnings >= 1 || seconds >= 300) {
          completedPastDaysCount += 1;
          completedPastEarnings += earnings;
        }
      }
      if (earnings >= 1 || seconds >= 300) {
        activeDaysWorked += 1;
      }
    }

    const dObj = new Date(`${dateStr}T12:00:00`);
    const weekdayShort = dObj.toLocaleDateString(locale, { weekday: 'narrow' });
    const weekdayName = dObj.toLocaleDateString(locale, { weekday: 'short' });
    const dayNum = dateStr.slice(8).replace(/^0/, '');
    const shiftSeconds = entry ? Math.max(0, Number(entry.shiftSeconds || 0)) : 0;

    return {
      date: dateStr,
      idx,
      dayNum,
      weekdayShort,
      weekdayName,
      isDefaultWeekday: isFuture ? getDefaultWorkdayOn(dateStr) : false,
      label: dObj.toLocaleDateString(locale, { month: 'short', day: 'numeric' }),
      shortDateWithDay: `${weekdayName}, ${dObj.toLocaleDateString(locale, {
        month: 'short',
        day: 'numeric',
      })}`,
      isToday,
      isFuture,
      earnings,
      seconds,
      shiftSeconds,
      callsCount,
    };
  });

  // Best worked day in this cycle so far
  let bestDayInCycle = null;
  for (const bar of rawDayBars) {
    if (!bar.isFuture && bar.earnings > 0) {
      if (!bestDayInCycle || bar.earnings > bestDayInCycle.earnings) {
        bestDayInCycle = { date: bar.date, label: bar.label, earnings: Number(bar.earnings.toFixed(2)) };
      }
    }
  }

  // Previous cycle earnings comparison (immediately preceding 14d or 28d period)
  const prevEnd = new Date(period.start.getTime() - 24 * 60 * 60 * 1000);
  const prevStart = new Date(period.start.getTime() - totalDays * 24 * 60 * 60 * 1000);
  const prevDays = getDaysInRange(prevStart, prevEnd);
  let prevCycleEarned = 0;
  for (const dStr of prevDays) {
    const e = mergedHistory[dStr];
    if (e && Number(e.earnings) > 0) {
      prevCycleEarned += Number(e.earnings);
    }
  }
  prevCycleEarned = Number(prevCycleEarned.toFixed(2));

  // Estimated payday (cycle end + paydayLagDays)
  const safeLag = Math.min(21, Math.max(0, Math.round(Number(paydayLagDays ?? 5))));
  const paydayDate = new Date(period.end.getTime() + safeLag * 24 * 60 * 60 * 1000);
  const paydayLabel = paydayDate.toLocaleDateString(locale, { month: 'short', day: 'numeric' });

  const todayEntry = rawDayBars[todayIdx] || { earnings: 0, seconds: 0, callsCount: 0 };

  // Separate prior cycle balance from today's shift.
  // Keep unrounded total internally so Auto-Fit shift countdown ticks smoothly
  // every second without stuttering/jumping whenever a penny rolls over.
  const priorCycleEarned = Math.max(0, earnedBeforeToday + Number(priorCycleAdj || 0));
  const unroundedPeriodEarnedSoFar = priorCycleEarned + todayEntry.earnings;
  const periodEarnedSoFar = Number(unroundedPeriodEarnedSoFar.toFixed(2));

  // Today's hours worked: use tracked/synced seconds only (never invent hours from a cycle dump)
  const todayHoursWorked = todayEntry.seconds > 0 ? todayEntry.seconds / 3600 : 0;
  // Dollar-equivalent progress today so boosted rates, bonuses, or portal earnings syncs
  // immediately reduce remaining hours needed for today's shift.
  const effectiveTodayProgressHours =
    baseRate > 0 ? Math.max(0, todayEntry.earnings / (60 * baseRate)) : todayHoursWorked;

  const calendarDaysRemainingAfterToday = Math.max(0, totalDays - 1 - todayIdx);

  // Future workdays stepper
  const defaultWeekdayCount = rawDayBars.filter(
    (b) => b.isFuture && b.isDefaultWeekday
  ).length;

  const activePlannedDays =
    plannedFutureDays !== null && plannedFutureDays !== undefined
      ? Math.min(calendarDaysRemainingAfterToday, Math.max(0, Math.round(plannedFutureDays)))
      : defaultWeekdayCount;

  const daysOffRemaining = Math.max(0, calendarDaysRemainingAfterToday - activePlannedDays);
  const canReachGoalCapacity = includeRestOfToday || activePlannedDays > 0;

  // Exact unrounded hours/day needed across remaining capacity to hit safeGoal cleanly
  const remainingNeeded = Math.max(0, safeGoal - unroundedPeriodEarnedSoFar);
  const neededTotalHours = baseRate > 0 ? remainingNeeded / (60 * baseRate) : 0;

  let exactHours = 0;
  if (remainingNeeded > 0.005 && canReachGoalCapacity) {
    if (includeRestOfToday) {
      const hWithToday = (neededTotalHours + effectiveTodayProgressHours) / (1 + activePlannedDays);
      exactHours =
        hWithToday >= effectiveTodayProgressHours
          ? hWithToday
          : activePlannedDays > 0
          ? neededTotalHours / activePlannedDays
          : effectiveTodayProgressHours;
    } else {
      exactHours = activePlannedDays > 0 ? neededTotalHours / activePlannedDays : 0;
    }
  }

  let activeSimHours =
    simHoursPerDay !== null && simHoursPerDay !== undefined
      ? Math.max(0.5, Number(simHoursPerDay))
      : safeDailyHours;

  const isAutoFitCapped = Boolean(
    isAutoFitGoal && remainingNeeded > 0.005 && exactHours > 16.001
  );

  if (isAutoFitGoal && remainingNeeded > 0.005 && canReachGoalCapacity && exactHours > 0) {
    activeSimHours = Math.min(16, Math.max(0.25, exactHours));
  }

  const rawShiftRemainingHours = Math.max(0, activeSimHours - effectiveTodayProgressHours);
  const unroundedRemainingTodayHours =
    safeGoal > 0 && remainingNeeded <= 0.005
      ? 0
      : safeGoal > 0 && neededTotalHours < rawShiftRemainingHours
        ? neededTotalHours
        : rawShiftRemainingHours;
  const unroundedRestOfTodayHours =
    includeRestOfToday && calendarDaysRemainingAfterToday >= 0
      ? unroundedRemainingTodayHours
      : 0;
  const unroundedRestOfTodayDollars = unroundedRestOfTodayHours * 60 * baseRate;
  const restOfTodayHours = Number(unroundedRestOfTodayHours.toFixed(2));
  const restOfTodayDollars = Number(unroundedRestOfTodayDollars.toFixed(2));

  const unroundedPerDayDollars = activeSimHours * 60 * baseRate;
  const perDayDollars = Number(unroundedPerDayDollars.toFixed(2));
  const unroundedFutureDaysDollars = activePlannedDays * unroundedPerDayDollars;
  const futureDaysDollars = Number(unroundedFutureDaysDollars.toFixed(2));

  const addedByPlan = Number(
    (unroundedRestOfTodayDollars + unroundedFutureDaysDollars).toFixed(2)
  );
  const projectedPaycheck = Number((periodEarnedSoFar + addedByPlan).toFixed(2));

  // Assign activePlannedDays to future weekdays first, then weekend days, for accurate ETA dates
  const plannedDaySet = new Set();
  const futureWeekdays = rawDayBars.filter((b) => b.isFuture && b.isDefaultWeekday);
  const futureWeekends = rawDayBars.filter((b) => b.isFuture && !b.isDefaultWeekday);
  for (const b of [...futureWeekdays, ...futureWeekends]) {
    if (plannedDaySet.size >= activePlannedDays) break;
    plannedDaySet.add(b.date);
  }

  let cumPlan = 0;
  const trajectory = rawDayBars.map((bar) => {
    if (bar.idx < todayIdx) {
      cumPlan += bar.earnings;
    } else if (bar.isToday) {
      cumPlan = priorCycleEarned + todayEntry.earnings + unroundedRestOfTodayDollars;
    } else if (plannedDaySet.has(bar.date)) {
      cumPlan += unroundedPerDayDollars;
    }
    return {
      date: bar.date,
      label: bar.label,
      shortDateWithDay: bar.shortDateWithDay,
      isToday: bar.isToday,
      isFuture: bar.isFuture,
      plan: Number(cumPlan.toFixed(2)),
    };
  });

  const hoursPerDayToHitGoal = Number(exactHours.toFixed(2));
  const hoursNeededFromNowOnly = Number(neededTotalHours.toFixed(1));

  // Exact Goal-Hit ETA (tolerate $0.50 rounding delta so auto-fit lands cleanly)
  const hitIdx = trajectory.findIndex((pt) => safeGoal > 0 && pt.plan >= safeGoal - 0.5);
  const rawShortfall = Math.max(0, safeGoal - projectedPaycheck);
  const shortfall = rawShortfall < 0.5 ? 0 : rawShortfall;
  const buffer = Math.max(0, projectedPaycheck - safeGoal);
  const extraHoursNeeded = baseRate > 0 ? Number((shortfall / (baseRate * 60)).toFixed(1)) : 0;

  const goalHit = {
    reached: hitIdx >= 0,
    alreadyHit: periodEarnedSoFar >= safeGoal && safeGoal > 0,
    idx: hitIdx,
    dateISO: hitIdx >= 0 ? trajectory[hitIdx].date : null,
    label: hitIdx >= 0 ? trajectory[hitIdx].shortDateWithDay : null,
    shortfall: Number(shortfall.toFixed(2)),
    buffer: Number(buffer.toFixed(2)),
    extraHoursNeeded,
  };

  // 3-segment runway percentages (clamped cleanly to 100%)
  const earnedGoalPct =
    safeGoal > 0 ? Math.min(100, (periodEarnedSoFar / safeGoal) * 100) : 100;
  const withTodayGoalPct =
    safeGoal > 0
      ? Math.min(100, ((periodEarnedSoFar + restOfTodayDollars) / safeGoal) * 100)
      : 100;
  const projectedGoalPct =
    safeGoal > 0 ? Math.min(100, (projectedPaycheck / safeGoal) * 100) : 100;

  const avgPerWorkedDay =
    completedPastDaysCount > 0
      ? completedPastEarnings / completedPastDaysCount
      : activeDaysWorked > 0
      ? periodEarnedSoFar / activeDaysWorked
      : todayEntry.earnings;

  // Map categorized sub-goals sequentially along the paycheck runway
  let runningTarget = 0;
  let remPrior = Math.max(0, priorCycleEarned);
  let remEarned = Math.max(0, periodEarnedSoFar);
  let remWithToday = Math.max(0, periodEarnedSoFar + unroundedRestOfTodayDollars);
  let remProjected = Math.max(0, projectedPaycheck);

  const goalMilestones = (Array.isArray(goals) ? goals : []).map((g) => {
    const cost = Math.max(0, Number(g.cost ?? g.amount ?? 0));
    const category = g.category || 'personal';
    runningTarget += cost;

    const priorFundedAmount = Math.max(0, Math.min(remPrior, cost));
    remPrior = Math.max(0, remPrior - priorFundedAmount);

    const earnedAmount = Math.max(0, Math.min(remEarned, cost));
    remEarned = Math.max(0, remEarned - earnedAmount);

    const todayFundedAmount = Math.max(0, earnedAmount - priorFundedAmount);

    const withTodayAmount = Math.max(0, Math.min(remWithToday, cost));
    remWithToday = Math.max(0, remWithToday - withTodayAmount);

    const projectedAmount = Math.max(0, Math.min(remProjected, cost));
    remProjected = Math.max(0, remProjected - projectedAmount);

    const earnedPct = cost > 0 ? Math.min(100, (earnedAmount / cost) * 100) : 100;
    const withTodayPct = cost > 0 ? Math.min(100, (withTodayAmount / cost) * 100) : 100;
    const projectedPct = cost > 0 ? Math.min(100, (projectedAmount / cost) * 100) : 100;
    const isFunded = cost > 0 && earnedAmount >= cost - 0.005;
    const finishesToday = !isFunded && cost > 0 && withTodayAmount >= cost - 0.005;
    const willUnlock = cost > 0 && projectedAmount >= cost - 0.005;

    const unlockIdx = trajectory.findIndex((pt) => pt.plan >= runningTarget - 0.005);
    const remainingDollars = Math.max(0, runningTarget - periodEarnedSoFar);
    const remainingTalkMins =
      effectiveRatePerMin > 0 ? Math.ceil(remainingDollars / effectiveRatePerMin) : 0;
    const shortfallFromPlan = Math.max(0, runningTarget - projectedPaycheck);

    return {
      ...g,
      cost,
      category,
      cumulativeTarget: Number(runningTarget.toFixed(2)),
      runwayPct: safeGoal > 0 ? Math.min(100, (runningTarget / safeGoal) * 100) : 0,
      earnedAmount: Number(earnedAmount.toFixed(2)),
      todayFundedAmount: Number(todayFundedAmount.toFixed(2)),
      withTodayAmount: Number(withTodayAmount.toFixed(2)),
      projectedAmount: Number(projectedAmount.toFixed(2)),
      earnedPct,
      withTodayPct,
      projectedPct,
      isFunded,
      finishesToday,
      willUnlock,
      unlockIdx,
      unlockLabel: unlockIdx >= 0 ? trajectory[unlockIdx].shortDateWithDay : null,
      remainingDollars: Number(remainingDollars.toFixed(2)),
      remainingTalkMins,
      shortfallFromPlan: Number(shortfallFromPlan.toFixed(2)),
    };
  });

  const activeGoal = goalMilestones.find((g) => !g.isFunded) || null;
  const totalAllocatedGoals = Number(runningTarget.toFixed(2));
  const fundedGoalsCount = goalMilestones.filter((g) => g.isFunded).length;
  const projectedUnlockedGoalsCount = goalMilestones.filter((g) => g.willUnlock).length;

  return {
    cycleMode,
    periodStartISO: period.startISO,
    periodEndISO: period.endISO,
    current14dStartISO: biweeklyPeriod.startISO,
    periodLabel: `${formatDate(period.start)} – ${formatDate(period.end)}`,
    totalDays,
    todayIdx,
    calendarDaysRemainingAfterToday,
    defaultWeekdayCount,
    activePlannedDays,
    plannedWorkdaysAfterToday: activePlannedDays,
    daysOffRemaining,
    paycheckGoal: safeGoal,
    priorCycleEarned: Number(priorCycleEarned.toFixed(2)),
    todayEarned: Number(todayEntry.earnings.toFixed(2)),
    todayHoursWorked: Number(todayHoursWorked.toFixed(2)),
    todayHoursWorkedLabel: formatHoursClean(todayHoursWorked),
    periodEarnedSoFar,
    periodTalkSecondsSoFar,
    periodCallsSoFar,
    activeDaysWorked,
    avgPerWorkedDay,
    bestDayInCycle,
    prevCycleEarned,
    prevCycleDeltaPct:
      prevCycleEarned >= 5
        ? Math.round(((periodEarnedSoFar - prevCycleEarned) / prevCycleEarned) * 100)
        : null,
    paydayLabel,
    baseRate,
    activeSimHours,
    activeSimHoursLabel: formatHoursClean(activeSimHours),
    isAutoFitGoal,
    isAutoFitCapped,
    canReachGoalCapacity,
    includeRestOfToday,
    rawRemainingTodayHours: Number(unroundedRemainingTodayHours.toFixed(2)),
    rawRemainingTodaySeconds: Math.max(0, Math.round(unroundedRemainingTodayHours * 3600)),
    rawRemainingTodayHoursLabel: formatHoursClean(unroundedRemainingTodayHours),
    restOfTodayHours,
    restOfTodayHoursLabel: formatHoursClean(unroundedRestOfTodayHours),
    restOfTodayDollars,
    perDayDollars,
    futureDaysDollars,
    addedByPlan,
    projectedPaycheck,
    earnedGoalPct,
    withTodayGoalPct,
    projectedGoalPct,
    exactHoursPerDayToHitGoal: exactHours,
    hoursPerDayToHitGoal,
    hoursPerDayLabel: formatHoursClean(exactHours),
    hoursNeededFromNowOnly,
    goalHit,
    goalMilestones,
    activeGoal,
    totalAllocatedGoals,
    fundedGoalsCount,
    projectedUnlockedGoalsCount,
    dayBars: rawDayBars,
    trajectory,
  };
}
