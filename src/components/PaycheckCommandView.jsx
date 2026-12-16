import React, { useState, useMemo } from 'react';
import {
  Phone,
  PhoneOff,
  Video,
  Mic,
  Zap,
  XCircle,
  Check,
  X,
  Pencil,
  Download,
  Trash2,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  Timer,
  Minus,
  Plus,
  Calendar,
  Cpu,
  PictureInPicture2,
  BarChart3,
  Clock,
  Pause,
  Play,
  Coffee,
  Activity,
  DollarSign,
  PhoneCall,
} from 'lucide-react';
import { GoalList } from './GoalList';
import {
  computePayPeriodSnapshot,
  formatHoursClean,
  estimateNetAmount,
} from '../utils/payPeriodEngine';
import { getStrings } from '../utils/i18n';
import {
  SURGE_ZONE_OPTIONS,
  parseDecimalInput,
  addMinutesToHHMM,
  convertZoneHHMMToLocal,
  formatHHMM12h,
  getShortZoneTag,
  getSingleWindowState,
  previewWindowCallImpact,
} from '../utils/rateWindowEngine';
import {
  formatDurationHMS,
  formatDurationCompact,
  DEFAULT_CYCLE_ANCHOR_ISO,
  getBiweeklyPeriod,
  getTwoCyclePeriod,
  parseLocalISO,
  formatDate,
} from '../utils/dateUtils';

function formatHoursMinutes(totalMins) {
  const safe = Math.max(0, Math.round(totalMins || 0));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

function getDefaultWindowTimes() {
  const now = new Date();
  const start = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const endObj = new Date(now.getTime() + 60 * 60 * 1000);
  const end = `${String(endObj.getHours()).padStart(2, '0')}:${String(endObj.getMinutes()).padStart(2, '0')}`;
  return { start, end };
}

function FintechMoney({ amount, size = '3rem', color = '#f8fafc', showThirdDigit = false }) {
  const safe = Math.max(0, Number(amount || 0));
  const formatted = safe.toFixed(showThirdDigit ? 3 : 2);
  const [dollars, frac] = formatted.split('.');
  const cents = frac.slice(0, 2);
  const third = showThirdDigit ? frac.slice(2, 3) : '';
  return (
    <span
      className="font-mono"
      style={{
        fontSize: size,
        fontWeight: 700,
        letterSpacing: '-0.04em',
        lineHeight: 1,
        color,
      }}
    >
      <span style={{ opacity: 0.45, fontWeight: 500, marginRight: '2px' }}>$</span>
      {dollars}
      <span style={{ fontSize: '0.54em', color: 'var(--text-muted)', fontWeight: 600 }}>
        .{cents}
      </span>
      {showThirdDigit && (
        <span style={{ fontSize: '0.42em', color: 'var(--text-muted)', opacity: 0.58, fontWeight: 600 }}>
          {third}
        </span>
      )}
    </span>
  );
}

function ShiftProgressRing({ pct = 0, isSurge = false, isCallActive = false, speedLabel = '' }) {
  const clamped = Math.max(0, Math.min(100, Number(pct || 0)));
  const r = 46;
  const circ = 2 * Math.PI * r;
  // 270-degree minimal digital cluster arc (leaves clean open mouth at the bottom for speed)
  const arcLen = circ * 0.75;
  const fillLen = arcLen * (clamped / 100);
  const strokeColor = isSurge ? '#fbbf24' : clamped >= 100 ? '#4ade80' : isCallActive ? '#2dd4bf' : '#22c55e';

  return (
    <div className="ring-svg-wrap" title={`${Math.round(clamped)}% of today's talk goal`}>
      <svg width="116" height="116" viewBox="0 0 116 116" aria-hidden="true">
        <circle
          cx="58"
          cy="58"
          r={r}
          fill="none"
          stroke="rgba(148, 163, 184, 0.16)"
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray={`${arcLen} ${circ}`}
          transform="rotate(135 58 58)"
        />
        <circle
          cx="58"
          cy="58"
          r={r}
          fill="none"
          stroke={strokeColor}
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray={`${fillLen} ${circ}`}
          transform="rotate(135 58 58)"
          style={{
            transition: 'stroke-dasharray 0.4s ease, stroke 0.25s ease',
            filter: isCallActive || isSurge ? `drop-shadow(0 0 6px ${strokeColor}66)` : 'none',
          }}
        />
      </svg>
      <div className="ring-svg-center" style={{ paddingTop: '2px' }}>
        <span
          className="font-mono"
          style={{ fontSize: '1.38rem', fontWeight: 800, color: strokeColor, lineHeight: 1 }}
        >
          {Math.round(clamped)}%
        </span>
        <span style={{ fontSize: '0.58rem', color: 'var(--text-muted)', marginTop: '3px', fontWeight: 700, letterSpacing: '0.06em' }}>
          TODAY
        </span>
        {speedLabel && (
          <span
            className="font-mono"
            style={{
              position: 'absolute',
              bottom: '6px',
              fontSize: '0.64rem',
              fontWeight: 700,
              color: isSurge ? '#fbbf24' : isCallActive ? '#4ade80' : 'var(--text-muted)',
            }}
          >
            {speedLabel}
          </span>
        )}
      </div>
    </div>
  );
}

export function PaycheckCommandView({
  todayISO,
  lang = 'en',
  totalEarnedToday,
  totalSecondsToday,
  todaySurgeBonusDollars = 0,
  onlineShiftSeconds = 0,
  isShiftOnline = false,
  waitingSeconds = 0,
  nowMs = 0,
  onToggleShiftOnline,
  onAdjustShiftSeconds,
  onSetExactShiftSeconds,
  onResetShiftOnly,
  onTrimIdleKeepOnline,
  onTrimIdleAndPause,
  localDailyHistory,
  payPeriodSnap,
  callsToday,
  callHistoryByDate = {},
  isCallActive,
  activeCallType,
  isActiveCallBoosted = false,
  activeCallEffectiveRate = null,
  activeCallMatchedWindow = null,
  rateWindows = [],
  clockMs = 0,
  onSaveRateWindow,
  onApplyRateWindow,
  onExtendRateWindow,
  onDeleteRateWindow,
  currentSessionEarnings,
  durationSeconds,
  settings,
  onUpdateSettings,
  onChangeCycleAnchor,
  onSetCycleGoal,
  onSyncPortalProgress,
  hasUnassignedTodayHoursHint = false,
  goals,
  verifyingCall,
  bridgeConnected = false,
  isAutoArmed = true,
  isBuddyOpen = false,
  onOpenBuddy,
  onOpenAutoModal,
  onOpenSettings,
  onStartManualCall,
  onSwitchActiveCallType,
  onStopCall,
  onDiscardActiveCall,
  onAddMissedCall,
  onEditLoggedCall,
  onDeleteLoggedCall,
  onAddGoal,
  onEditGoal,
  onReorderGoal,
  onDeleteGoal,
  simHoursPerDay,
  isAutoFitGoal = false,
  includeRestOfToday = true,
  hasCustomProjection = false,
  onChangePlannedFutureDays,
  onToggleIncludeRestOfToday,
  onChangeSimHours,
  onEnableAutoFit,
  onResetProjection,
}) {
  const [syncPanelLocation, setSyncPanelLocation] = useState(null);
  const [syncCycleDraft, setSyncCycleDraft] = useState('');
  const [syncHoursDraft, setSyncHoursDraft] = useState('0');
  const [syncMinsDraft, setSyncMinsDraft] = useState('0');

  const [showRateWindowForm, setShowRateWindowForm] = useState(false);
  const [editingWindowId, setEditingWindowId] = useState(null);
  const [confirmDeleteWindowId, setConfirmDeleteWindowId] = useState(null);
  const [winDateDraft, setWinDateDraft] = useState(todayISO);
  const [showShiftEditor, setShowShiftEditor] = useState(false);
  const [shiftEditHrs, setShiftEditHrs] = useState('0');
  const [shiftEditMins, setShiftEditMins] = useState('0');
  const [winStartDraft, setWinStartDraft] = useState('09:30');
  const [winEndDraft, setWinEndDraft] = useState('10:30');
  const [winRateDraft, setWinRateDraft] = useState(String(settings.surgeRate || 0.14));
  const [winZoneDraft, setWinZoneDraft] = useState('local');
  const [winRuleDraft, setWinRuleDraft] = useState('start');
  const [winApplyExisting, setWinApplyExisting] = useState(true);
  const [winError, setWinError] = useState('');
  const [winFeedback, setWinFeedback] = useState('');

  const [editingMainGoal, setEditingMainGoal] = useState(false);
  const [mainGoalDraft, setMainGoalDraft] = useState('');

  const [bottomTab, setBottomTab] = useState('calls'); // 'calls' | 'peaks'
  const [selectedLogDateISO, setSelectedLogDateISO] = useState(todayISO);
  const [showAddCallForm, setShowAddCallForm] = useState(false);
  const [missedMinsDraft, setMissedMinsDraft] = useState('');
  const [missedTypeDraft, setMissedTypeDraft] = useState('OPI');
  const [missedSurgeDraft, setMissedSurgeDraft] = useState(false);
  const [missedSurgeRateDraft, setMissedSurgeRateDraft] = useState(
    String(settings.surgeRate || 0.14)
  );
  const [missedTimeDraft, setMissedTimeDraft] = useState('');
  const [showScheduleEditor, setShowScheduleEditor] = useState(false);
  const [showPacePlanner, setShowPacePlanner] = useState(false);
  const [dismissedBreakNudge, setDismissedBreakNudge] = useState(false);
  const [editingCallId, setEditingCallId] = useState(null);
  const [editCallMins, setEditCallMins] = useState('');
  const [editCallType, setEditCallType] = useState('OPI');
  const [editCallSurge, setEditCallSurge] = useState(false);
  const [editCallSurgeRate, setEditCallSurgeRate] = useState(String(settings.surgeRate || 0.14));
  const [editCallTime, setEditCallTime] = useState('');
  const [cycleStartDraft, setCycleStartDraft] = useState('');
  const [setupDismissed, setSetupDismissed] = useState(
    () => localStorage.getItem('propio_setup_guide_dismissed_v1') === 'true'
  );

  const dismissSetupGuide = () => {
    setSetupDismissed(true);
    try {
      localStorage.setItem('propio_setup_guide_dismissed_v1', 'true');
    } catch {
      // Ignore storage errors
    }
  };

  const cycleMode = settings.payCycleMode || 'biweekly';
  const effectiveNowMs = clockMs || nowMs || 0;
  const todayWindowsWithStatus = useMemo(
    () =>
      (Array.isArray(rateWindows) ? rateWindows : [])
        .filter((w) => w && w.dateISO === todayISO)
        .map((w) => ({
          ...w,
          status: getSingleWindowState(w, effectiveNowMs, todayISO).status,
        }))
        .sort((a, b) => a.startTime.localeCompare(b.startTime)),
    [rateWindows, todayISO, effectiveNowMs]
  );
  const activeWindowsToday = todayWindowsWithStatus.filter((w) => w.status === 'active');
  const scheduledWindowsToday = todayWindowsWithStatus.filter((w) => w.status === 'scheduled');
  const isRateWindowLive = activeWindowsToday.length > 0;
  const primaryLiveWindow = activeWindowsToday[0] || null;
  const isCallLockedToEndedWindow = Boolean(
    isCallActive &&
      isActiveCallBoosted &&
      activeCallMatchedWindow &&
      getSingleWindowState(activeCallMatchedWindow, effectiveNowMs, todayISO).status === 'expired'
  );
  const activeRate = isRateWindowLive
    ? Number(primaryLiveWindow?.rate || settings.opiRate)
    : activeCallType === 'VRI'
      ? settings.vriRate
      : settings.opiRate;

  const mergedHistory = {
    ...(localDailyHistory || {}),
    [todayISO]: {
      earnings: totalEarnedToday,
      seconds: totalSecondsToday,
      callsCount: callsToday.length,
    },
  };

  const snap =
    payPeriodSnap ||
    computePayPeriodSnapshot({
      cycleMode,
      cycleAnchorISO: settings.cycleAnchorISO,
      todayISO,
      mergedHistory,
      paycheckGoal: cycleMode === 'monthly' ? settings.monthlyGoal ?? 1200 : settings.biweeklyGoal ?? 600,
      effectiveRatePerMin: activeRate,
      opiRate: settings.opiRate,
      dailyHoursGoal: settings.shiftTargetHours || 8,
      includeRestOfToday,
      simHoursPerDay,
      isAutoFitGoal,
      goals,
    });

  const mainGoal = snap.paycheckGoal;
  const todayTargetHours = snap.activeSimHours || Math.max(1, Number(settings.shiftTargetHours || 8));
  const dailyGoalDollars = Number((todayTargetHours * 60 * settings.opiRate).toFixed(2));
  const todayHours = totalSecondsToday / 3600;
  const effectiveDailyPct = Math.min(
    100,
    Math.max(
      (todayHours / todayTargetHours) * 100,
      dailyGoalDollars > 0 ? (totalEarnedToday / dailyGoalDollars) * 100 : 0
    )
  );
  const remainingDollarsToday = Math.max(0, dailyGoalDollars - totalEarnedToday);

  const t = useMemo(() => getStrings(lang), [lang]);
  const todayDateLabel = new Date(`${todayISO}T12:00:00`).toLocaleDateString(t.locale, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });

  const todayAnalytics = useMemo(() => {
    const count = callsToday.length;
    let opiSec = 0;
    let maxSec = 0;
    let sumSec = 0;
    callsToday.forEach((c) => {
      const sec = Number(c.durationSec || 0);
      sumSec += sec;
      if (sec > maxSec) maxSec = sec;
      if (c.type !== 'VRI') opiSec += sec;
    });
    const avgMin = count > 0 ? Math.round(sumSec / count / 60) : 0;
    const maxMin = maxSec > 0 ? Math.round(maxSec / 60) : 0;
    const opiPct = sumSec > 0 ? Math.round((opiSec / sumSec) * 100) : 0;
    const vriPct = sumSec > 0 ? 100 - opiPct : 0;
    const utilPct =
      onlineShiftSeconds >= 60
        ? Math.min(100, Math.round((totalSecondsToday / onlineShiftSeconds) * 100))
        : null;
    const realPerHr =
      onlineShiftSeconds >= 60 ? totalEarnedToday / (onlineShiftSeconds / 3600) : null;
    const talkPerHr =
      totalSecondsToday >= 60
        ? totalEarnedToday / (totalSecondsToday / 3600)
        : activeRate * 60;

    let etaFinishLabel = null;
    const remTalkSec = Number(snap.rawRemainingTodaySeconds || 0);
    if (
      nowMs > 0 &&
      remTalkSec > 60 &&
      onlineShiftSeconds >= 1800 &&
      utilPct !== null &&
      utilPct >= 15
    ) {
      const estRealRemSec = remTalkSec / (utilPct / 100);
      if (estRealRemSec <= 14 * 3600) {
        const finDate = new Date(nowMs + estRealRemSec * 1000);
        etaFinishLabel = finDate.toLocaleTimeString(t.locale, {
          hour: 'numeric',
          minute: '2-digit',
        });
      }
    }

    return {
      count,
      avgMin,
      maxMin,
      opiPct,
      vriPct,
      utilPct,
      realPerHr,
      talkPerHr,
      etaFinishLabel,
    };
  }, [callsToday, onlineShiftSeconds, totalSecondsToday, totalEarnedToday, activeRate, snap.rawRemainingTodaySeconds, nowMs, t.locale]);

  const peakHoursData = useMemo(() => {
    const hourBuckets = Array.from({ length: 24 }, (_, h) => ({
      hour: h,
      earnings: 0,
      seconds: 0,
      calls: 0,
    }));
    const allDays = { ...(callHistoryByDate || {}) };
    if (callsToday.length > 0) allDays[todayISO] = callsToday;
    let totalSamples = 0;
    Object.values(allDays).forEach((dayCalls) => {
      if (!Array.isArray(dayCalls)) return;
      dayCalls.forEach((c) => {
        if (!c?.startTimeMs) return;
        const h = new Date(c.startTimeMs).getHours();
        if (h >= 0 && h < 24) {
          hourBuckets[h].earnings += Number(c.earnings || 0);
          hourBuckets[h].seconds += Number(c.durationSec || 0);
          hourBuckets[h].calls += 1;
          totalSamples += 1;
        }
      });
    });
    const maxEarnings = Math.max(0, ...hourBuckets.map((b) => b.earnings));
    const visibleHours = hourBuckets.filter((b) => b.hour >= 6 && b.hour <= 23);
    const topHour = [...hourBuckets].sort((a, b) => b.earnings - a.earnings)[0];
    return {
      totalSamples,
      maxEarnings,
      visibleHours,
      topHour: topHour && topHour.earnings > 0 ? topHour : null,
    };
  }, [callHistoryByDate, callsToday, todayISO]);

  const hasNetConfig =
    Number(settings.taxReservePct || 0) > 0 || Number(settings.transferFeeFlat || 0) > 0;
  const todayNetEstimate = estimateNetAmount(totalEarnedToday, settings.taxReservePct, 0);
  const cycleNetEstimate = estimateNetAmount(
    snap.periodEarnedSoFar,
    settings.taxReservePct,
    settings.transferFeeFlat
  );
  const goalNetEstimate = estimateNetAmount(
    mainGoal,
    settings.taxReservePct,
    settings.transferFeeFlat
  );

  const liveEffectiveRate = isCallActive
    ? Number(
        activeCallEffectiveRate ||
          (isActiveCallBoosted
            ? activeCallMatchedWindow?.rate || activeRate
            : activeCallType === 'VRI'
              ? settings.vriRate
              : settings.opiRate)
      )
    : activeCallType === 'VRI'
      ? settings.vriRate
      : settings.opiRate;
  const livePerHour = liveEffectiveRate * 60;
  const livePerSec = liveEffectiveRate / 60;
  const liveCallFixed3 = Math.max(0, currentSessionEarnings).toFixed(3);
  const liveCallWhole = liveCallFixed3.slice(0, -1);
  const liveCallThird = liveCallFixed3.slice(-1);

  const todayPortalBaseEstimate = Math.max(0, totalEarnedToday - todaySurgeBonusDollars);

  const openSyncPanel = (location) => {
    setShowRateWindowForm(false);
    setShowScheduleEditor(false);
    if (syncPanelLocation === location) {
      setSyncPanelLocation(null);
      return;
    }
    setSyncCycleDraft(snap.periodEarnedSoFar.toFixed(2));
    if (totalSecondsToday >= 60) {
      const totalM = Math.round(totalSecondsToday / 60);
      setSyncHoursDraft(String(Math.floor(totalM / 60)));
      setSyncMinsDraft(String(totalM % 60));
    } else {
      setSyncHoursDraft('0');
      setSyncMinsDraft('0');
    }
    setSyncPanelLocation(location);
  };

  const parsedSyncCycle = Math.max(0, parseFloat(syncCycleDraft) || 0);
  const parsedSyncH = Math.max(0, parseFloat(syncHoursDraft) || 0);
  const parsedSyncM = Math.max(0, parseFloat(syncMinsDraft) || 0);
  const previewTodaySec = Math.round((parsedSyncH * 60 + parsedSyncM) * 60);
  const previewTodayDollars =
    previewTodaySec > 0
      ? Number(Math.min(parsedSyncCycle, (previewTodaySec / 60) * settings.opiRate).toFixed(2))
      : 0;
  const previewPriorDollars = Math.max(
    0,
    Number((parsedSyncCycle - previewTodayDollars).toFixed(2))
  );

  const saveSyncPortal = (e) => {
    e.preventDefault();
    const cycleVal = parseFloat(syncCycleDraft);
    if (isNaN(cycleVal) || cycleVal < 0) return;
    onSyncPortalProgress?.({
      cycleTotalDollars: cycleVal,
      todayHours: parsedSyncH,
      todayMinutes: parsedSyncM,
    });
    setSyncPanelLocation(null);
  };

  const renderSyncPortalForm = () => (
    <form onSubmit={saveSyncPortal} className="sync-portal-box">
      <div className="flex-between" style={{ marginBottom: '0.35rem', gap: '0.5rem' }}>
        <span style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--text-primary)' }}>
          Update Cycle Balance
        </span>
        <button
          type="button"
          onClick={() => setSyncPanelLocation(null)}
          className="ghost-action"
          style={{ padding: '0.2rem' }}
          aria-label="Close balance update"
        >
          <X size={14} />
        </button>
      </div>
      <p style={{ margin: '0 0 0.75rem', fontSize: '0.75rem', color: 'var(--text-muted)', lineHeight: 1.45 }}>
        Enter the total shown on your portal for this cycle. Only fill in today&apos;s hours if you already worked today before opening the tracker.
      </p>

      <div style={{ display: 'flex', alignItems: 'flex-end', gap: '0.75rem', flexWrap: 'wrap' }}>
        <div>
          <label
            htmlFor="sync-cycle-total"
            style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '0.35rem' }}
          >
            Total earned this cycle ($)
          </label>
          <input
            id="sync-cycle-total"
            name="syncCycleTotal"
            type="number"
            step="0.01"
            min="0"
            value={syncCycleDraft}
            onChange={(e) => setSyncCycleDraft(e.target.value)}
            className="input font-mono"
            style={{ width: '140px', padding: '0.4rem 0.6rem', fontSize: '0.92rem', fontWeight: 700 }}
            required
          />
        </div>

        <button type="submit" className="btn btn-primary" style={{ padding: '0.44rem 0.95rem', fontSize: '0.8rem' }}>
          <Check size={13} /> Save Balance
        </button>
      </div>

      <details
        style={{
          marginTop: '0.8rem',
          paddingTop: '0.65rem',
          borderTop: '1px solid var(--border-subtle)',
        }}
      >
        <summary
          style={{
            cursor: 'pointer',
            fontSize: '0.75rem',
            fontWeight: 600,
            color: 'var(--text-secondary)',
            listStyle: 'none',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.35rem',
          }}
        >
          <ChevronDown size={13} /> Already worked today?{' '}
          <span style={{ color: 'var(--text-muted)', fontWeight: 500 }}>
            (Optional · currently {formatHoursClean(previewTodaySec / 3600)})
          </span>
        </summary>

        <div style={{ marginTop: '0.6rem', display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
          <input
            id="sync-today-hrs"
            name="syncTodayHrs"
            type="number"
            min="0"
            max="16"
            step="1"
            value={syncHoursDraft}
            onChange={(e) => setSyncHoursDraft(e.target.value)}
            className="input font-mono"
            style={{ width: '58px', padding: '0.3rem 0.45rem', fontSize: '0.82rem' }}
            aria-label="Hours worked today"
          />
          <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>h</span>
          <input
            id="sync-today-mins"
            name="syncTodayMins"
            type="number"
            min="0"
            max="59"
            step="1"
            value={syncMinsDraft}
            onChange={(e) => setSyncMinsDraft(e.target.value)}
            className="input font-mono"
            style={{ width: '58px', padding: '0.3rem 0.45rem', fontSize: '0.82rem' }}
            aria-label="Minutes worked today"
          />
          <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>m</span>
          <span className="font-mono" style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginLeft: '0.25rem' }}>
            (Prior days: ${previewPriorDollars.toFixed(2)} + Today: ${previewTodayDollars.toFixed(2)} = ${parsedSyncCycle.toFixed(2)})
          </span>
        </div>
      </details>
    </form>
  );

  const resetSurgeDraftForNewSlot = (dateTarget = todayISO) => {
    const def = getDefaultWindowTimes();
    setEditingWindowId(null);
    setConfirmDeleteWindowId(null);
    setWinDateDraft(dateTarget || todayISO);
    setWinStartDraft(def.start);
    setWinEndDraft(def.end);
    setWinRateDraft(String(settings.surgeRate || Number((settings.opiRate * 1.25).toFixed(3))));
    setWinZoneDraft('local');
    setWinRuleDraft('start');
    setWinApplyExisting(true);
    setWinError('');
  };

  const openRateWindowEditor = (windowToEdit = null) => {
    setSyncPanelLocation(null);
    setShowScheduleEditor(false);
    setShowShiftEditor(false);
    setConfirmDeleteWindowId(null);
    setWinError('');
    setWinFeedback('');

    if (windowToEdit && windowToEdit.id) {
      setEditingWindowId(windowToEdit.id);
      setWinDateDraft(windowToEdit.dateISO || todayISO);
      setWinZoneDraft(windowToEdit.sourceZone || 'local');
      setWinStartDraft(windowToEdit.sourceStartTime || windowToEdit.startTime);
      setWinEndDraft(windowToEdit.sourceEndTime || windowToEdit.endTime);
      setWinRateDraft(String(windowToEdit.rate));
      setWinRuleDraft(windowToEdit.rule === 'split' ? 'split' : 'start');
      setWinApplyExisting(true);
      setShowRateWindowForm(true);
      return;
    }

    if (showRateWindowForm && !editingWindowId) {
      setShowRateWindowForm(false);
      return;
    }

    resetSurgeDraftForNewSlot(todayISO);
    setShowRateWindowForm(true);
  };

  const activeDraftDate = winDateDraft || todayISO;
  const resolvedWinStart = convertZoneHHMMToLocal(winStartDraft, activeDraftDate, winZoneDraft);
  const resolvedWinEnd = convertZoneHHMMToLocal(winEndDraft, activeDraftDate, winZoneDraft);
  const parsedWinRate = parseDecimalInput(winRateDraft);

  const callsOnDraftDate = useMemo(() => {
    if (activeDraftDate === todayISO) return callsToday;
    return Array.isArray(callHistoryByDate?.[activeDraftDate])
      ? callHistoryByDate[activeDraftDate]
      : [];
  }, [activeDraftDate, todayISO, callsToday, callHistoryByDate]);

  const draftWindowImpact = useMemo(() => {
    if (
      !showRateWindowForm ||
      !resolvedWinStart ||
      !resolvedWinEnd ||
      resolvedWinEnd <= resolvedWinStart ||
      !Number.isFinite(parsedWinRate) ||
      parsedWinRate <= 0
    ) {
      return { matchedCount: 0, deltaDollars: 0, projectedSurgeTotal: 0 };
    }
    const candidate = {
      id: editingWindowId || '__preview__',
      dateISO: activeDraftDate,
      startTime: resolvedWinStart,
      endTime: resolvedWinEnd,
      rate: parsedWinRate,
      rule: winRuleDraft,
    };
    const getBase = (callType) => (callType === 'VRI' ? settings.vriRate : settings.opiRate);
    return previewWindowCallImpact(callsOnDraftDate, activeDraftDate, candidate, getBase);
  }, [
    showRateWindowForm,
    resolvedWinStart,
    resolvedWinEnd,
    parsedWinRate,
    editingWindowId,
    activeDraftDate,
    winRuleDraft,
    callsOnDraftDate,
    settings.vriRate,
    settings.opiRate,
  ]);

  const windowsForDraftDate = useMemo(
    () =>
      (Array.isArray(rateWindows) ? rateWindows : [])
        .filter((w) => w && w.dateISO === activeDraftDate)
        .map((w) => ({
          ...w,
          status: getSingleWindowState(w, effectiveNowMs, todayISO).status,
        }))
        .sort((a, b) => a.startTime.localeCompare(b.startTime)),
    [rateWindows, activeDraftDate, effectiveNowMs, todayISO]
  );

  const surgeRatePresets = useMemo(() => {
    const base = Number(settings.opiRate || 0.11);
    const candidates = [0.12, 0.13, 0.14, 0.15, 0.16].filter((r) => r > base + 0.001);
    if (!candidates.length) {
      return [
        Number((base + 0.02).toFixed(2)),
        Number((base + 0.03).toFixed(2)),
        Number((base + 0.04).toFixed(2)),
      ];
    }
    return candidates;
  }, [settings.opiRate]);

  const saveRateWindow = (e) => {
    e.preventDefault();
    const rateVal = parseDecimalInput(winRateDraft);
    if (!resolvedWinStart || !resolvedWinEnd || !Number.isFinite(rateVal) || rateVal <= 0) {
      setWinError('Enter a valid rate (e.g. 0.13 or 0,13) and start/end time.');
      return;
    }
    if (resolvedWinEnd <= resolvedWinStart) {
      setWinError('End time must be after start time (check AM / PM and timezone).');
      return;
    }
    setWinError('');
    const matchedBeforeSave = draftWindowImpact.matchedCount;
    const deltaBeforeSave = draftWindowImpact.deltaDollars;
    onSaveRateWindow?.({
      id: editingWindowId,
      dateISO: activeDraftDate,
      startTime: resolvedWinStart,
      endTime: resolvedWinEnd,
      sourceZone: winZoneDraft,
      sourceStartTime: winStartDraft,
      sourceEndTime: winEndDraft,
      rate: rateVal,
      rule: winRuleDraft,
      applyToExistingCalls: winApplyExisting,
    });
    const feedbackMsg =
      winApplyExisting && matchedBeforeSave > 0
        ? `Saved slot @ $${rateVal.toFixed(2)}/m · updated ${matchedBeforeSave} call${matchedBeforeSave === 1 ? '' : 's'}${Math.abs(deltaBeforeSave) >= 0.005 ? ` (${deltaBeforeSave >= 0 ? '+' : ''}$${deltaBeforeSave.toFixed(2)})` : ''}.`
        : `Saved slot ${formatHHMM12h(resolvedWinStart)}–${formatHHMM12h(resolvedWinEnd)} @ $${rateVal.toFixed(2)}/m.`;
    setWinFeedback(feedbackMsg);
    setEditingWindowId(null);
    // Keep the manager open with a clean next slot ready so adding a 2nd window takes 1 click
    if (winEndDraft && winEndDraft < '22:30') {
      setWinStartDraft(winEndDraft);
      setWinEndDraft(addMinutesToHHMM(winEndDraft, 60));
    }
  };

  const openScheduleEditor = () => {
    setSyncPanelLocation(null);
    setShowRateWindowForm(false);
    setShowShiftEditor(false);
    setCycleStartDraft(snap.current14dStartISO || settings.cycleAnchorISO || DEFAULT_CYCLE_ANCHOR_ISO);
    setShowScheduleEditor((v) => !v);
  };

  const saveCycleSchedule = (e) => {
    e.preventDefault();
    if (!parseLocalISO(cycleStartDraft)) return;
    onChangeCycleAnchor?.(cycleStartDraft);
    setShowScheduleEditor(false);
  };

  const previewScheduleObj = parseLocalISO(cycleStartDraft)
    ? (() => {
        const ref = parseLocalISO(todayISO) || new Date();
        return {
          bw: getBiweeklyPeriod(ref, cycleStartDraft),
          tc: getTwoCyclePeriod(ref, cycleStartDraft),
        };
      })()
    : null;

  const commitMainGoal = () => {
    const v = parseFloat(mainGoalDraft);
    if (!isNaN(v) && v >= 10) {
      onSetCycleGoal?.(v);
    }
    setEditingMainGoal(false);
  };

  const archivedDates = Object.keys(callHistoryByDate || {})
    .filter((d) => d !== todayISO && Array.isArray(callHistoryByDate[d]) && callHistoryByDate[d].length > 0)
    .sort()
    .reverse();
  const activeLogDateISO =
    selectedLogDateISO === todayISO || archivedDates.includes(selectedLogDateISO)
      ? selectedLogDateISO
      : todayISO;
  const displayedCalls =
    activeLogDateISO === todayISO
      ? callsToday
      : Array.isArray(callHistoryByDate?.[activeLogDateISO])
        ? callHistoryByDate[activeLogDateISO]
        : [];
  const displayedCallsSeconds =
    activeLogDateISO === todayISO
      ? totalSecondsToday
      : displayedCalls.reduce((sum, c) => sum + Number(c.durationSec || 0), 0);

  const exportCsv = () => {
    if (!displayedCalls.length) return;
    const header = 'Start,End,Type,Boosted,Seconds,Duration,Rate,Earnings\n';
    const rows = displayedCalls
      .map((c) => {
        const st = new Date(c.startTimeMs).toLocaleTimeString();
        const et = new Date(c.endTimeMs).toLocaleTimeString();
        return `"${st}","${et}",${c.type},${c.surge ? 'YES' : 'NO'},${Math.round(
          c.durationSec
        )},"${formatDurationHMS(c.durationSec)}",${c.rate},${c.earnings.toFixed(4)}`;
      })
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `shift-calls-${activeLogDateISO}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const activeGoal = snap.activeGoal;
  const earnedBarPct = Math.max(0, Math.min(100, snap.earnedGoalPct));
  const todayBarPct = Math.max(
    0,
    Math.min(100 - earnedBarPct, snap.withTodayGoalPct - snap.earnedGoalPct)
  );
  const futureBarPct = Math.max(
    0,
    Math.min(100 - earnedBarPct - todayBarPct, snap.projectedGoalPct - snap.withTodayGoalPct)
  );

  const mainGoalRemainingDollars = Math.max(0, mainGoal - snap.periodEarnedSoFar);
  const mainGoalRemainingMins =
    settings.opiRate > 0 ? Math.ceil(mainGoalRemainingDollars / settings.opiRate) : 0;

  const showSetupGuide =
    !setupDismissed && (snap.periodEarnedSoFar < 0.01 || !bridgeConnected || goals.length === 0);

  // Bar chart scale (includes daily target line cleanly)
  const chartMaxVal = Math.max(
    snap.perDayDollars * 1.15 || 30,
    ...snap.dayBars.map((b) => (b.earnings || 0) * 1.12)
  );
  const targetLineBottomPct =
    chartMaxVal > 0 && snap.perDayDollars > 0
      ? Math.min(92, Math.max(8, (snap.perDayDollars / chartMaxVal) * 100))
      : null;

  return (
    <div className="cockpit-stack">
      {/* Optional compact Quick Start strip for brand-new users */}
      {showSetupGuide && (
        <div className="setup-guide-strip">
          <div className="flex-between" style={{ gap: '0.5rem' }}>
            <span style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-primary)' }}>
              Quick Start — set up your tracker in 4 clicks
            </span>
            <button
              type="button"
              onClick={dismissSetupGuide}
              className="ghost-action"
              style={{ padding: '0.18rem 0.45rem', fontSize: '0.72rem' }}
            >
              Hide
            </button>
          </div>
          <div className="setup-guide-steps">
            <button type="button" onClick={onOpenSettings} className="setup-step-chip">
              1. Pay rate (${settings.opiRate}/m)
            </button>
            <button
              type="button"
              onClick={() => {
                openSyncPanel('card2');
                document.getElementById('paycheck-goal-anchor')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
              }}
              className={`setup-step-chip ${snap.periodEarnedSoFar > 0 ? 'done' : ''}`}
            >
              {snap.periodEarnedSoFar > 0 ? <Check size={12} /> : null}
              2. Enter portal balance
            </button>
            <button
              type="button"
              onClick={() => {
                setMainGoalDraft(String(Math.round(mainGoal)));
                setEditingMainGoal(true);
                document.getElementById('paycheck-goal-anchor')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
              }}
              className="setup-step-chip"
            >
              3. Set paycheck goal (${Math.round(mainGoal)})
            </button>
            <button
              type="button"
              onClick={onOpenAutoModal}
              className={`setup-step-chip ${bridgeConnected ? 'done' : ''}`}
            >
              {bridgeConnected ? <Check size={12} /> : null}
              4. {bridgeConnected ? 'Auto-Sensor Connected' : 'Add Edge Auto-Sensor'}
            </button>
          </div>
        </div>
      )}

      {/* =====================================================================
          SLIM TOP UTILITY BAR (Replaces bulky Tools Dock)
         ===================================================================== */}
      <div className="utility-strip">
        <div className="utility-strip-left">
          {/* Auto-Sensor Status Pill */}
          <button
            type="button"
            onClick={onOpenAutoModal}
            className="ghost-action"
            style={{
              fontSize: '0.74rem',
              padding: '0.32rem 0.62rem',
              borderColor: bridgeConnected
                ? isAutoArmed
                  ? 'rgba(34, 197, 94, 0.42)'
                  : 'rgba(245, 158, 11, 0.4)'
                : 'rgba(56, 189, 248, 0.35)',
            }}
            title="Manage hands-free Edge Auto-Sensor extension"
          >
            {bridgeConnected ? (
              <span className={`status-dot ${isAutoArmed ? 'green' : 'amber'}`} />
            ) : (
              <Cpu size={13} color="#38bdf8" />
            )}
            <span>
              {bridgeConnected
                ? isAutoArmed
                  ? 'Auto-Sensor Active'
                  : 'Auto-Sensor Paused'
                : 'Install Auto-Sensor'}
            </span>
          </button>

          {/* Online Shift Timer Pill (1-click Start when 0; opens Shift Editor Popover once started) */}
          {onToggleShiftOnline && (
            <button
              type="button"
              onClick={() => {
                if (!isShiftOnline && onlineShiftSeconds < 1) {
                  onToggleShiftOnline();
                } else {
                  setShowRateWindowForm(false);
                  const totalM = Math.round(onlineShiftSeconds / 60);
                  setShiftEditHrs(String(Math.floor(totalM / 60)));
                  setShiftEditMins(String(totalM % 60));
                  setShowShiftEditor((v) => !v);
                }
              }}
              className={`ghost-action font-mono ${showShiftEditor ? 'active' : ''}`}
              style={{
                fontSize: '0.73rem',
                padding: '0.32rem 0.62rem',
                borderColor: isShiftOnline
                  ? 'rgba(34, 197, 94, 0.42)'
                  : onlineShiftSeconds > 0
                    ? 'rgba(245, 158, 11, 0.4)'
                    : undefined,
                color: isShiftOnline
                  ? '#86efac'
                  : onlineShiftSeconds > 0
                    ? '#fde68a'
                    : 'var(--text-secondary)',
              }}
              title="Click to start, pause, edit, trim, or reset your online shift timer"
            >
              {isShiftOnline ? (
                <>
                  <span className="status-dot green" />
                  {t.onlineShift} {formatDurationCompact(onlineShiftSeconds)}
                  <ChevronDown size={11} style={{ opacity: 0.75 }} />
                </>
              ) : onlineShiftSeconds > 0 ? (
                <>
                  <span className="status-dot amber" />
                  {formatDurationCompact(onlineShiftSeconds)} · {t.shiftPaused}
                  <ChevronDown size={11} style={{ opacity: 0.75 }} />
                </>
              ) : (
                <>
                  <Clock size={12} color="#94a3b8" /> {t.startShift}
                </>
              )}
            </button>
          )}

          {/* 1-Click Compact Stepped-Away Split Pill (only appears when Online & idle >= 2m) */}
          {isShiftOnline && !isCallActive && waitingSeconds >= 120 && onTrimIdleKeepOnline && onTrimIdleAndPause && (
            <div
              className="font-mono"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.28rem',
                padding: '0.18rem 0.24rem 0.18rem 0.52rem',
                borderRadius: '8px',
                background: 'rgba(245, 158, 11, 0.08)',
                border: '1px solid rgba(245, 158, 11, 0.34)',
                fontSize: '0.71rem',
                color: '#fde68a',
              }}
              title="Erase the idle minutes since your last call and either restart waiting now or pause your shift"
            >
              <Coffee size={12} color="#fbbf24" />
              <span>
                {t.eraseIdlePrefix} {Math.round(waitingSeconds / 60)}m:
              </span>
              <button
                type="button"
                onClick={() => onTrimIdleKeepOnline(waitingSeconds)}
                style={{
                  border: '1px solid rgba(74, 222, 128, 0.42)',
                  background: 'rgba(34, 197, 94, 0.14)',
                  color: '#86efac',
                  borderRadius: '6px',
                  padding: '0.16rem 0.46rem',
                  fontSize: '0.7rem',
                  fontWeight: 700,
                  fontFamily: 'inherit',
                  cursor: 'pointer',
                }}
                title="Erase idle time, reset wait timer to 0m, and stay Online ready for calls"
              >
                {t.backNow}
              </button>
              <button
                type="button"
                onClick={() => onTrimIdleAndPause(waitingSeconds)}
                style={{
                  border: '1px solid rgba(251, 191, 36, 0.45)',
                  background: 'rgba(245, 158, 11, 0.16)',
                  color: '#fde68a',
                  borderRadius: '6px',
                  padding: '0.16rem 0.46rem',
                  fontSize: '0.7rem',
                  fontWeight: 700,
                  fontFamily: 'inherit',
                  cursor: 'pointer',
                }}
                title="Erase idle time and pause your online shift timer immediately"
              >
                {t.pauseShort}
              </button>
            </div>
          )}

          {/* Base Rate Pill */}
          <button
            type="button"
            onClick={onOpenSettings}
            className="ghost-action font-mono"
            style={{ fontSize: '0.73rem', padding: '0.32rem 0.6rem' }}
            title="Edit OPI/VRI pay rates, tax reserve, payday & rounding"
          >
            ${settings.opiRate}/m · {t.editRate}
          </button>

          {/* Multi-Slot Surge Window Pills (Live, Locked Call Carry-Over, Scheduled + Add Slot) */}
          {activeWindowsToday.map((win) => (
            <div key={win.id} className="rate-window-live-pill font-mono">
              <Zap size={11} />
              <button
                type="button"
                onClick={() => openRateWindowEditor(win)}
                title="Edit surge slot"
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'inherit',
                  cursor: 'pointer',
                  fontFamily: 'inherit',
                  fontSize: 'inherit',
                  padding: 0,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                }}
              >
                ${Number(win.rate).toFixed(2)}/m ({formatHHMM12h(win.startTime)}–{formatHHMM12h(win.endTime)})
                <Pencil size={10} style={{ opacity: 0.78 }} />
              </button>
              <button
                type="button"
                onClick={() => onExtendRateWindow?.(win.id, 15)}
                className="rate-extend-btn"
                title="Extend boosted rate by 15 minutes"
              >
                +15m
              </button>
              <button
                type="button"
                onClick={() => onExtendRateWindow?.(win.id, 30)}
                className="rate-extend-btn"
                title="Extend boosted rate by 30 minutes"
              >
                +30m
              </button>
              <button
                type="button"
                onClick={() => onDeleteRateWindow?.(win.id, false)}
                className="rate-extend-btn"
                title="Remove surge slot (keeps already logged calls)"
              >
                ×
              </button>
            </div>
          ))}

          {isCallLockedToEndedWindow && activeCallMatchedWindow && (
            <button
              type="button"
              onClick={() => openRateWindowEditor(activeCallMatchedWindow)}
              className="rate-window-live-pill font-mono"
              style={{ cursor: 'pointer', borderStyle: 'dashed' }}
              title="Window ended, but your live call started inside it so 100% stays at surge rate until hang-up"
            >
              <Zap size={11} />
              Call locked @ ${Number(activeCallMatchedWindow.rate).toFixed(2)}/m
            </button>
          )}

          {scheduledWindowsToday.map((win) => (
            <div key={win.id} className="rate-window-sched-pill font-mono">
              <Timer size={11} />
              <button
                type="button"
                onClick={() => openRateWindowEditor(win)}
                title="Edit scheduled surge slot"
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'inherit',
                  cursor: 'pointer',
                  fontFamily: 'inherit',
                  fontSize: 'inherit',
                  padding: 0,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                }}
              >
                ${Number(win.rate).toFixed(2)}/m ({formatHHMM12h(win.startTime)}–{formatHHMM12h(win.endTime)})
                <Pencil size={10} style={{ opacity: 0.78 }} />
              </button>
              <button
                type="button"
                onClick={() => onDeleteRateWindow?.(win.id, false)}
                className="rate-extend-btn"
                title="Remove scheduled slot"
              >
                ×
              </button>
            </div>
          ))}

          <button
            type="button"
            onClick={() => openRateWindowEditor(null)}
            className={`ghost-action ${showRateWindowForm ? 'active' : ''}`}
            style={{ fontSize: '0.73rem', padding: '0.32rem 0.6rem' }}
            title="Manage multiple surge slots or apply surge retroactively to past calls"
          >
            {todayWindowsWithStatus.length > 0 ? (
              <>
                <Plus size={12} color="#fbbf24" /> Surge ({todayWindowsWithStatus.length})
              </>
            ) : (
              <>
                <Zap size={12} color="#fbbf24" /> {t.surgeWindow}
              </>
            )}
          </button>
        </div>

        {/* Right: 1-Click Floating Mini-Timer Pop Out */}
        <div className="utility-strip-right">
          <button
            type="button"
            onClick={onOpenBuddy}
            className={isBuddyOpen ? 'ghost-action' : 'btn btn-primary'}
            style={{
              padding: '0.35rem 0.75rem',
              fontSize: '0.75rem',
              borderColor: isBuddyOpen ? 'rgba(56, 189, 248, 0.45)' : undefined,
              color: isBuddyOpen ? '#38bdf8' : undefined,
            }}
          >
            <PictureInPicture2 size={13} />
            {isBuddyOpen ? 'Close Mini-Timer' : 'Pop Out Mini-Timer'}
          </button>
        </div>
      </div>

      {/* Inline Online Shift Editor Popover (Pause/Resume, Quick Trim, Exact Time, Reset Shift Only) */}
      {showShiftEditor && (
        <div className="sync-portal-box" style={{ marginTop: 0 }}>
          <div className="flex-between" style={{ marginBottom: '0.65rem', gap: '0.5rem', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Clock size={14} color={isShiftOnline ? '#4ade80' : '#fbbf24'} />
              <span style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                {t.shiftEditorTitle}
              </span>
              <span className="font-mono" style={{ fontSize: '0.75rem', color: isShiftOnline ? '#4ade80' : '#fbbf24' }}>
                ({formatDurationCompact(onlineShiftSeconds)})
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowShiftEditor(false)}
              className="ghost-action"
              style={{ padding: '0.2rem' }}
              aria-label="Close shift editor"
            >
              <X size={14} />
            </button>
          </div>

          {/* Row 1: Pause/Resume + Quick Subtract Chips if you forgot to pause */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap', marginBottom: '0.75rem' }}>
            <button
              type="button"
              onClick={() => onToggleShiftOnline?.()}
              className="btn btn-primary"
              style={{
                padding: '0.38rem 0.8rem',
                fontSize: '0.77rem',
                background: isShiftOnline ? '#f59e0b' : '#22c55e',
                color: '#0b0e14',
              }}
            >
              {isShiftOnline ? <Pause size={13} /> : <Play size={13} />}
              {isShiftOnline ? t.pauseShift : t.resumeShift}
            </button>

            {isShiftOnline && !isCallActive && waitingSeconds >= 120 && onTrimIdleKeepOnline && onTrimIdleAndPause && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    onTrimIdleKeepOnline(waitingSeconds);
                    setShowShiftEditor(false);
                  }}
                  className="ghost-action font-mono"
                  style={{ padding: '0.3rem 0.58rem', fontSize: '0.73rem', color: '#86efac', borderColor: 'rgba(74, 222, 128, 0.38)' }}
                >
                  <Coffee size={12} /> -{Math.round(waitingSeconds / 60)}m · {t.backNow}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onTrimIdleAndPause(waitingSeconds);
                    setShowShiftEditor(false);
                  }}
                  className="ghost-action font-mono"
                  style={{ padding: '0.3rem 0.58rem', fontSize: '0.73rem', color: '#fde68a', borderColor: 'rgba(251, 191, 36, 0.42)' }}
                >
                  -{Math.round(waitingSeconds / 60)}m · {t.pauseShort}
                </button>
              </>
            )}

            {onAdjustShiftSeconds && (
              <>
                <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginLeft: '0.25rem' }}>
                  {t.forgotToPause}
                </span>
                {[
                  { label: '-15m', sec: -15 * 60 },
                  { label: '-30m', sec: -30 * 60 },
                  { label: '-1h', sec: -60 * 60 },
                ].map((adj) => (
                  <button
                    key={adj.label}
                    type="button"
                    onClick={() => {
                      onAdjustShiftSeconds(adj.sec);
                      const rawNext = Math.max(0, onlineShiftSeconds + adj.sec);
                      const effectiveNext = rawNext > 0 ? Math.max(totalSecondsToday, rawNext) : 0;
                      const nextM = Math.round(effectiveNext / 60);
                      setShiftEditHrs(String(Math.floor(nextM / 60)));
                      setShiftEditMins(String(nextM % 60));
                    }}
                    className="preset-chip font-mono"
                    style={{ padding: '0.28rem 0.58rem', fontSize: '0.73rem' }}
                  >
                    {adj.label}
                  </button>
                ))}
              </>
            )}
          </div>

          {/* Row 2: Exact H/M override + Reset Shift Only */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const h = Math.max(0, parseInt(shiftEditHrs, 10) || 0);
              const m = Math.max(0, Math.min(59, parseInt(shiftEditMins, 10) || 0));
              onSetExactShiftSeconds?.(h * 3600 + m * 60);
              setShowShiftEditor(false);
            }}
            style={{
              paddingTop: '0.68rem',
              borderTop: '1px solid var(--border-subtle)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.6rem',
              flexWrap: 'wrap',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>{t.setExactShift}</span>
              <input
                type="number"
                min="0"
                max="24"
                value={shiftEditHrs}
                onChange={(e) => setShiftEditHrs(e.target.value)}
                className="input font-mono"
                style={{ width: '56px', padding: '0.28rem 0.42rem', fontSize: '0.8rem' }}
                aria-label="Shift hours"
              />
              <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>h</span>
              <input
                type="number"
                min="0"
                max="59"
                value={shiftEditMins}
                onChange={(e) => setShiftEditMins(e.target.value)}
                className="input font-mono"
                style={{ width: '56px', padding: '0.28rem 0.42rem', fontSize: '0.8rem' }}
                aria-label="Shift minutes"
              />
              <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>m</span>
              <button
                type="submit"
                className="ghost-action"
                style={{ padding: '0.3rem 0.65rem', fontSize: '0.74rem', color: '#4ade80', borderColor: 'rgba(74, 222, 128, 0.38)' }}
              >
                <Check size={12} /> {t.save}
              </button>
            </div>

            {onResetShiftOnly && (
              <button
                type="button"
                onClick={() => {
                  onResetShiftOnly();
                  setShowShiftEditor(false);
                }}
                className="ghost-action"
                style={{
                  fontSize: '0.73rem',
                  padding: '0.3rem 0.62rem',
                  color: '#fca5a5',
                  borderColor: 'rgba(239, 68, 68, 0.35)',
                }}
                title={t.resetShiftHint}
              >
                <RotateCcw size={12} /> {t.resetShiftOnly}
              </button>
            )}
          </form>
          <div style={{ fontSize: '0.69rem', color: 'var(--text-muted)', marginTop: '0.45rem' }}>
            {t.resetShiftHint}
          </div>
        </div>
      )}

      {/* Inline Multi-Slot Surge Windows Manager + Retroactive Apply */}
      {showRateWindowForm && (
        <div className="rate-window-form" style={{ marginTop: 0, gap: '0.7rem' }}>
          <div className="flex-between" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
              <Zap size={14} color="#fbbf24" />
              <strong style={{ fontSize: '0.84rem', color: '#fbbf24' }}>
                Surge Windows (Multiple Slots &amp; Retroactive)
              </strong>
              <span style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
                Base: ${settings.opiRate}/m
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setShowRateWindowForm(false);
                setEditingWindowId(null);
                setConfirmDeleteWindowId(null);
              }}
              className="ghost-action"
              style={{ padding: '0.2rem' }}
              aria-label="Close surge windows"
            >
              <X size={14} />
            </button>
          </div>

          {/* Saved slots for the selected date */}
          {windowsForDraftDate.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
              {windowsForDraftDate.map((win) => {
                const isLive = win.status === 'active';
                const isSched = win.status === 'scheduled';
                const isEditingThis = editingWindowId === win.id;
                const isConfirmDel = confirmDeleteWindowId === win.id;
                const origTag =
                  win.sourceZone && win.sourceZone !== 'local'
                    ? `${win.sourceStartTime || win.startTime}–${win.sourceEndTime || win.endTime} ${getShortZoneTag(win.sourceZone)}`
                    : null;

                return (
                  <div
                    key={win.id}
                    className="font-mono"
                    style={{
                      padding: '0.45rem 0.62rem',
                      borderRadius: '8px',
                      background: isEditingThis
                        ? 'rgba(56, 189, 248, 0.1)'
                        : isLive
                          ? 'rgba(245, 158, 11, 0.12)'
                          : 'rgba(15, 23, 42, 0.55)',
                      border: `1px solid ${
                        isEditingThis
                          ? 'rgba(56, 189, 248, 0.45)'
                          : isLive
                            ? 'rgba(245, 158, 11, 0.4)'
                            : 'var(--border-subtle)'
                      }`,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '0.5rem',
                      flexWrap: 'wrap',
                      fontSize: '0.75rem',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                      <span
                        style={{
                          fontSize: '0.64rem',
                          fontWeight: 700,
                          padding: '0.1rem 0.4rem',
                          borderRadius: '999px',
                          background: isLive
                            ? 'rgba(245, 158, 11, 0.25)'
                            : isSched
                              ? 'rgba(56, 189, 248, 0.18)'
                              : 'rgba(148, 163, 184, 0.14)',
                          color: isLive ? '#fbbf24' : isSched ? '#38bdf8' : 'var(--text-muted)',
                        }}
                      >
                        {isLive ? 'LIVE' : isSched ? 'UPCOMING' : 'ENDED'}
                      </span>
                      <strong style={{ color: '#fbbf24' }}>${Number(win.rate).toFixed(2)}/m</strong>
                      <span style={{ color: 'var(--text-primary)' }}>
                        {formatHHMM12h(win.startTime)}–{formatHHMM12h(win.endTime)}
                      </span>
                      {origTag && (
                        <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                          ({origTag})
                        </span>
                      )}
                      <span style={{ fontSize: '0.67rem', color: 'var(--text-muted)' }}>
                        · {win.rule === 'split' ? 'Split' : 'Full call'}
                      </span>
                    </div>

                    {isConfirmDel ? (
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                        <span style={{ fontSize: '0.69rem', color: '#fde68a' }}>Revert calls?</span>
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteRateWindow?.(win.id, true);
                            setConfirmDeleteWindowId(null);
                            if (editingWindowId === win.id) setEditingWindowId(null);
                          }}
                          className="ghost-action"
                          style={{ padding: '0.18rem 0.48rem', fontSize: '0.69rem', color: '#fca5a5', borderColor: 'rgba(239, 68, 68, 0.4)' }}
                        >
                          Revert &amp; Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteRateWindow?.(win.id, false);
                            setConfirmDeleteWindowId(null);
                            if (editingWindowId === win.id) setEditingWindowId(null);
                          }}
                          className="ghost-action"
                          style={{ padding: '0.18rem 0.48rem', fontSize: '0.69rem' }}
                        >
                          Delete Only
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteWindowId(null)}
                          className="ghost-action"
                          style={{ padding: '0.18rem 0.35rem', fontSize: '0.69rem' }}
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.32rem' }}>
                        {callsOnDraftDate.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              const res = onApplyRateWindow?.(win);
                              setWinFeedback(
                                res?.changedCount > 0
                                  ? `Applied $${Number(win.rate).toFixed(2)}/m to ${res.changedCount} call${res.changedCount === 1 ? '' : 's'}.`
                                  : 'No logged calls fell inside that time range.'
                              );
                            }}
                            className="ghost-action"
                            style={{ padding: '0.18rem 0.48rem', fontSize: '0.69rem', color: '#86efac', borderColor: 'rgba(74, 222, 128, 0.3)' }}
                            title="Re-apply this surge slot to all matching calls on this date"
                          >
                            Apply
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openRateWindowEditor(win)}
                          className="ghost-action"
                          style={{ padding: '0.2rem 0.42rem', fontSize: '0.69rem' }}
                          title="Edit this surge slot"
                        >
                          <Pencil size={11} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteWindowId(win.id)}
                          className="ghost-action"
                          style={{ padding: '0.2rem 0.42rem', fontSize: '0.69rem', color: '#fca5a5' }}
                          title="Delete this surge slot"
                        >
                          <Trash2 size={11} />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Add / Edit Surge Slot Form */}
          <form onSubmit={saveRateWindow} style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <label htmlFor="rate-win-date" style={{ fontSize: '0.73rem', color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                <Calendar size={12} /> Date
              </label>
              <input
                id="rate-win-date"
                type="date"
                value={activeDraftDate}
                onChange={(e) => {
                  setWinDateDraft(e.target.value || todayISO);
                  setEditingWindowId(null);
                  setWinError('');
                  setWinFeedback('');
                }}
                className="input font-mono"
                style={{ width: '138px', padding: '0.3rem 0.45rem', fontSize: '0.79rem' }}
                required
              />
              {activeDraftDate !== todayISO && (
                <button
                  type="button"
                  onClick={() => setWinDateDraft(todayISO)}
                  className="preset-chip"
                  style={{ padding: '0.22rem 0.5rem', fontSize: '0.7rem' }}
                >
                  Today
                </button>
              )}

              <label htmlFor="rate-win-start" style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
                From
              </label>
              <input
                id="rate-win-start"
                name="rateWindowStart"
                type="time"
                value={winStartDraft}
                onChange={(e) => {
                  setWinStartDraft(e.target.value);
                  setWinError('');
                  setWinFeedback('');
                }}
                className="input font-mono"
                style={{ width: '116px', padding: '0.3rem 0.45rem', fontSize: '0.81rem' }}
                required
              />
              <label htmlFor="rate-win-end" style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
                To
              </label>
              <input
                id="rate-win-end"
                name="rateWindowEnd"
                type="time"
                value={winEndDraft}
                onChange={(e) => {
                  setWinEndDraft(e.target.value);
                  setWinError('');
                  setWinFeedback('');
                }}
                className="input font-mono"
                style={{ width: '116px', padding: '0.3rem 0.45rem', fontSize: '0.81rem' }}
                required
              />
              <label htmlFor="rate-win-tz" style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
                TZ
              </label>
              <select
                id="rate-win-tz"
                value={winZoneDraft}
                onChange={(e) => {
                  setWinZoneDraft(e.target.value);
                  setWinError('');
                  setWinFeedback('');
                }}
                className="input font-mono"
                style={{ width: '118px', padding: '0.3rem 0.45rem', fontSize: '0.77rem' }}
              >
                {SURGE_ZONE_OPTIONS.map((z) => (
                  <option key={z.value} value={z.value}>
                    {z.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Always-clear Local AM/PM Preview */}
            {resolvedWinStart && resolvedWinEnd && (
              <div className="font-mono" style={{ fontSize: '0.74rem', color: '#38bdf8', display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <span>
                  → Your local time: <strong>{formatHHMM12h(resolvedWinStart)} – {formatHHMM12h(resolvedWinEnd)}</strong>
                </span>
                {winZoneDraft !== 'local' && (
                  <span style={{ color: 'var(--text-muted)', fontSize: '0.7rem' }}>
                    (from {formatHHMM12h(winStartDraft)}–{formatHHMM12h(winEndDraft)} {getShortZoneTag(winZoneDraft)})
                  </span>
                )}
              </div>
            )}

            {/* Row 2: Rate input (supports 0.13 & 0,13) + 1-click Rate Presets + Rule */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <label htmlFor="rate-win-val" style={{ fontSize: '0.73rem', color: '#fbbf24', fontWeight: 700 }}>
                Surge $/min
              </label>
              <input
                id="rate-win-val"
                name="rateWindowRate"
                type="text"
                inputMode="decimal"
                placeholder="0.13"
                value={winRateDraft}
                onChange={(e) => {
                  setWinRateDraft(e.target.value);
                  setWinError('');
                  setWinFeedback('');
                }}
                className="input font-mono"
                style={{ width: '78px', padding: '0.3rem 0.48rem', fontSize: '0.82rem', borderColor: 'rgba(251, 191, 36, 0.45)' }}
                required
              />

              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.28rem', flexWrap: 'wrap' }}>
                {surgeRatePresets.map((preset) => {
                  const isActivePreset =
                    Number.isFinite(parsedWinRate) && Math.abs(parsedWinRate - preset) < 0.0005;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => {
                        setWinRateDraft(preset.toFixed(2));
                        setWinError('');
                      }}
                      className={`preset-chip font-mono ${isActivePreset ? 'active' : ''}`}
                      style={{
                        padding: '0.22rem 0.48rem',
                        fontSize: '0.72rem',
                        color: isActivePreset ? '#fbbf24' : undefined,
                        borderColor: isActivePreset ? 'rgba(251, 191, 36, 0.55)' : undefined,
                      }}
                    >
                      ${preset.toFixed(2)}
                    </button>
                  );
                })}
              </div>

              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', marginLeft: 'auto', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Rule:</span>
                <button
                  type="button"
                  onClick={() => setWinRuleDraft('start')}
                  className={`preset-chip ${winRuleDraft === 'start' ? 'active' : ''}`}
                  title="If a call starts inside this window, 100% of it stays at surge rate even after the window ends"
                >
                  Start-time (Full call)
                </button>
                <button
                  type="button"
                  onClick={() => setWinRuleDraft('split')}
                  className={`preset-chip ${winRuleDraft === 'split' ? 'active' : ''}`}
                  title="Only minutes overlapping the window earn surge rate"
                >
                  Split overlap
                </button>
              </div>
            </div>

            {/* Row 3: Retroactive Call Match Preview + Save Button */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.6rem',
                flexWrap: 'wrap',
                paddingTop: '0.45rem',
                borderTop: '1px solid var(--border-subtle)',
              }}
            >
              <label
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  fontSize: '0.75rem',
                  color: draftWindowImpact.matchedCount > 0 ? '#86efac' : 'var(--text-muted)',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={winApplyExisting}
                  onChange={(e) => setWinApplyExisting(e.target.checked)}
                />
                {draftWindowImpact.matchedCount > 0 ? (
                  <span>
                    Update <strong>{draftWindowImpact.matchedCount}</strong> logged call
                    {draftWindowImpact.matchedCount === 1 ? '' : 's'} in this range
                    {Math.abs(draftWindowImpact.deltaDollars) >= 0.005
                      ? ` (${draftWindowImpact.deltaDollars >= 0 ? '+' : ''}$${draftWindowImpact.deltaDollars.toFixed(2)})`
                      : ' (already at this rate)'}
                  </span>
                ) : (
                  <span>
                    Auto-apply to existing calls in this range ({callsOnDraftDate.length} logged on {activeDraftDate === todayISO ? 'today' : activeDraftDate})
                  </span>
                )}
              </label>

              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                {editingWindowId && (
                  <button
                    type="button"
                    onClick={() => resetSurgeDraftForNewSlot(activeDraftDate)}
                    className="ghost-action"
                    style={{ padding: '0.35rem 0.65rem', fontSize: '0.75rem' }}
                  >
                    + New Slot
                  </button>
                )}
                <button
                  type="submit"
                  className="btn btn-primary"
                  style={{ padding: '0.38rem 0.85rem', fontSize: '0.77rem' }}
                >
                  <Check size={13} />
                  {editingWindowId
                    ? winApplyExisting && draftWindowImpact.matchedCount > 0
                      ? `Save & Update ${draftWindowImpact.matchedCount}`
                      : 'Update Slot'
                    : winApplyExisting && draftWindowImpact.matchedCount > 0
                      ? `Add Slot & Update ${draftWindowImpact.matchedCount}`
                      : 'Add Surge Slot'}
                </button>
              </div>
            </div>
          </form>

          {winFeedback && (
            <div style={{ fontSize: '0.74rem', color: '#86efac', fontWeight: 600 }}>{winFeedback}</div>
          )}
          {winError && (
            <div style={{ fontSize: '0.75rem', color: '#f87171', fontWeight: 600 }}>{winError}</div>
          )}
        </div>
      )}

      {/* =====================================================================
          ROW 1: HERO COCKPIT BENTO (Live Earnings + 4 KPI Tiles | SVG Shift Ring)
         ===================================================================== */}
      <div className="cockpit-hero-grid">
        {/* LEFT HERO CARD: Live Earnings Cockpit + 4 Always-Visible KPI Bento Tiles */}
        <section
          className="card cockpit-hero-card"
          style={{
            marginTop: 0,
            borderColor: isCallActive
              ? isActiveCallBoosted
                ? 'rgba(245, 158, 11, 0.58)'
                : activeCallType === 'VRI'
                  ? 'rgba(167, 139, 250, 0.55)'
                  : 'rgba(34, 197, 94, 0.55)'
              : verifyingCall
                ? 'rgba(245, 158, 11, 0.45)'
                : 'var(--border-subtle)',
          }}
        >
          {/* Top metadata row */}
          <div>
            <div className="flex-between" style={{ marginBottom: '0.65rem', gap: '0.5rem', flexWrap: 'wrap' }}>
              <span className="section-label">
                {t.todayPrefix} · {todayDateLabel}
              </span>
              <span
                className="font-mono"
                style={{
                  fontSize: '0.72rem',
                  fontWeight: 600,
                  color: isCallActive
                    ? isActiveCallBoosted
                      ? '#fbbf24'
                      : '#4ade80'
                    : 'var(--text-muted)',
                  background: isCallActive
                    ? isActiveCallBoosted
                      ? 'rgba(245, 158, 11, 0.12)'
                      : 'rgba(34, 197, 94, 0.12)'
                    : 'var(--bg-well)',
                  border: '1px solid var(--border-subtle)',
                  padding: '0.18rem 0.55rem',
                  borderRadius: '999px',
                }}
              >
                {isCallActive
                  ? `${isActiveCallBoosted ? '⚡ ' : ''}$${livePerHour.toFixed(2)}/h · +$${livePerSec.toFixed(4)}/s`
                  : `$${(settings.opiRate * 60).toFixed(2)}/h base · +$${(settings.opiRate / 60).toFixed(4)}/s`}
              </span>
            </div>

            {/* Giant Live Money + Primary Call Controls */}
            <div
              className="flex-between"
              style={{ alignItems: 'center', gap: '0.85rem', flexWrap: 'wrap' }}
            >
              <div>
                <FintechMoney
                  amount={totalEarnedToday}
                  size="3.35rem"
                  showThirdDigit={isCallActive}
                />
                {hasNetConfig && totalEarnedToday > 0 && (
                  <div className="font-mono" style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: '0.28rem' }}>
                    {t.netShort} ~${todayNetEstimate.toFixed(2)}
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                {isCallActive ? (
                  <>
                    <button
                      type="button"
                      onClick={() => onSwitchActiveCallType(activeCallType === 'OPI' ? 'VRI' : 'OPI')}
                      className="pill-btn font-mono"
                      style={{
                        background: isActiveCallBoosted
                          ? 'rgba(245, 158, 11, 0.16)'
                          : activeCallType === 'VRI'
                            ? 'rgba(167, 139, 250, 0.16)'
                            : 'rgba(34, 197, 94, 0.14)',
                        borderColor: isActiveCallBoosted
                          ? '#f59e0b'
                          : activeCallType === 'VRI'
                            ? '#a78bfa'
                            : '#22c55e',
                        color: 'var(--text-primary)',
                        fontSize: '0.86rem',
                        padding: '0.48rem 0.82rem',
                      }}
                      title="Click to switch between OPI and VRI"
                    >
                      {activeCallType === 'VRI' ? <Video size={14} /> : <Mic size={14} />}
                      <span>
                        {formatDurationHMS(durationSeconds)} · +${liveCallWhole}
                        <span style={{ opacity: 0.58 }}>{liveCallThird}</span>
                        {isActiveCallBoosted ? ' ⚡' : ''}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={onStopCall}
                      className="btn btn-danger"
                      style={{ padding: '0.5rem 0.92rem', fontSize: '0.82rem' }}
                    >
                      <PhoneOff size={14} /> {t.endCall}
                    </button>
                    <button
                      type="button"
                      onClick={onDiscardActiveCall}
                      className="ghost-action"
                      style={{ padding: '0.44rem', color: '#f87171' }}
                      title="Discard accidental call"
                    >
                      <XCircle size={15} />
                    </button>
                  </>
                ) : verifyingCall ? (
                  <button
                    type="button"
                    onClick={() => onStartManualCall(verifyingCall.callType)}
                    className="pill-btn paused font-mono"
                  >
                    Detecting ({Math.floor(verifyingCall.elapsedSec)}s/{verifyingCall.targetSec}s) · Start Now
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onStartManualCall('OPI')}
                    className="btn btn-call"
                    style={{ padding: '0.56rem 1.15rem', fontSize: '0.84rem' }}
                  >
                    <Phone size={14} /> {t.startManualCall}
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* 4 ALWAYS-VISIBLE AUTOMATIC KPI BENTO TILES (100% derived from calls) */}
          <div className="kpi-bento-grid">
            {/* Tile 1: Talk Time */}
            <div className="kpi-tile">
              <span className="kpi-tile-label">
                <Clock size={11} color="#2dd4bf" /> Talk Time
              </span>
              <span className="kpi-tile-val">{formatDurationCompact(totalSecondsToday)}</span>
              <span className="kpi-tile-sub">of {snap.activeSimHoursLabel} {t.targetLabel}</span>
            </div>

            {/* Tile 2: Talk Rate ($/hr) */}
            <div className="kpi-tile">
              <span className="kpi-tile-label">
                <DollarSign size={11} color="#4ade80" /> {t.talkPerHr}
              </span>
              <span className="kpi-tile-val" style={{ color: '#4ade80' }}>
                ${todayAnalytics.talkPerHr.toFixed(2)}
                <span style={{ fontSize: '0.68em', opacity: 0.75 }}>/h</span>
              </span>
              <span className="kpi-tile-sub">
                base ${(settings.opiRate * 60).toFixed(2)}/h
              </span>
            </div>

            {/* Tile 3: Calls Today */}
            <div className="kpi-tile">
              <span className="kpi-tile-label">
                <PhoneCall size={11} color="#a78bfa" /> {t.callsLabel}
              </span>
              <span className="kpi-tile-val">{todayAnalytics.count}</span>
              <span className="kpi-tile-sub">
                {todayAnalytics.count > 0
                  ? `${t.avgLabel} ${todayAnalytics.avgMin}m · ${t.maxLabel} ${todayAnalytics.maxMin}m`
                  : 'no calls yet'}
              </span>
            </div>

            {/* Tile 4: Surge Bonus or OPI / VRI Mix */}
            <div className="kpi-tile">
              {todaySurgeBonusDollars >= 0.01 ? (
                <>
                  <span className="kpi-tile-label">
                    <Zap size={11} color="#fbbf24" /> {t.surgeBonus}
                  </span>
                  <span className="kpi-tile-val" style={{ color: '#fbbf24' }}>
                    +${todaySurgeBonusDollars.toFixed(2)}
                  </span>
                  <span className="kpi-tile-sub">extra pay today</span>
                </>
              ) : (
                <>
                  <span className="kpi-tile-label">
                    <Activity size={11} color="#38bdf8" /> OPI / VRI
                  </span>
                  <span className="kpi-tile-val" style={{ color: todayAnalytics.count > 0 ? '#38bdf8' : 'var(--text-muted)' }}>
                    {todayAnalytics.count > 0 ? `${todayAnalytics.opiPct}%` : '—'}
                  </span>
                  <span className="kpi-tile-sub">
                    {todayAnalytics.count > 0
                      ? `OPI · ${todayAnalytics.vriPct}% VRI`
                      : 'call mix'}
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Portal Reconciliation Callout (when Surge > 0) */}
          {todaySurgeBonusDollars >= 0.01 && (
            <div
              className="font-mono"
              style={{
                padding: '0.45rem 0.75rem',
                borderRadius: '8px',
                background: 'rgba(245, 158, 11, 0.09)',
                border: '1px solid rgba(245, 158, 11, 0.28)',
                fontSize: '0.73rem',
                color: '#fde68a',
                display: 'flex',
                alignItems: 'center',
                gap: '0.45rem',
                flexWrap: 'wrap',
              }}
            >
              <Zap size={12} color="#fbbf24" />
              <span>
                {t.portalReconcileBase} <strong>~${todayPortalBaseEstimate.toFixed(2)}</strong>{' '}
                {t.portalReconcileSurge} <strong>+${todaySurgeBonusDollars.toFixed(2)}</strong>
              </span>
            </div>
          )}

          {/* Gentle Wellbeing Break Nudge */}
          {!dismissedBreakNudge &&
            ((isCallActive && durationSeconds >= 3600) ||
              (!isCallActive && totalSecondsToday >= 10800)) && (
              <div
                style={{
                  padding: '0.45rem 0.75rem',
                  borderRadius: '8px',
                  background: 'rgba(45, 212, 191, 0.09)',
                  border: '1px solid rgba(45, 212, 191, 0.28)',
                  fontSize: '0.74rem',
                  color: '#99f6e4',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.5rem',
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                  <Coffee size={13} />
                  {isCallActive && durationSeconds >= 3600
                    ? t.breakNudgeLongCall
                    : t.breakNudgeShift}
                </span>
                <button
                  type="button"
                  onClick={() => setDismissedBreakNudge(true)}
                  style={{ background: 'none', border: 'none', color: '#99f6e4', cursor: 'pointer', padding: '0.1rem' }}
                  aria-label="Dismiss break reminder"
                >
                  ✕
                </button>
              </div>
            )}
        </section>

        {/* RIGHT HERO CARD: Circular SVG Shift Ring + ETA + Waiting + Active Goal */}
        <section className="card ring-gauge-card" style={{ marginTop: 0 }}>
          <div className="ring-gauge-top">
            <ShiftProgressRing
              pct={effectiveDailyPct}
              isSurge={isActiveCallBoosted}
              isCallActive={isCallActive}
              speedLabel={
                isCallActive
                  ? `${isActiveCallBoosted ? '⚡' : ''}$${livePerHour.toFixed(2)}/h`
                  : `$${(settings.opiRate * 60).toFixed(2)}/h`
              }
            />

            <div style={{ minWidth: 0, flex: 1 }}>
              <span className="section-label" style={{ color: '#2dd4bf' }}>
                {t.talkTimeLeftToday}
              </span>

              {remainingDollarsToday <= 0.005 && (snap.rawRemainingTodaySeconds || 0) <= 0 ? (
                <div
                  className="font-mono"
                  style={{ fontSize: '1.25rem', fontWeight: 800, color: '#4ade80', marginTop: '0.3rem' }}
                >
                  {t.shiftComplete}
                </div>
              ) : (
                <>
                  <div
                    className="font-mono"
                    style={{
                      fontSize: '1.65rem',
                      fontWeight: 800,
                      color: isCallActive ? '#2dd4bf' : 'var(--text-primary)',
                      lineHeight: 1.08,
                      marginTop: '0.28rem',
                    }}
                  >
                    {isCallActive
                      ? formatDurationHMS(snap.rawRemainingTodaySeconds || 0)
                      : snap.rawRemainingTodayHoursLabel || formatDurationCompact(snap.rawRemainingTodaySeconds || 0)}
                  </div>
                  <div className="font-mono" style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: '0.22rem' }}>
                    ${remainingDollarsToday.toFixed(2)} {t.leftParen} of ${dailyGoalDollars.toFixed(2)}
                  </div>
                  {todayAnalytics.etaFinishLabel && (
                    <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)', marginTop: '0.26rem' }}>
                      {t.estFinishAt} <strong style={{ color: '#e2e8f0' }}>~{todayAnalytics.etaFinishLabel}</strong>{' '}
                      ({todayAnalytics.utilPct}% {t.utilShort})
                    </div>
                  )}
                </>
              )}

              {isShiftOnline && !isCallActive && waitingSeconds >= 10 && (
                <div
                  className="font-mono"
                  style={{
                    marginTop: '0.45rem',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                    fontSize: '0.71rem',
                    fontWeight: 600,
                    color: '#38bdf8',
                    background: 'rgba(56, 189, 248, 0.12)',
                    border: '1px solid rgba(56, 189, 248, 0.28)',
                    padding: '0.16rem 0.5rem',
                    borderRadius: '999px',
                  }}
                >
                  <span className="status-dot" style={{ background: '#38bdf8' }} />
                  {t.waitingNow} {formatDurationCompact(waitingSeconds)}
                </div>
              )}
            </div>
          </div>

          {/* Compact Currently Funding Strip */}
          <div style={{ paddingTop: '0.8rem', borderTop: '1px solid var(--border-subtle)' }}>
            {activeGoal ? (
              <>
                <div className="flex-between" style={{ gap: '0.5rem' }}>
                  <span className="section-label" style={{ color: '#4ade80' }}>
                    {t.currentlyFunding}
                  </span>
                  <span style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                    {activeGoal.name}
                  </span>
                </div>
                <div style={{ fontSize: '0.79rem', color: 'var(--text-secondary)', marginTop: '0.28rem' }}>
                  <strong className="font-mono" style={{ color: 'var(--text-primary)' }}>
                    ${activeGoal.remainingDollars.toFixed(2)}
                  </strong>{' '}
                  left · ~<strong style={{ color: 'var(--text-primary)' }}>{formatHoursMinutes(activeGoal.remainingTalkMins)}</strong> talk
                  {activeGoal.finishesToday ? (
                    <span style={{ color: '#2dd4bf', fontWeight: 600 }}> · finishes today</span>
                  ) : activeGoal.willUnlock && activeGoal.unlockLabel ? (
                    <span style={{ color: '#38bdf8', fontWeight: 600 }}> · {activeGoal.unlockLabel}</span>
                  ) : null}
                </div>
              </>
            ) : (
              <>
                <span className="section-label" style={{ color: '#4ade80' }}>
                  {t.cycleGoalProgress}
                </span>
                <div style={{ fontSize: '0.84rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '0.25rem' }}>
                  {mainGoalRemainingDollars <= 0
                    ? `$${Math.round(mainGoal)} goal reached!`
                    : `$${mainGoalRemainingDollars.toFixed(2)} left · ~${formatHoursMinutes(mainGoalRemainingMins)} talk`}
                </div>
              </>
            )}
          </div>
        </section>
      </div>

      {/* =====================================================================
          ROW 2: PAYCHECK CYCLE + VISUAL 14-DAY CHART  |  GOALS SIDE-BY-SIDE
         ===================================================================== */}
      <div className="mid-bento-grid">
        {/* LEFT: Paycheck Cycle + Always-Visible 14-Day Bar Chart */}
        <section className="card" style={{ marginTop: 0 }}>
          {/* Header Row: Cycle Dates + Payday + 14-Day / Monthly Switch */}
          <div className="flex-between" style={{ marginBottom: '0.95rem', gap: '0.55rem', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={openScheduleEditor}
                className={`cycle-date-btn ${showScheduleEditor ? 'active' : ''}`}
                title="Click to adjust your 14-day pay cycle start date"
              >
                <Calendar size={12} />
                <span>{snap.periodLabel}</span>
              </button>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                {snap.calendarDaysRemainingAfterToday > 0
                  ? `${snap.calendarDaysRemainingAfterToday} ${t.daysLeft}`
                  : t.finalDay}
                {snap.paydayLabel ? ` · ${t.paydayEst} ~${snap.paydayLabel}` : ''}
              </span>
            </div>

            <div className="segmented">
              <button
                type="button"
                className={`segmented-btn ${cycleMode === 'biweekly' ? 'active' : ''}`}
                onClick={() => onUpdateSettings({ payCycleMode: 'biweekly' })}
              >
                14-Day
              </button>
              <button
                type="button"
                className={`segmented-btn ${cycleMode === 'monthly' ? 'active' : ''}`}
                onClick={() => onUpdateSettings({ payCycleMode: 'monthly' })}
              >
                Monthly
              </button>
            </div>
          </div>

          {/* Inline Pay Cycle Start Date Picker */}
          {showScheduleEditor && (
            <form onSubmit={saveCycleSchedule} className="sync-portal-box" style={{ marginTop: 0, marginBottom: '1rem' }}>
              <div className="flex-between" style={{ marginBottom: '0.6rem', gap: '0.5rem' }}>
                <span style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                  Pay Cycle Schedule
                </span>
                <button
                  type="button"
                  onClick={() => setShowScheduleEditor(false)}
                  className="ghost-action"
                  style={{ padding: '0.2rem' }}
                  aria-label="Close pay cycle schedule editor"
                >
                  <X size={14} />
                </button>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                <label htmlFor="cycle-start-date" style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                  Cycle starts:
                </label>
                <input
                  id="cycle-start-date"
                  name="cycleStartDate"
                  type="date"
                  value={cycleStartDraft}
                  onChange={(e) => setCycleStartDraft(e.target.value)}
                  className="input font-mono"
                  style={{ width: '160px', padding: '0.32rem 0.55rem', fontSize: '0.82rem' }}
                  required
                />
                <button type="submit" className="btn btn-primary" style={{ padding: '0.38rem 0.85rem', fontSize: '0.78rem' }}>
                  <Check size={13} /> Save
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onChangeCycleAnchor?.(DEFAULT_CYCLE_ANCHOR_ISO);
                    setShowScheduleEditor(false);
                  }}
                  className="ghost-action"
                  style={{ fontSize: '0.75rem', padding: '0.32rem 0.6rem' }}
                >
                  Reset
                </button>
              </div>
              {previewScheduleObj && (
                <div className="font-mono" style={{ marginTop: '0.65rem', fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                  14-Day: <strong style={{ color: 'var(--text-primary)' }}>{formatDate(previewScheduleObj.bw.start)} – {formatDate(previewScheduleObj.bw.end)}</strong>
                  {' · '}
                  Monthly: <strong style={{ color: '#38bdf8' }}>{formatDate(previewScheduleObj.tc.start)} – {formatDate(previewScheduleObj.tc.end)}</strong>
                </div>
              )}
            </form>
          )}

          {syncPanelLocation === 'card2' && (
            <div style={{ marginBottom: '1rem' }}>{renderSyncPortalForm()}</div>
          )}

          {/* Headline: Earned / Goal + Verdict Pill */}
          <div
            id="paycheck-goal-anchor"
            className="flex-between"
            style={{ alignItems: 'flex-end', flexWrap: 'wrap', gap: '0.85rem', marginBottom: '1rem' }}
          >
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: '0.85rem', flexWrap: 'wrap' }}>
              <div className="editable-field-group">
                <span className="editable-field-hint">{t.earnedThisCycle}</span>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                  <FintechMoney amount={snap.periodEarnedSoFar} size="2.15rem" />
                  <button
                    type="button"
                    onClick={() => openSyncPanel('card2')}
                    className="inline-action-btn emerald"
                    title="Enter your current portal balance"
                  >
                    <RefreshCw size={11} /> {t.updateBalance}
                  </button>
                </div>
                {hasNetConfig && snap.periodEarnedSoFar > 0 && (
                  <span className="font-mono" style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '0.16rem' }}>
                    {t.netShort} ~${cycleNetEstimate.toFixed(2)}
                  </span>
                )}
              </div>

              <span style={{ fontSize: '0.88rem', color: 'var(--text-muted)', paddingBottom: '0.38rem' }}>
                /
              </span>

              <div className="editable-field-group">
                <span className="editable-field-hint">{t.paycheckGoal}</span>
                {editingMainGoal ? (
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                    <span className="font-mono" style={{ color: 'var(--text-muted)', fontSize: '1rem' }}>$</span>
                    <input
                      id="main-goal-input"
                      name="mainGoal"
                      type="number"
                      step="10"
                      min="10"
                      autoFocus
                      value={mainGoalDraft}
                      onChange={(e) => setMainGoalDraft(e.target.value)}
                      onBlur={commitMainGoal}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') commitMainGoal();
                        if (e.key === 'Escape') setEditingMainGoal(false);
                      }}
                      className="input font-mono"
                      style={{ width: '90px', padding: '0.24rem 0.45rem', fontSize: '1rem', fontWeight: 700 }}
                    />
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        commitMainGoal();
                      }}
                      className="btn btn-primary"
                      style={{ padding: '0.28rem 0.5rem' }}
                    >
                      <Check size={12} />
                    </button>
                  </div>
                ) : (
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
                    <span
                      className="font-mono"
                      style={{ fontSize: '1.55rem', fontWeight: 700, color: 'var(--text-primary)', lineHeight: 1.1 }}
                    >
                      ${Math.round(mainGoal)}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setMainGoalDraft(String(Math.round(mainGoal)));
                        setEditingMainGoal(true);
                      }}
                      className="inline-action-btn sky"
                      title="Change paycheck goal"
                    >
                      <Pencil size={10} /> {t.editGoal}
                    </button>
                  </div>
                )}
                {hasNetConfig && mainGoal > 0 && (
                  <span className="font-mono" style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '0.16rem' }}>
                    {t.netShort} ~${goalNetEstimate.toFixed(0)}
                  </span>
                )}
              </div>
            </div>

            <div>
              {snap.goalHit.alreadyHit ? (
                <span className="verdict-pill success">
                  <Check size={13} /> Goal reached (+${(snap.periodEarnedSoFar - mainGoal).toFixed(0)})
                </span>
              ) : !snap.canReachGoalCapacity ? (
                <span className="verdict-pill warn">No workdays enabled</span>
              ) : snap.goalHit.reached ? (
                <span className="verdict-pill success">
                  <Check size={13} /> {t.hitsOn} ${Math.round(mainGoal)} {t.onDate} {snap.goalHit.label}
                  {snap.goalHit.buffer >= 5 ? ` (+~$${snap.goalHit.buffer.toFixed(0)})` : ''}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={onEnableAutoFit}
                  className="verdict-pill warn"
                  title="Auto-calculate daily hours needed to reach your goal"
                >
                  ~${snap.goalHit.shortfall.toFixed(0)} {t.shortOnPlan}
                  {snap.exactHoursPerDayToHitGoal > 0 ? ` · ${t.needPerDay} ${snap.hoursPerDayLabel}/day` : ''}
                </button>
              )}
            </div>
          </div>

          {/* ALWAYS-VISIBLE 14-DAY / 28-DAY CYCLE BAR CHART WITH DASHED DAILY TARGET LINE */}
          <div className="cycle-chart-box">
            <div className="flex-between" style={{ marginBottom: '0.45rem', gap: '0.5rem', flexWrap: 'wrap' }}>
              <span className="section-label">{t.dailyChartTitle}</span>
              <div className="font-mono" style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                {snap.avgPerWorkedDay > 0 && (
                  <span>
                    {t.avgPerDay}: <strong style={{ color: 'var(--text-primary)' }}>${snap.avgPerWorkedDay.toFixed(2)}</strong>
                  </span>
                )}
                {snap.activeDaysWorked > 0 && (
                  <span>
                    {snap.activeDaysWorked}d · {formatDurationCompact(snap.periodTalkSecondsSoFar)}
                  </span>
                )}
                {snap.prevCycleDeltaPct !== null && (
                  <span style={{ color: snap.prevCycleDeltaPct >= 0 ? '#4ade80' : '#fbbf24', fontWeight: 700 }}>
                    {snap.prevCycleDeltaPct >= 0 ? '+' : ''}
                    {snap.prevCycleDeltaPct}% {t.vsPrevCycle}
                  </span>
                )}
              </div>
            </div>

            <div
              className="cycle-chart-plot"
              style={{
                gridTemplateColumns: `repeat(${snap.dayBars.length}, minmax(0, 1fr))`,
                gap: snap.dayBars.length > 16 ? '3px' : '6px',
              }}
            >
              {targetLineBottomPct !== null && (
                <div
                  className="cycle-target-line"
                  style={{ bottom: `calc(16px + ${(targetLineBottomPct / 100) * 84}px)` }}
                >
                  <span className="cycle-target-tag">~${snap.perDayDollars.toFixed(0)}/d</span>
                </div>
              )}

              {snap.dayBars.map((bar) => {
                const barHeightPx =
                  chartMaxVal > 0 && bar.earnings > 0
                    ? Math.max(6, Math.round((bar.earnings / chartMaxVal) * 84))
                    : 3;
                const hitTarget = bar.earnings >= snap.perDayDollars && snap.perDayDollars > 0;
                const tip = bar.isFuture
                  ? `${bar.shortDateWithDay} (upcoming)`
                  : `${bar.shortDateWithDay}: $${bar.earnings.toFixed(2)} · ${formatDurationCompact(bar.seconds)} · ${bar.callsCount} calls`;
                return (
                  <div key={bar.date} className="cycle-bar-col" title={tip}>
                    {bar.earnings > 0 && snap.dayBars.length <= 15 && (
                      <span
                        className="font-mono"
                        style={{
                          fontSize: '0.58rem',
                          color: bar.isToday ? '#4ade80' : 'var(--text-muted)',
                          lineHeight: 1,
                        }}
                      >
                        ${Math.round(bar.earnings)}
                      </span>
                    )}
                    <div
                      className="cycle-bar-pill"
                      style={{
                        height: `${barHeightPx}px`,
                        background: bar.isToday
                          ? 'linear-gradient(180deg, #4ade80, #16a34a)'
                          : bar.isFuture
                            ? 'rgba(148, 163, 184, 0.14)'
                            : hitTarget
                              ? 'linear-gradient(180deg, #34d399, #059669)'
                              : bar.earnings > 0
                                ? 'rgba(56, 189, 248, 0.75)'
                                : 'rgba(148, 163, 184, 0.12)',
                        boxShadow: bar.isToday ? '0 0 12px rgba(74, 222, 128, 0.35)' : 'none',
                      }}
                    />
                    <span
                      className="font-mono"
                      style={{
                        fontSize: '0.62rem',
                        fontWeight: bar.isToday ? 700 : 500,
                        color: bar.isToday ? '#4ade80' : 'var(--text-muted)',
                        lineHeight: 1,
                      }}
                    >
                      {bar.dayNum}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 3-SEGMENT GOAL RUNWAY BAR + LEGEND + PACE TRIGGER */}
          <div>
            <div
              className="flex-between font-mono"
              style={{ marginBottom: '0.4rem', fontSize: '0.75rem', gap: '0.5rem', flexWrap: 'wrap' }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                <strong style={{ color: '#4ade80' }}>
                  {Math.round(snap.earnedGoalPct)}% {t.earnedPct}
                </strong>
                {todayBarPct > 0.3 && (
                  <span style={{ color: '#38bdf8' }}>
                    → {Math.round(snap.withTodayGoalPct)}% {t.afterToday}
                  </span>
                )}
              </div>
              <span style={{ color: mainGoalRemainingDollars <= 0 ? '#4ade80' : 'var(--text-secondary)' }}>
                {mainGoalRemainingDollars <= 0
                  ? t.goalHit
                  : `$${mainGoalRemainingDollars.toFixed(2)} ${t.leftToGoal}`}
              </span>
            </div>

            <div className="goal-runway-track" style={{ position: 'relative', overflow: 'visible' }}>
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  display: 'flex',
                  borderRadius: '999px',
                  overflow: 'hidden',
                }}
              >
                {earnedBarPct > 0 && (
                  <div
                    className="goal-runway-earned"
                    style={{
                      width: `${earnedBarPct}%`,
                      borderRadius: todayBarPct <= 0 && futureBarPct <= 0 ? '999px' : undefined,
                    }}
                  />
                )}
                {todayBarPct > 0 && (
                  <div
                    className="goal-runway-today"
                    style={{
                      width: `${todayBarPct}%`,
                      borderRadius:
                        earnedBarPct <= 0 && futureBarPct <= 0
                          ? '999px'
                          : earnedBarPct <= 0
                            ? '999px 4px 4px 999px'
                            : futureBarPct <= 0
                              ? '4px 999px 999px 4px'
                              : '4px',
                    }}
                  />
                )}
                {futureBarPct > 0 && (
                  <div
                    className="goal-runway-planned"
                    style={{
                      width: `${futureBarPct}%`,
                      borderRadius: earnedBarPct <= 0 && todayBarPct <= 0 ? '999px' : undefined,
                    }}
                  />
                )}
              </div>

              {/* Subtle GPS-style Goal Milestone Exit Pins along the cycle route */}
              {mainGoal > 0 &&
                snap.goalMilestones.map((g) => {
                  const pct = (Number(g.targetCumulative || 0) / mainGoal) * 100;
                  if (pct <= 2 || pct >= 99) return null;
                  return (
                    <span
                      key={g.id}
                      className={`runway-milestone-pin ${g.isFunded ? 'funded' : ''}`}
                      style={{ left: `${pct}%` }}
                      title={`${g.name}: $${Math.round(g.targetCumulative)} cumulative (${g.isFunded ? 'Covered ✓' : `$${g.remainingDollars.toFixed(2)} left`})`}
                    />
                  );
                })}
            </div>

            <div
              className="flex-between"
              style={{ marginTop: '0.72rem', gap: '0.55rem', flexWrap: 'wrap', alignItems: 'center' }}
            >
              <div className="equation-strip" style={{ marginTop: 0, fontSize: '0.74rem' }}>
                <span className="equation-item">
                  <span className="equation-dot" style={{ background: '#22c55e' }} />
                  <strong className="font-mono" style={{ color: '#4ade80' }}>
                    ${snap.periodEarnedSoFar.toFixed(2)}
                  </strong>
                </span>
                <span className="equation-op">·</span>
                <span className="equation-item" style={{ opacity: snap.includeRestOfToday ? 1 : 0.5 }}>
                  <span className="equation-dot" style={{ background: '#38bdf8' }} />
                  <strong className="font-mono" style={{ color: '#38bdf8' }}>
                    +~${snap.restOfTodayDollars.toFixed(0)}
                  </strong>{' '}
                  today
                </span>
                <span className="equation-op">·</span>
                <span className="equation-item">
                  <span className="equation-dot" style={{ background: '#94a3b8' }} />
                  <strong className="font-mono" style={{ color: 'var(--text-secondary)' }}>
                    +~${snap.futureDaysDollars.toFixed(0)}
                  </strong>{' '}
                  ({snap.activePlannedDays}d × {snap.activeSimHoursLabel})
                </span>
                {isAutoFitGoal && !snap.isAutoFitCapped && (
                  <span className="goal-badge funded">Auto-Fit</span>
                )}
              </div>

              <button
                type="button"
                onClick={() => setShowPacePlanner((v) => !v)}
                className={`ghost-action ${showPacePlanner ? 'active' : ''}`}
                style={{ fontSize: '0.75rem', padding: '0.3rem 0.65rem' }}
              >
                {showPacePlanner ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                {showPacePlanner ? t.hidePace : t.adjustPace}
              </button>
            </div>
          </div>

          {/* Collapsible Pace Simulator */}
          {showPacePlanner && (
            <div className="pace-box" style={{ marginTop: '0.85rem' }}>
              <div className="pace-grid">
                <div>
                  <div className="flex-between" style={{ marginBottom: '0.25rem', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <span style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
                      Hours per workday
                    </span>
                    <span className="font-mono" style={{ fontSize: '0.86rem', fontWeight: 700, color: isAutoFitGoal ? '#4ade80' : '#38bdf8' }}>
                      {snap.activeSimHoursLabel}{' '}
                      <span style={{ color: 'var(--text-muted)', fontWeight: 500, fontSize: '0.76rem' }}>
                        (+${snap.perDayDollars.toFixed(0)}/day)
                      </span>
                    </span>
                  </div>
                  <input
                    id="hours-per-day-slider"
                    name="hoursPerDay"
                    type="range"
                    min="2"
                    max="12"
                    step="0.25"
                    value={Math.min(12, Math.max(2, snap.activeSimHours))}
                    onChange={(e) => onChangeSimHours?.(parseFloat(e.target.value))}
                    className="sim-slider"
                  />
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap', marginTop: '0.6rem' }}>
                    {[4, 6, 8, 10].map((h) => (
                      <button
                        key={h}
                        type="button"
                        onClick={() => onChangeSimHours?.(h)}
                        className={`preset-chip font-mono ${!isAutoFitGoal && Math.abs(snap.activeSimHours - h) < 0.05 ? 'active' : ''}`}
                      >
                        {h}h
                      </button>
                    ))}
                    {!snap.goalHit.alreadyHit &&
                      snap.canReachGoalCapacity &&
                      snap.exactHoursPerDayToHitGoal > 0 && (
                        <button
                          type="button"
                          onClick={onEnableAutoFit}
                          className={`autofit-btn ${isAutoFitGoal ? (snap.isAutoFitCapped ? 'capped' : 'active') : ''}`}
                        >
                          {isAutoFitGoal && !snap.isAutoFitCapped ? <Check size={13} /> : <Zap size={13} />}
                          {isAutoFitGoal
                            ? snap.isAutoFitCapped
                              ? `Cap 16h/d (need ${snap.hoursPerDayLabel})`
                              : `Auto-Fit (${snap.activeSimHoursLabel}/d)`
                            : `Auto-Fit (${snap.hoursPerDayLabel})`}
                        </button>
                      )}
                  </div>
                </div>

                <div className="pace-days-col">
                  <div className="flex-between" style={{ marginBottom: '0.5rem', gap: '0.5rem' }}>
                    <span style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
                      Future workdays
                    </span>
                    <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                      {snap.daysOffRemaining === 0 ? 'All days on' : `${snap.daysOffRemaining}d off`}
                    </span>
                  </div>
                  <div className="day-stepper">
                    <button
                      type="button"
                      onClick={() => onChangePlannedFutureDays?.(Math.max(0, snap.activePlannedDays - 1))}
                      disabled={snap.activePlannedDays <= 0}
                      className="stepper-btn"
                      aria-label="Decrease planned future days"
                    >
                      <Minus size={14} />
                    </button>
                    <div className="stepper-readout">
                      <strong className="font-mono" style={{ fontSize: '1.1rem', color: 'var(--text-primary)' }}>
                        {snap.activePlannedDays}
                      </strong>{' '}
                      <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                        / {snap.calendarDaysRemainingAfterToday} left
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onChangePlannedFutureDays?.(
                          Math.min(snap.calendarDaysRemainingAfterToday, snap.activePlannedDays + 1)
                        )
                      }
                      disabled={snap.activePlannedDays >= snap.calendarDaysRemainingAfterToday}
                      className="stepper-btn"
                      aria-label="Increase planned future days"
                    >
                      <Plus size={14} />
                    </button>
                  </div>
                </div>
              </div>

              <div className="today-shift-row">
                <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                  Today ({snap.todayHoursWorkedLabel} talk):
                  {hasUnassignedTodayHoursHint && (
                    <button type="button" onClick={() => openSyncPanel('card2')} className="sync-hint-link" style={{ marginLeft: '0.45rem' }}>
                      Set hours →
                    </button>
                  )}
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                  <div className="segmented">
                    <button
                      type="button"
                      onClick={() => onToggleIncludeRestOfToday?.(true)}
                      className={`segmented-btn ${includeRestOfToday ? 'active' : ''}`}
                    >
                      Include today
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleIncludeRestOfToday?.(false)}
                      className={`segmented-btn ${!includeRestOfToday ? 'active' : ''}`}
                    >
                      Done today
                    </button>
                  </div>
                  {hasCustomProjection && onResetProjection && (
                    <button
                      type="button"
                      onClick={onResetProjection}
                      className="ghost-action"
                      style={{ fontSize: '0.72rem', padding: '0.28rem 0.55rem' }}
                    >
                      <RotateCcw size={12} /> Reset
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </section>

        {/* RIGHT: Personal Goals Side-by-Side */}
        <GoalList
          goalMilestones={snap.goalMilestones}
          paycheckGoal={mainGoal}
          totalAllocatedGoals={snap.totalAllocatedGoals}
          activeGoalId={activeGoal?.id || null}
          isCallActive={isCallActive}
          onAddGoal={onAddGoal}
          onEditGoal={onEditGoal}
          onReorderGoal={onReorderGoal}
          onDeleteGoal={onDeleteGoal}
          onSyncMainGoal={onSetCycleGoal}
        />
      </div>

      {/* =====================================================================
          ROW 3: TABBED CALL LOG & 30-DAY PEAK HOURS HEATMAP
         ===================================================================== */}
      <section className="card" style={{ marginTop: 0, padding: '1.05rem 1.35rem' }}>
        <div className="flex-between" style={{ gap: '0.6rem', flexWrap: 'wrap', marginBottom: '0.85rem' }}>
          <div className="bottom-card-tabs">
            <button
              type="button"
              onClick={() => setBottomTab('calls')}
              className={`window-tab ${bottomTab === 'calls' ? 'active' : ''}`}
              style={{ padding: '0.38rem 0.78rem', fontSize: '0.77rem' }}
            >
              <PhoneCall size={13} />
              {activeLogDateISO === todayISO
                ? `${t.todaysCalls} (${displayedCalls.length})`
                : `${formatDate(parseLocalISO(activeLogDateISO) || new Date())} (${displayedCalls.length})`}
              {displayedCalls.length > 0 && (
                <span style={{ opacity: 0.72, fontWeight: 500 }}>
                  · {formatDurationCompact(displayedCallsSeconds)}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setBottomTab('peaks')}
              className={`window-tab ${bottomTab === 'peaks' ? 'active' : ''}`}
              style={{ padding: '0.38rem 0.78rem', fontSize: '0.77rem' }}
            >
              <BarChart3 size={13} />
              {t.peakHoursTitle}
            </button>
          </div>

          {bottomTab === 'calls' && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
              {onAddMissedCall && activeLogDateISO === todayISO && (
                <button
                  type="button"
                  onClick={() => setShowAddCallForm((v) => !v)}
                  className="ghost-action"
                  style={{
                    padding: '0.32rem 0.68rem',
                    fontSize: '0.75rem',
                    color: '#4ade80',
                    borderColor: 'rgba(74, 222, 128, 0.35)',
                  }}
                >
                  <Plus size={13} /> {showAddCallForm ? t.cancel : t.addMissedCall}
                </button>
              )}
              {displayedCalls.length > 0 && (
                <button
                  type="button"
                  onClick={exportCsv}
                  className="ghost-action"
                  style={{ padding: '0.32rem 0.68rem', fontSize: '0.75rem' }}
                >
                  <Download size={13} /> {t.exportCsv}
                </button>
              )}
            </div>
          )}
        </div>

        {/* TAB 1: CALL LOG */}
        {bottomTab === 'calls' && (
          <div>
            {showAddCallForm && onAddMissedCall && activeLogDateISO === todayISO && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const mins = parseInt(missedMinsDraft, 10);
                  if (!mins || mins < 1) return;
                  onAddMissedCall({
                    minutes: mins,
                    type: missedTypeDraft,
                    surge: missedSurgeDraft,
                    surgeRate: missedSurgeDraft ? parseDecimalInput(missedSurgeRateDraft) : null,
                    startTimeHHMM: missedTimeDraft,
                  });
                  setMissedMinsDraft('');
                  setMissedTimeDraft('');
                  setMissedSurgeDraft(false);
                  setShowAddCallForm(false);
                }}
                style={{
                  padding: '0.75rem 0.85rem',
                  borderRadius: '10px',
                  background: 'var(--bg-well)',
                  border: '1px solid rgba(74, 222, 128, 0.28)',
                  marginBottom: '0.8rem',
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  gap: '0.55rem',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                  <label style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>Min:</label>
                  <input
                    type="number"
                    min="1"
                    max="600"
                    required
                    placeholder="15"
                    value={missedMinsDraft}
                    onChange={(e) => setMissedMinsDraft(e.target.value)}
                    className="input font-mono"
                    style={{ width: '68px', padding: '0.32rem 0.45rem', fontSize: '0.8rem' }}
                    autoFocus
                  />
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                  <label style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>Start (opt):</label>
                  <input
                    type="time"
                    value={missedTimeDraft}
                    onChange={(e) => setMissedTimeDraft(e.target.value)}
                    className="input font-mono"
                    style={{ width: '115px', padding: '0.3rem 0.4rem', fontSize: '0.78rem' }}
                  />
                </div>

                <div style={{ display: 'flex', gap: '0.25rem' }}>
                  {['OPI', 'VRI'].map((callTypeOpt) => (
                    <button
                      key={callTypeOpt}
                      type="button"
                      onClick={() => setMissedTypeDraft(callTypeOpt)}
                      className={`preset-chip ${missedTypeDraft === callTypeOpt ? 'active' : ''}`}
                      style={{ padding: '0.28rem 0.55rem', fontSize: '0.73rem' }}
                    >
                      {callTypeOpt}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      const next = !missedSurgeDraft;
                      setMissedSurgeDraft(next);
                      if (next && !parseDecimalInput(missedSurgeRateDraft)) {
                        setMissedSurgeRateDraft(String(settings.surgeRate || 0.14));
                      }
                    }}
                    className={`preset-chip ${missedSurgeDraft ? 'active' : ''}`}
                    style={{
                      padding: '0.28rem 0.55rem',
                      fontSize: '0.73rem',
                      color: missedSurgeDraft ? '#fbbf24' : undefined,
                      borderColor: missedSurgeDraft ? 'rgba(251, 191, 36, 0.5)' : undefined,
                    }}
                  >
                    ⚡ Surge
                  </button>
                  {missedSurgeDraft && (
                    <input
                      type="text"
                      inputMode="decimal"
                      value={missedSurgeRateDraft}
                      onChange={(e) => setMissedSurgeRateDraft(e.target.value)}
                      placeholder="0.13"
                      className="input font-mono"
                      style={{
                        width: '68px',
                        padding: '0.26rem 0.42rem',
                        fontSize: '0.76rem',
                        borderColor: 'rgba(251, 191, 36, 0.45)',
                      }}
                      aria-label="Surge rate per minute"
                    />
                  )}
                </div>

                <button
                  type="submit"
                  className="btn btn-primary"
                  style={{ padding: '0.36rem 0.8rem', fontSize: '0.76rem', marginLeft: 'auto' }}
                >
                  Save Call
                </button>
              </form>
            )}

            {archivedDates.length > 0 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap', marginBottom: '0.75rem' }}>
                <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Day:</span>
                <button
                  type="button"
                  onClick={() => setSelectedLogDateISO(todayISO)}
                  className={`preset-chip ${activeLogDateISO === todayISO ? 'active' : ''}`}
                >
                  Today ({callsToday.length})
                </button>
                {archivedDates.slice(0, 10).map((iso) => {
                  const dt = parseLocalISO(iso);
                  const label = dt ? formatDate(dt) : iso;
                  const count = callHistoryByDate[iso]?.length || 0;
                  return (
                    <button
                      key={iso}
                      type="button"
                      onClick={() => setSelectedLogDateISO(iso)}
                      className={`preset-chip ${activeLogDateISO === iso ? 'active' : ''}`}
                    >
                      {label} ({count})
                    </button>
                  );
                })}
              </div>
            )}

            {displayedCalls.length === 0 ? (
              <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', padding: '0.35rem 0' }}>
                No completed calls logged yet for this day.
              </div>
            ) : (
              (() => {
                const chron = [...displayedCalls].sort((a, b) => (a.startTimeMs || 0) - (b.startTimeMs || 0));
                const waitGapById = {};
                let totalBilledSec = 0;
                let totalActualSec = 0;
                let totalBaseDollars = 0;
                let totalSurgeDollars = 0;
                let totalRowDollars = 0;

                chron.forEach((c, idx) => {
                  const billedSec = Number(c.durationSec || 0);
                  const actualSec = Number(c.rawDurationSec || billedSec);
                  const baseR = c.type === 'VRI' ? settings.vriRate : settings.opiRate;
                  const surgeDiff = c.surge ? Math.max(0, Number(c.rate || baseR) - baseR) : 0;
                  const surgeAmt = (billedSec / 60) * surgeDiff;
                  totalBilledSec += billedSec;
                  totalActualSec += actualSec;
                  totalSurgeDollars += surgeAmt;
                  totalBaseDollars += Math.max(0, Number(c.earnings || 0) - surgeAmt);
                  totalRowDollars += Number(c.earnings || 0);
                  if (idx > 0) {
                    const prev = chron[idx - 1];
                    const prevEnd = Number(prev.endTimeMs || (prev.startTimeMs || 0) + (prev.durationSec || 0) * 1000);
                    const gapSec = Math.round(((c.startTimeMs || 0) - prevEnd) / 1000);
                    if (gapSec >= 60 && gapSec <= 4 * 3600) {
                      waitGapById[c.id] = gapSec;
                    }
                  }
                });

                const openEditRow = (c) => {
                  const dObj = new Date(c.startTimeMs);
                  const hhmm = `${String(dObj.getHours()).padStart(2, '0')}:${String(dObj.getMinutes()).padStart(2, '0')}`;
                  setEditingCallId(c.id);
                  setEditCallMins(String(Math.max(1, Math.round((c.durationSec || 60) / 60))));
                  setEditCallType(c.type || 'OPI');
                  setEditCallSurge(Boolean(c.surge));
                  const defaultSurgeR =
                    c.surge && Number(c.rate) > 0
                      ? Number(c.rate)
                      : Number(primaryLiveWindow?.rate || settings.surgeRate || 0.14);
                  setEditCallSurgeRate(String(defaultSurgeR));
                  setEditCallTime(hhmm);
                };

                return (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                    {[...chron].reverse().map((c) => {
                      const endMs = Number(c.endTimeMs || (c.startTimeMs || 0) + (c.durationSec || 0) * 1000);
                      const startStr = new Date(c.startTimeMs).toLocaleTimeString(t.locale, {
                        hour: '2-digit',
                        minute: '2-digit',
                      });
                      const endStr = new Date(endMs).toLocaleTimeString(t.locale, {
                        hour: '2-digit',
                        minute: '2-digit',
                      });
                      const waitSec = waitGapById[c.id] || 0;
                      const isEditingRow = editingCallId === c.id;

                      if (isEditingRow) {
                        return (
                          <form
                            key={c.id}
                            onSubmit={(e) => {
                              e.preventDefault();
                              onEditLoggedCall?.(c.id, {
                                minutes: parseInt(editCallMins, 10) || 1,
                                type: editCallType,
                                surge: editCallSurge,
                                surgeRate: editCallSurge ? parseDecimalInput(editCallSurgeRate) : null,
                                startTimeHHMM: editCallTime,
                                dateISO: activeLogDateISO,
                              });
                              setEditingCallId(null);
                            }}
                            style={{
                              padding: '0.55rem 0.65rem',
                              borderRadius: '8px',
                              background: 'var(--bg-well)',
                              border: '1px solid rgba(56, 189, 248, 0.35)',
                              display: 'flex',
                              flexWrap: 'wrap',
                              alignItems: 'center',
                              gap: '0.45rem',
                              margin: '3px 0',
                            }}
                          >
                            <input
                              type="number"
                              min="1"
                              max="600"
                              value={editCallMins}
                              onChange={(e) => setEditCallMins(e.target.value)}
                              className="input font-mono"
                              style={{ width: '62px', padding: '0.25rem 0.4rem', fontSize: '0.78rem' }}
                              aria-label="Edit call minutes"
                            />
                            <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>min</span>
                            <input
                              type="time"
                              value={editCallTime}
                              onChange={(e) => setEditCallTime(e.target.value)}
                              className="input font-mono"
                              style={{ width: '108px', padding: '0.24rem 0.38rem', fontSize: '0.76rem' }}
                              aria-label="Edit call start time"
                            />
                            {['OPI', 'VRI'].map((callTypeOpt) => (
                              <button
                                key={callTypeOpt}
                                type="button"
                                onClick={() => setEditCallType(callTypeOpt)}
                                className={`preset-chip ${editCallType === callTypeOpt ? 'active' : ''}`}
                                style={{ padding: '0.22rem 0.48rem', fontSize: '0.7rem' }}
                              >
                                {callTypeOpt}
                              </button>
                            ))}
                            <button
                              type="button"
                              onClick={() => setEditCallSurge((s) => !s)}
                              className={`preset-chip ${editCallSurge ? 'active' : ''}`}
                              style={{
                                padding: '0.22rem 0.48rem',
                                fontSize: '0.7rem',
                                color: editCallSurge ? '#fbbf24' : undefined,
                                borderColor: editCallSurge ? 'rgba(251, 191, 36, 0.5)' : undefined,
                              }}
                            >
                              ⚡ Surge
                            </button>
                            {editCallSurge && (
                              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.22rem' }}>
                                <span style={{ fontSize: '0.7rem', color: '#fbbf24' }}>$</span>
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  value={editCallSurgeRate}
                                  onChange={(e) => setEditCallSurgeRate(e.target.value)}
                                  placeholder="0.13"
                                  className="input font-mono"
                                  style={{
                                    width: '62px',
                                    padding: '0.22rem 0.36rem',
                                    fontSize: '0.75rem',
                                    borderColor: 'rgba(251, 191, 36, 0.45)',
                                  }}
                                  aria-label="Edit call surge rate"
                                />
                                <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>/m</span>
                              </div>
                            )}
                            <div style={{ display: 'inline-flex', gap: '0.3rem', marginLeft: 'auto' }}>
                              <button
                                type="submit"
                                className="btn btn-primary"
                                style={{ padding: '0.26rem 0.6rem', fontSize: '0.72rem' }}
                              >
                                <Check size={12} /> {t.save}
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingCallId(null)}
                                className="ghost-action"
                                style={{ padding: '0.24rem 0.5rem', fontSize: '0.72rem' }}
                              >
                                <X size={12} />
                              </button>
                            </div>
                          </form>
                        );
                      }

                      return (
                        <div
                          key={c.id}
                          className="flex-between font-mono"
                          style={{
                            padding: '0.5rem 0.25rem',
                            borderBottom: '1px solid rgba(148, 163, 184, 0.08)',
                            fontSize: '0.79rem',
                            gap: '0.5rem',
                            flexWrap: 'wrap',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
                            <span style={{ color: 'var(--text-muted)', fontSize: '0.74rem' }}>
                              {startStr}–{endStr}
                            </span>
                            <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
                              {formatDurationCompact(c.durationSec)}
                            </span>
                            {c.roundedUp && c.rawDurationSec > 0 && c.rawDurationSec < c.durationSec && (
                              <span style={{ fontSize: '0.67rem', color: 'var(--text-muted)' }}>
                                ({formatDurationCompact(c.rawDurationSec)})
                              </span>
                            )}
                            <span
                              style={{
                                fontSize: '0.7rem',
                                color: c.surge ? '#fbbf24' : c.type === 'VRI' ? '#a78bfa' : 'var(--text-muted)',
                              }}
                            >
                              {c.type}
                              {c.surge ? ` ⚡ $${Number(c.rate || settings.surgeRate).toFixed(2)}/m` : ''}
                            </span>
                            {waitSec > 0 && (
                              <span
                                style={{
                                  fontSize: '0.66rem',
                                  color: 'var(--text-muted)',
                                  background: 'rgba(148, 163, 184, 0.1)',
                                  padding: '0.08rem 0.36rem',
                                  borderRadius: '999px',
                                }}
                                title="Wait time before this call"
                              >
                                {t.waitGap} {formatDurationCompact(waitSec)}
                              </span>
                            )}
                          </div>

                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
                            <span style={{ color: '#4ade80', fontWeight: 600 }}>
                              +${c.earnings.toFixed(2)}
                            </span>
                            {onEditLoggedCall && (
                              <button
                                type="button"
                                onClick={() => openEditRow(c)}
                                className="goal-delete-btn"
                                style={{ opacity: 0.55 }}
                                aria-label="Edit call"
                                title="Edit call duration, time, type, or surge rate"
                              >
                                <Pencil size={12} />
                              </button>
                            )}
                            {onDeleteLoggedCall && (
                              <button
                                type="button"
                                onClick={() => onDeleteLoggedCall(c.id, activeLogDateISO)}
                                className="goal-delete-btn"
                                style={{ opacity: 0.55 }}
                                aria-label="Delete call"
                                title="Delete call"
                              >
                                <Trash2 size={13} />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}

                    {/* Totals Summary Footer Row */}
                    <div
                      className="flex-between font-mono"
                      style={{
                        marginTop: '0.55rem',
                        padding: '0.58rem 0.72rem',
                        borderRadius: '8px',
                        background: 'var(--bg-well)',
                        border: '1px solid var(--border-subtle)',
                        fontSize: '0.74rem',
                        color: 'var(--text-secondary)',
                        gap: '0.5rem',
                        flexWrap: 'wrap',
                      }}
                    >
                      <span>
                        <strong style={{ color: 'var(--text-primary)' }}>{t.totalRow}:</strong>{' '}
                        {chron.length} · {Math.round(totalBilledSec / 60)}m {t.billedMin}
                        {Math.abs(totalBilledSec - totalActualSec) >= 30
                          ? ` (${Math.round(totalActualSec / 60)}m ${t.actualMin})`
                          : ''}
                      </span>
                      <span>
                        {t.basePay} ${totalBaseDollars.toFixed(2)}
                        {totalSurgeDollars >= 0.01 ? (
                          <span style={{ color: '#fbbf24' }}> · ⚡ +${totalSurgeDollars.toFixed(2)}</span>
                        ) : null}{' '}
                        · <strong style={{ color: '#4ade80' }}>${totalRowDollars.toFixed(2)}</strong>
                      </span>
                    </div>
                  </div>
                );
              })()
            )}
          </div>
        )}

        {/* TAB 2: 30-DAY PEAK HOURS HEATMAP */}
        {bottomTab === 'peaks' && (
          <div>
            <div className="flex-between" style={{ marginBottom: '0.65rem', gap: '0.5rem', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                Hover any hour to see total earnings &amp; call volume across your saved shifts.
              </span>
              {peakHoursData.topHour && (
                <span
                  className="font-mono"
                  style={{
                    fontSize: '0.73rem',
                    fontWeight: 700,
                    color: '#4ade80',
                    background: 'rgba(34, 197, 94, 0.12)',
                    border: '1px solid rgba(74, 222, 128, 0.3)',
                    padding: '0.18rem 0.55rem',
                    borderRadius: '999px',
                  }}
                >
                  Peak Hour: {peakHoursData.topHour.hour % 12 || 12}
                  {peakHoursData.topHour.hour >= 12 ? ' PM' : ' AM'} (${peakHoursData.topHour.earnings.toFixed(2)})
                </span>
              )}
            </div>

            {peakHoursData.totalSamples === 0 ? (
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', padding: '0.4rem 0' }}>
                {t.peakHoursEmpty}
              </div>
            ) : (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: `repeat(${peakHoursData.visibleHours.length}, minmax(0, 1fr))`,
                  gap: '5px',
                  padding: '0.75rem',
                  borderRadius: '10px',
                  background: 'var(--bg-well)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                {peakHoursData.visibleHours.map((b) => {
                  const intensity =
                    peakHoursData.maxEarnings > 0 ? b.earnings / peakHoursData.maxEarnings : 0;
                  const label = `${b.hour % 12 || 12}${b.hour >= 12 ? 'p' : 'a'}`;
                  return (
                    <div
                      key={b.hour}
                      title={`${label}: $${b.earnings.toFixed(2)} · ${formatDurationCompact(b.seconds)} · ${b.calls} calls`}
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: '4px',
                      }}
                    >
                      <div
                        style={{
                          width: '100%',
                          height: '38px',
                          borderRadius: '6px',
                          background:
                            intensity > 0.75
                              ? 'rgba(34, 197, 94, 0.88)'
                              : intensity > 0.4
                                ? 'rgba(34, 197, 94, 0.5)'
                                : intensity > 0.05
                                  ? 'rgba(56, 189, 248, 0.3)'
                                  : 'rgba(148, 163, 184, 0.09)',
                          border:
                            intensity > 0.75
                              ? '1px solid rgba(74, 222, 128, 0.85)'
                              : '1px solid transparent',
                        }}
                      />
                      <span className="font-mono" style={{ fontSize: '0.62rem', color: 'var(--text-muted)' }}>
                        {label}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
