import React, { useState } from 'react';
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
} from 'lucide-react';
import { GoalList } from './GoalList';
import { computePayPeriodSnapshot, formatHoursClean } from '../utils/payPeriodEngine';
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

function convertZoneHHMMToLocal(hhmm, dateISO, sourceZone) {
  if (!hhmm || !hhmm.includes(':') || sourceZone === 'local') return hhmm;
  const iana =
    sourceZone === 'CST'
      ? 'America/Chicago'
      : sourceZone === 'EST'
        ? 'America/New_York'
        : null;
  if (!iana) return hhmm;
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

function getDefaultWindowTimes() {
  const now = new Date();
  const start = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const endObj = new Date(now.getTime() + 60 * 60 * 1000);
  const end = `${String(endObj.getHours()).padStart(2, '0')}:${String(endObj.getMinutes()).padStart(2, '0')}`;
  return { start, end };
}

function FintechMoney({ amount, size = '3rem', color = '#f8fafc' }) {
  const formatted = Math.max(0, Number(amount || 0)).toFixed(2);
  const [dollars, cents] = formatted.split('.');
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
    </span>
  );
}

export function PaycheckCommandView({
  todayISO,
  totalEarnedToday,
  totalSecondsToday,
  localDailyHistory,
  payPeriodSnap,
  callsToday,
  callHistoryByDate = {},
  isCallActive,
  activeCallType,
  isActiveCallBoosted = false,
  rateWindow,
  rateWindowStatus = 'none', // 'none' | 'scheduled' | 'active' | 'expired'
  onSetRateWindow,
  onExtendRateWindow,
  onClearRateWindow,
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
  const [syncPanelLocation, setSyncPanelLocation] = useState(null); // null | 'card1' | 'card2'
  const [syncCycleDraft, setSyncCycleDraft] = useState('');
  const [syncHoursDraft, setSyncHoursDraft] = useState('0');
  const [syncMinsDraft, setSyncMinsDraft] = useState('0');

  const [showRateWindowForm, setShowRateWindowForm] = useState(false);
  const [winStartDraft, setWinStartDraft] = useState('09:30');
  const [winEndDraft, setWinEndDraft] = useState('10:30');
  const [winRateDraft, setWinRateDraft] = useState(String(settings.surgeRate || 0.14));
  const [winZoneDraft, setWinZoneDraft] = useState('local'); // 'local' | 'CST' | 'EST'
  const [winRuleDraft, setWinRuleDraft] = useState('start'); // 'start' | 'split'
  const [winError, setWinError] = useState('');

  const [editingMainGoal, setEditingMainGoal] = useState(false);
  const [mainGoalDraft, setMainGoalDraft] = useState('');

  const [showCallsDrawer, setShowCallsDrawer] = useState(false);
  const [selectedLogDateISO, setSelectedLogDateISO] = useState(todayISO);
  const [showAddCallForm, setShowAddCallForm] = useState(false);
  const [missedMinsDraft, setMissedMinsDraft] = useState('');
  const [missedTypeDraft, setMissedTypeDraft] = useState('OPI');
  const [missedSurgeDraft, setMissedSurgeDraft] = useState(false);
  const [missedTimeDraft, setMissedTimeDraft] = useState('');
  const [showScheduleEditor, setShowScheduleEditor] = useState(false);
  const [showPacePlanner, setShowPacePlanner] = useState(false);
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
  const isRateWindowLive = rateWindowStatus === 'active';
  const activeRate = isRateWindowLive
    ? Number(rateWindow?.rate || settings.opiRate)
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

  const todayDateLabel = new Date(`${todayISO}T12:00:00`).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });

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
          <ChevronDown size={13} /> Already worked today? <span style={{ color: 'var(--text-muted)', fontWeight: 500 }}>(Optional · currently {formatHoursClean(previewTodaySec / 3600)})</span>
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

  const openRateWindowEditor = () => {
    setSyncPanelLocation(null);
    setShowScheduleEditor(false);
    setWinError('');
    setWinZoneDraft('local');
    if (rateWindow && (rateWindowStatus === 'active' || rateWindowStatus === 'scheduled')) {
      setWinStartDraft(rateWindow.startTime);
      setWinEndDraft(rateWindow.endTime);
      setWinRateDraft(String(rateWindow.rate));
      setWinRuleDraft(rateWindow.rule === 'split' ? 'split' : 'start');
    } else {
      const def = getDefaultWindowTimes();
      setWinStartDraft(def.start);
      setWinEndDraft(def.end);
      setWinRateDraft(String(settings.surgeRate || Number((settings.opiRate * 1.25).toFixed(3))));
      setWinRuleDraft('start');
    }
    setShowRateWindowForm((v) => !v);
  };

  const resolvedWinStart = convertZoneHHMMToLocal(winStartDraft, todayISO, winZoneDraft);
  const resolvedWinEnd = convertZoneHHMMToLocal(winEndDraft, todayISO, winZoneDraft);

  const saveRateWindow = (e) => {
    e.preventDefault();
    const parsedRate = parseFloat(winRateDraft);
    if (!resolvedWinStart || !resolvedWinEnd || isNaN(parsedRate) || parsedRate <= 0) return;
    if (resolvedWinEnd <= resolvedWinStart) {
      setWinError('End time must be after start time (check AM / PM).');
      return;
    }
    setWinError('');
    onSetRateWindow?.({
      startTime: resolvedWinStart,
      endTime: resolvedWinEnd,
      rate: parsedRate,
      rule: winRuleDraft,
    });
    setShowRateWindowForm(false);
  };

  const openScheduleEditor = () => {
    setSyncPanelLocation(null);
    setShowRateWindowForm(false);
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
    activeRate > 0 ? Math.ceil(mainGoalRemainingDollars / activeRate) : 0;

  const showSetupGuide =
    !setupDismissed && (snap.periodEarnedSoFar < 0.01 || !bridgeConnected || goals.length === 0);

  return (
    <div className="focus-stack">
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
            <button
              type="button"
              onClick={onOpenSettings}
              className="setup-step-chip"
            >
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

      {/* =========================================================
          ZONE 01: LIVE SHIFT (TODAY)
         ========================================================= */}
      <div className="zone-block">
        <div className="zone-header">
          <span className="zone-step">01</span>
          <div className="zone-title-wrap">
            <h2 className="zone-title">Live Shift</h2>
          </div>
        </div>

        <section
          className="card"
          style={{
            borderColor: isCallActive
              ? isActiveCallBoosted
                ? 'rgba(245, 158, 11, 0.55)'
                : activeCallType === 'VRI'
                  ? 'rgba(167, 139, 250, 0.5)'
                  : 'rgba(34, 197, 94, 0.5)'
              : verifyingCall
                ? 'rgba(245, 158, 11, 0.45)'
                : 'var(--border-subtle)',
          }}
        >
          <div className="hero-split">
            {/* Left: What you've earned today + Call controls */}
            <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '1.05rem' }}>
              <div>
                <div className="flex-between" style={{ marginBottom: '0.8rem', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <span className="section-label">Today · {todayDateLabel}</span>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                    {isRateWindowLive && rateWindow ? (
                      <div className="rate-window-live-pill font-mono">
                        <Zap size={11} />
                        <button
                          type="button"
                          onClick={openRateWindowEditor}
                          title="Click to edit start/end time or surge rule"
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
                          ${Number(rateWindow.rate).toFixed(2)}/m ({rateWindow.startTime}–{rateWindow.endTime})
                          <Pencil size={10} style={{ opacity: 0.78 }} />
                        </button>
                        <button
                          type="button"
                          onClick={() => onExtendRateWindow?.(15)}
                          className="rate-extend-btn"
                          title="Extend boosted rate by 15 minutes"
                        >
                          +15m
                        </button>
                        <button
                          type="button"
                          onClick={() => onExtendRateWindow?.(30)}
                          className="rate-extend-btn"
                          title="Extend boosted rate by 30 minutes"
                        >
                          +30m
                        </button>
                        <button
                          type="button"
                          onClick={onClearRateWindow}
                          className="rate-extend-btn"
                          title="End boosted rate window"
                        >
                          ×
                        </button>
                      </div>
                    ) : rateWindowStatus === 'scheduled' && rateWindow ? (
                      <div className="rate-window-sched-pill font-mono">
                        <Timer size={11} />
                        <button
                          type="button"
                          onClick={openRateWindowEditor}
                          title="Click to edit scheduled surge hours"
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
                          ${Number(rateWindow.rate).toFixed(2)}/m ({rateWindow.startTime}–{rateWindow.endTime})
                          <Pencil size={10} style={{ opacity: 0.78 }} />
                        </button>
                        <button
                          type="button"
                          onClick={onClearRateWindow}
                          className="rate-extend-btn"
                          title="Remove scheduled rate window"
                        >
                          ×
                        </button>
                      </div>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={onOpenSettings}
                          className="ghost-action font-mono"
                          style={{ fontSize: '0.75rem', padding: '0.26rem 0.55rem' }}
                          title="Change your base OPI / VRI pay rate"
                        >
                          Edit Rate (${settings.opiRate}/m)
                        </button>
                        <button
                          type="button"
                          onClick={openRateWindowEditor}
                          className={`ghost-action ${showRateWindowForm ? 'active' : ''}`}
                          style={{ fontSize: '0.75rem', padding: '0.26rem 0.55rem' }}
                          title="Schedule temporary surge / boosted rate hours"
                        >
                          <Timer size={12} /> Surge Window
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.85rem', flexWrap: 'wrap' }}>
                  <FintechMoney amount={totalEarnedToday} size="3.15rem" />
                  <span style={{ fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
                    <strong style={{ color: 'var(--text-primary)' }}>{formatDurationCompact(totalSecondsToday)}</strong> of{' '}
                    {snap.activeSimHoursLabel} worked
                  </span>
                </div>

                <div
                  style={{
                    height: '7px',
                    background: '#1e2736',
                    borderRadius: '999px',
                    overflow: 'hidden',
                    marginTop: '0.9rem',
                  }}
                >
                  <div
                    className={isCallActive ? 'progress-bar-active' : ''}
                    style={{
                      height: '100%',
                      width: `${effectiveDailyPct}%`,
                      background: isActiveCallBoosted
                        ? 'linear-gradient(90deg, #f59e0b, #fbbf24)'
                        : 'linear-gradient(90deg, #16a34a, #4ade80)',
                      borderRadius: '999px',
                      transition: 'width 0.35s ease',
                    }}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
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
                        fontSize: '0.82rem',
                        padding: '0.46rem 0.8rem',
                      }}
                      title="Click to switch between OPI and VRI"
                    >
                      {activeCallType === 'VRI' ? <Video size={14} /> : <Mic size={14} />}
                      {formatDurationHMS(durationSeconds)} · +${currentSessionEarnings.toFixed(2)}
                      {isActiveCallBoosted ? ' ⚡' : ''}
                    </button>
                    <button
                      type="button"
                      onClick={onStopCall}
                      className="btn btn-danger"
                      style={{ padding: '0.48rem 0.95rem', fontSize: '0.82rem' }}
                    >
                      <PhoneOff size={14} /> End Call
                    </button>
                    <button
                      type="button"
                      onClick={onDiscardActiveCall}
                      className="ghost-action"
                      style={{ padding: '0.42rem', color: '#f87171' }}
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
                    style={{ padding: '0.55rem 1.15rem', fontSize: '0.85rem' }}
                  >
                    <Phone size={14} /> Start Manual Call
                  </button>
                )}
              </div>
            </div>

            {/* Right: Dedicated Today Countdown + Active Goal Snapshot */}
            <div className="hero-goal-box">
              <div>
                <span className="section-label" style={{ color: '#2dd4bf' }}>
                  Left For Today&apos;s Shift
                </span>
                {remainingDollarsToday <= 0.005 && (snap.rawRemainingTodaySeconds || 0) <= 0 ? (
                  <div
                    className="font-mono"
                    style={{ fontSize: '1.35rem', fontWeight: 800, color: 'var(--color-primary-bright)', marginTop: '0.3rem' }}
                  >
                    ✓ Shift complete
                  </div>
                ) : (
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.6rem', flexWrap: 'wrap', marginTop: '0.28rem' }}>
                    <span
                      className="font-mono"
                      style={{
                        fontSize: '1.45rem',
                        fontWeight: 800,
                        color: isCallActive ? '#2dd4bf' : '#f8fafc',
                        fontVariantNumeric: 'tabular-nums',
                        lineHeight: 1.1,
                      }}
                    >
                      {isCallActive
                        ? formatDurationHMS(snap.rawRemainingTodaySeconds || 0)
                        : snap.rawRemainingTodayHoursLabel || formatDurationCompact(snap.rawRemainingTodaySeconds || 0)}
                    </span>
                    <span className="font-mono" style={{ fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
                      (${remainingDollarsToday.toFixed(2)} left)
                    </span>
                  </div>
                )}
              </div>

              <div style={{ marginTop: '0.85rem', paddingTop: '0.8rem', borderTop: '1px solid var(--border-subtle)' }}>
                {activeGoal ? (
                  <>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                      <span className="section-label" style={{ color: 'var(--color-primary-bright)' }}>
                        Currently Funding
                      </span>
                      <span style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                        {activeGoal.name}
                      </span>
                    </div>
                    <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: '0.3rem', lineHeight: 1.45 }}>
                      <strong className="font-mono" style={{ color: 'var(--text-primary)' }}>
                        ${activeGoal.remainingDollars.toFixed(2)}
                      </strong>{' '}
                      left · ~<strong style={{ color: 'var(--text-primary)' }}>{formatHoursMinutes(activeGoal.remainingTalkMins)}</strong> talk time
                    </div>
                    <div style={{ marginTop: '0.35rem', fontSize: '0.76rem' }}>
                      {isCallActive ? (
                        <span style={{ color: 'var(--color-primary-bright)', fontWeight: 600 }}>
                          ● Live call adding <span className="font-mono">+${currentSessionEarnings.toFixed(2)}</span>
                        </span>
                      ) : activeGoal.finishesToday ? (
                        <span style={{ color: '#2dd4bf', fontWeight: 600 }}>
                          Finishes today when you complete your shift
                        </span>
                      ) : activeGoal.willUnlock && activeGoal.unlockLabel ? (
                        <span style={{ color: '#38bdf8', fontWeight: 600 }}>
                          Covered by {activeGoal.unlockLabel} at {snap.activeSimHoursLabel}/day
                        </span>
                      ) : (
                        <span style={{ color: 'var(--text-muted)' }}>
                          Needs <strong style={{ color: 'var(--text-primary)' }}>${activeGoal.shortfallFromPlan.toFixed(0)} more</strong> under current plan
                        </span>
                      )}
                    </div>
                  </>
                ) : (
                  <>
                    <span className="section-label" style={{ color: 'var(--color-primary-bright)' }}>
                      Cycle Goal Progress
                    </span>
                    <div style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text-primary)', marginTop: '0.28rem' }}>
                      {mainGoalRemainingDollars <= 0
                        ? `$${Math.round(mainGoal)} goal reached!`
                        : `$${mainGoalRemainingDollars.toFixed(2)} to hit $${Math.round(mainGoal)}`}
                    </div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
                      {mainGoalRemainingDollars <= 0
                        ? 'Every minute now adds surplus.'
                        : `~${formatHoursMinutes(mainGoalRemainingMins)} of talk time left this cycle.`}
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Dedicated Interpreter Tools Dock: Floating Timer + Hands-Free Auto-Sensor */}
          <div className="tools-dock">
            <div className={`tool-tile ${isBuddyOpen ? 'active' : ''}`}>
              <div className="tool-tile-left">
                <div className="tool-tile-icon">
                  <PictureInPicture2 size={16} />
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                    Floating Mini-Timer
                  </div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', lineHeight: 1.35 }}>
                    Stays on top of your portal while you interpret
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={onOpenBuddy}
                className={isBuddyOpen ? 'btn btn-ghost' : 'btn btn-primary'}
                style={{ padding: '0.36rem 0.72rem', fontSize: '0.75rem', flexShrink: 0 }}
              >
                {isBuddyOpen ? 'Close Pop-out' : 'Pop Out'}
              </button>
            </div>

            <div className={`tool-tile ${bridgeConnected && isAutoArmed ? 'active' : ''}`}>
              <div className="tool-tile-left">
                <div className="tool-tile-icon">
                  <Cpu size={16} />
                </div>
                <div style={{ minWidth: 0 }}>
                  <div
                    style={{
                      fontSize: '0.82rem',
                      fontWeight: 700,
                      color: 'var(--text-primary)',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.4rem',
                    }}
                  >
                    {bridgeConnected && (
                      <span className={`status-dot ${isAutoArmed ? 'green' : 'amber'}`} />
                    )}
                    {bridgeConnected
                      ? isAutoArmed
                        ? 'Auto-Sensor Active'
                        : 'Auto-Sensor Paused'
                      : 'Hands-Free Auto-Sensor'}
                  </div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', lineHeight: 1.35 }}>
                    {bridgeConnected
                      ? 'Starts & stops OPI/VRI calls automatically from your portal'
                      : 'Free Edge extension tracks OPI & VRI calls automatically'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={onOpenAutoModal}
                className={bridgeConnected ? 'btn btn-ghost' : 'btn btn-primary'}
                style={{ padding: '0.36rem 0.72rem', fontSize: '0.75rem', flexShrink: 0 }}
              >
                {bridgeConnected ? 'Manage' : 'Install Free'}
              </button>
            </div>
          </div>

          {/* Inline Scheduled Rate Window Popover */}
          {showRateWindowForm && (
            <form onSubmit={saveRateWindow} className="rate-window-form">
              <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                <strong style={{ color: '#fbbf24' }}>Temporary Rate Window</strong> — auto-resets to ${settings.opiRate}/m after it ends:
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
                <label htmlFor="rate-win-start" style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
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
                  }}
                  className="input font-mono"
                  style={{ width: '116px', padding: '0.32rem 0.5rem', fontSize: '0.82rem' }}
                  required
                />
                <label htmlFor="rate-win-end" style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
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
                  }}
                  className="input font-mono"
                  style={{ width: '116px', padding: '0.32rem 0.5rem', fontSize: '0.82rem' }}
                  required
                />
                <label htmlFor="rate-win-tz" style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                  TZ
                </label>
                <select
                  id="rate-win-tz"
                  value={winZoneDraft}
                  onChange={(e) => {
                    setWinZoneDraft(e.target.value);
                    setWinError('');
                  }}
                  className="input font-mono"
                  style={{ width: '88px', padding: '0.32rem 0.45rem', fontSize: '0.78rem' }}
                >
                  <option value="local">Local</option>
                  <option value="CST">CST</option>
                  <option value="EST">EST</option>
                </select>
                <label htmlFor="rate-win-val" style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                  $/min
                </label>
                <input
                  id="rate-win-val"
                  name="rateWindowRate"
                  type="number"
                  step="any"
                  min="0.01"
                  value={winRateDraft}
                  onChange={(e) => setWinRateDraft(e.target.value)}
                  className="input font-mono"
                  style={{ width: '84px', padding: '0.32rem 0.5rem', fontSize: '0.82rem' }}
                  required
                />
                <button type="submit" className="btn btn-primary" style={{ padding: '0.38rem 0.8rem', fontSize: '0.78rem' }}>
                  <Check size={13} /> Activate
                </button>
                <button
                  type="button"
                  onClick={() => setShowRateWindowForm(false)}
                  className="ghost-action"
                  style={{ padding: '0.32rem' }}
                >
                  <X size={14} />
                </button>
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.65rem',
                  flexWrap: 'wrap',
                  fontSize: '0.74rem',
                  color: 'var(--text-muted)',
                }}
              >
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                  <span>Billing rule:</span>
                  <button
                    type="button"
                    onClick={() => setWinRuleDraft('start')}
                    className={`preset-chip ${winRuleDraft === 'start' ? 'active' : ''}`}
                    title="Calls started inside the window earn surge for 100% of their duration"
                  >
                    Start-time (Full call)
                  </button>
                  <button
                    type="button"
                    onClick={() => setWinRuleDraft('split')}
                    className={`preset-chip ${winRuleDraft === 'split' ? 'active' : ''}`}
                    title="Only minutes overlapping the window earn surge"
                  >
                    Split overlap
                  </button>
                </div>

                {winZoneDraft !== 'local' && resolvedWinStart && resolvedWinEnd && (
                  <span className="font-mono" style={{ color: '#38bdf8' }}>
                    Local time: {resolvedWinStart}–{resolvedWinEnd}
                  </span>
                )}
              </div>

              {winError && (
                <div style={{ fontSize: '0.75rem', color: '#f87171', fontWeight: 600 }}>
                  {winError}
                </div>
              )}
            </form>
          )}

          {/* Inline Sync with Propio Portal Popover (Card 1) */}
          {syncPanelLocation === 'card1' && renderSyncPortalForm()}
        </section>
      </div>

      {/* =========================================================
          ZONE 02: PAYCHECK PACE PLANNER
         ========================================================= */}
      <div className="zone-block">
        <div className="zone-header">
          <span className="zone-step">02</span>
          <div className="zone-title-wrap">
            <h2 className="zone-title">Paycheck Pace Planner</h2>
          </div>
        </div>

        <section className="card">
          {/* Row 1: Cycle Period + 14-Day / Monthly Switch */}
          <div className="flex-between" style={{ marginBottom: '1.1rem', gap: '0.6rem', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={openScheduleEditor}
                className={`cycle-date-btn ${showScheduleEditor ? 'active' : ''}`}
                title="Click to adjust your 14-day pay cycle start date"
              >
                <Calendar size={12} />
                <span>{snap.periodLabel}</span>
                <span style={{ opacity: 0.72, fontSize: '0.72rem' }}>· Change</span>
              </button>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                ·{' '}
                {snap.calendarDaysRemainingAfterToday > 0
                  ? `${snap.calendarDaysRemainingAfterToday} days left`
                  : 'Final day'}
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
              <p style={{ margin: '0 0 0.75rem', fontSize: '0.77rem', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                Pick the start date of your current 14-day pay cycle. Both <strong>14-Day</strong> and <strong>2-Cycle Monthly</strong> views roll forward automatically from this date.
              </p>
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
                  <Check size={13} /> Save Schedule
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
                  Reset Default
                </button>
              </div>
              {previewScheduleObj && (
                <div className="font-mono" style={{ marginTop: '0.7rem', fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                  14-Day: <strong style={{ color: 'var(--text-primary)' }}>{formatDate(previewScheduleObj.bw.start)} – {formatDate(previewScheduleObj.bw.end)}</strong>
                  {' · '}
                  2-Cycle Month: <strong style={{ color: '#38bdf8' }}>{formatDate(previewScheduleObj.tc.start)} – {formatDate(previewScheduleObj.tc.end)}</strong>
                </div>
              )}
            </form>
          )}

          {/* Inline Sync with Propio Portal Popover (Card 2) */}
          {syncPanelLocation === 'card2' && (
            <div style={{ marginBottom: '1rem' }}>{renderSyncPortalForm()}</div>
          )}

          {/* Headline: Directly Syncable Cycle Total Earned + Directly Editable $Goal */}
          <div
            id="paycheck-goal-anchor"
            className="flex-between"
            style={{ alignItems: 'flex-end', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.1rem' }}
          >
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: '1.1rem', flexWrap: 'wrap' }}>
              <div className="editable-field-group">
                <span className="editable-field-hint">Earned this cycle</span>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
                  <FintechMoney amount={snap.periodEarnedSoFar} size="2.3rem" />
                  <button
                    type="button"
                    onClick={() => openSyncPanel('card2')}
                    className="inline-action-btn emerald"
                    title="Enter your current portal balance and today's hours"
                  >
                    <RefreshCw size={12} /> Update Balance
                  </button>
                </div>
              </div>

              <span style={{ fontSize: '0.9rem', color: 'var(--text-muted)', paddingBottom: '0.45rem' }}>
                of
              </span>

              <div className="editable-field-group">
                <span className="editable-field-hint">Paycheck goal</span>
                {editingMainGoal ? (
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                    <span className="font-mono" style={{ color: 'var(--text-muted)', fontSize: '1.05rem' }}>$</span>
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
                      style={{ width: '96px', padding: '0.26rem 0.5rem', fontSize: '1.05rem', fontWeight: 700 }}
                    />
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        commitMainGoal();
                      }}
                      className="btn btn-primary"
                      style={{ padding: '0.32rem 0.55rem' }}
                    >
                      <Check size={13} />
                    </button>
                  </div>
                ) : (
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <span
                      className="font-mono"
                      style={{ fontSize: '1.7rem', fontWeight: 700, color: 'var(--text-primary)', lineHeight: 1.1 }}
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
                      title="Change your paycheck goal amount"
                    >
                      <Pencil size={11} /> Edit Goal
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Single Unmistakable Outcome Pill */}
            <div>
              {snap.goalHit.alreadyHit ? (
                <span className="verdict-pill success">
                  <Check size={13} /> Goal reached (+${(snap.periodEarnedSoFar - mainGoal).toFixed(0)})
                </span>
              ) : !snap.canReachGoalCapacity ? (
                <span className="verdict-pill warn">
                  No workdays enabled
                </span>
              ) : snap.goalHit.reached ? (
                <span className="verdict-pill success">
                  <Check size={13} /> Hits ${Math.round(mainGoal)} on {snap.goalHit.label}
                  {snap.goalHit.buffer >= 5 ? ` (+$${snap.goalHit.buffer.toFixed(0)})` : ''}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={onEnableAutoFit}
                  className="verdict-pill warn"
                  title="Click to automatically calculate the exact daily hours needed to hit your goal"
                >
                  ${snap.goalHit.shortfall.toFixed(0)} short
                  {snap.exactHoursPerDayToHitGoal > 0
                    ? ` · Need ${snap.hoursPerDayLabel}/day`
                    : ''}
                </button>
              )}
            </div>
          </div>

          {/* 3-SEGMENT GOAL RUNWAY BAR (Distinct Emerald Earned | Sky Rest-of-Today | Striped Slate Future) */}
          <div style={{ marginBottom: '0.95rem' }}>
            <div
              className="flex-between font-mono"
              style={{ marginBottom: '0.45rem', fontSize: '0.78rem', gap: '0.5rem', flexWrap: 'wrap' }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                <strong style={{ color: 'var(--color-primary-bright)' }}>
                  {Math.round(snap.earnedGoalPct)}% earned
                </strong>
                {todayBarPct > 0.3 && (
                  <span style={{ color: '#38bdf8' }}>
                    → {Math.round(snap.withTodayGoalPct)}% after today
                  </span>
                )}
              </div>
              <span style={{ color: mainGoalRemainingDollars <= 0 ? '#4ade80' : 'var(--text-secondary)' }}>
                {mainGoalRemainingDollars <= 0
                  ? '100% · Goal hit ✓'
                  : `$${mainGoalRemainingDollars.toFixed(2)} left to goal`}
              </span>
            </div>

            <div className="goal-runway-track">
              {earnedBarPct > 0 && (
                <div
                  className="goal-runway-earned"
                  style={{
                    width: `${earnedBarPct}%`,
                    borderRadius: todayBarPct <= 0 && futureBarPct <= 0 ? '999px' : undefined,
                  }}
                  title={`Earned: $${snap.periodEarnedSoFar.toFixed(2)} (${Math.round(snap.earnedGoalPct)}%)`}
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
                  title={`Rest of today: +$${snap.restOfTodayDollars.toFixed(2)}`}
                />
              )}
              {futureBarPct > 0 && (
                <div
                  className="goal-runway-planned"
                  style={{
                    width: `${futureBarPct}%`,
                    borderRadius: earnedBarPct <= 0 && todayBarPct <= 0 ? '999px' : undefined,
                  }}
                  title={`Future planned days: +$${snap.futureDaysDollars.toFixed(2)}`}
                />
              )}
            </div>

            {/* Row 4: Single Unified Legend + Adjust Pace Trigger */}
            <div
              className="flex-between"
              style={{ marginTop: '0.8rem', gap: '0.65rem', flexWrap: 'wrap', alignItems: 'center' }}
            >
              <div className="equation-strip" style={{ marginTop: 0 }}>
                <span className="equation-item">
                  <span className="equation-dot" style={{ background: '#22c55e' }} />
                  <strong className="font-mono" style={{ color: 'var(--color-primary-bright)' }}>
                    ${snap.periodEarnedSoFar.toFixed(0)}
                  </strong>{' '}
                  earned
                </span>

                <span className="equation-op">·</span>

                <span className="equation-item" style={{ opacity: snap.includeRestOfToday ? 1 : 0.5 }}>
                  <span className="equation-dot" style={{ background: '#38bdf8' }} />
                  <strong className="font-mono" style={{ color: snap.includeRestOfToday ? '#38bdf8' : 'var(--text-muted)' }}>
                    +${snap.restOfTodayDollars.toFixed(0)}
                  </strong>{' '}
                  {snap.includeRestOfToday ? 'today' : 'today off'}
                </span>

                <span className="equation-op">·</span>

                <span className="equation-item">
                  <span className="equation-dot" style={{ background: '#94a3b8' }} />
                  <strong className="font-mono" style={{ color: 'var(--text-secondary)' }}>
                    +${snap.futureDaysDollars.toFixed(0)}
                  </strong>{' '}
                  future ({snap.activePlannedDays}d × {snap.activeSimHoursLabel})
                </span>

                {isAutoFitGoal && !snap.isAutoFitCapped && (
                  <span className="goal-badge funded">Auto-Fit</span>
                )}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                {!snap.goalHit.alreadyHit &&
                  !isAutoFitGoal &&
                  snap.canReachGoalCapacity &&
                  snap.exactHoursPerDayToHitGoal > 0 &&
                  Math.abs(snap.exactHoursPerDayToHitGoal - snap.activeSimHours) >= 0.15 && (
                    <button
                      type="button"
                      onClick={onEnableAutoFit}
                      className="inline-action-btn emerald"
                      title="Automatically adjust daily hours to match your paycheck goal"
                    >
                      <Zap size={12} />{' '}
                      {snap.exactHoursPerDayToHitGoal < snap.activeSimHours
                        ? `Trim to ${snap.hoursPerDayLabel}/day`
                        : `Auto-Fit (${snap.hoursPerDayLabel}/day)`}
                    </button>
                  )}

                <button
                  type="button"
                  onClick={() => setShowPacePlanner((v) => !v)}
                  className={`ghost-action ${showPacePlanner ? 'active' : ''}`}
                  style={{ fontSize: '0.76rem', padding: '0.32rem 0.68rem' }}
                >
                  {showPacePlanner ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                  {showPacePlanner ? 'Hide Pace' : 'Adjust Pace'}
                </button>
              </div>
            </div>
          </div>

          {showPacePlanner && (
            <div className="pace-box" style={{ marginTop: '0.9rem' }}>
            <div className="pace-grid">
              {/* Control 1: Hours per Workday */}
              <div>
                <div className="flex-between" style={{ marginBottom: '0.25rem', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: '0.86rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
                    Hours per workday
                  </span>
                  <span className="font-mono" style={{ fontSize: '0.88rem', fontWeight: 700, color: isAutoFitGoal ? '#4ade80' : '#38bdf8' }}>
                    {snap.activeSimHoursLabel}{' '}
                    <span style={{ color: 'var(--text-muted)', fontWeight: 500, fontSize: '0.78rem' }}>
                      (+${snap.perDayDollars.toFixed(0)}/day)
                    </span>
                  </span>
                </div>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginBottom: '0.5rem' }}>
                  Sets your daily shift target &amp; countdown in Live Shift and Floating Buddy.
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

                <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap', marginTop: '0.65rem' }}>
                  {[4, 6, 8, 10].map((h) => (
                    <button
                      key={h}
                      type="button"
                      onClick={() => onChangeSimHours?.(h)}
                      className={`preset-chip font-mono ${!isAutoFitGoal && Math.abs(snap.activeSimHours - h) < 0.05 ? 'active' : ''
                        }`}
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
                        className={`autofit-btn ${isAutoFitGoal ? (snap.isAutoFitCapped ? 'capped' : 'active') : ''
                          }`}
                        title="Automatically adjust daily hours so you hit your exact goal across the days you work"
                      >
                        {isAutoFitGoal && !snap.isAutoFitCapped ? <Check size={13} /> : <Zap size={13} />}
                        {isAutoFitGoal
                          ? snap.isAutoFitCapped
                            ? `Max 16h/day cap · Add workdays (need ${snap.hoursPerDayLabel}/day)`
                            : `Auto-fitted to $${Math.round(mainGoal)} (${snap.activeSimHoursLabel}/day)`
                          : `Calculate Daily Target (${snap.hoursPerDayLabel})`}
                      </button>
                    )}
                </div>
              </div>

              {/* Control 2: Remaining Days I'll Work Stepper */}
              <div className="pace-days-col">
                <div className="flex-between" style={{ marginBottom: '0.55rem', gap: '0.5rem' }}>
                  <span style={{ fontSize: '0.86rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
                    Future days I&apos;ll work
                  </span>
                  <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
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
                    <strong className="font-mono" style={{ fontSize: '1.15rem', color: 'var(--text-primary)' }}>
                      {snap.activePlannedDays}
                    </strong>{' '}
                    <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                      of {snap.calendarDaysRemainingAfterToday} days left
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

            {/* Explicit Today Shift Toggle Row */}
            <div className="today-shift-row">
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                  Today&apos;s shift ({snap.todayHoursWorkedLabel} worked so far):
                </span>
                {hasUnassignedTodayHoursHint && (
                  <button
                    type="button"
                    onClick={() => openSyncPanel('card2')}
                    className="sync-hint-link"
                  >
                    Already worked today? Set hours →
                  </button>
                )}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <div className="segmented">
                  <button
                    type="button"
                    onClick={() => onToggleIncludeRestOfToday?.(true)}
                    className={`segmented-btn ${includeRestOfToday ? 'active' : ''}`}
                  >
                    Include rest of today
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleIncludeRestOfToday?.(false)}
                    className={`segmented-btn ${!includeRestOfToday ? 'active' : ''}`}
                  >
                    Done for today
                  </button>
                </div>

                {hasCustomProjection && onResetProjection && (
                  <button
                    type="button"
                    onClick={onResetProjection}
                    className="ghost-action"
                    style={{ fontSize: '0.74rem', padding: '0.3rem 0.6rem' }}
                    title="Reset daily hours slider, workdays stepper, and Auto-Fit (does not change your earnings)"
                  >
                    <RotateCcw size={12} /> Reset Pace
                  </button>
                )}
              </div>
            </div>
          </div>
          )}
        </section>
      </div>

      {/* =========================================================
          ZONE 03: WHAT YOUR $GOAL PAYS FOR (CATEGORIZED SUB-GOALS)
         ========================================================= */}
      <div className="zone-block">
        <div className="zone-header">
          <span className="zone-step">03</span>
          <div className="zone-title-wrap">
            <h2 className="zone-title">What Your Paycheck Funds</h2>
          </div>
        </div>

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

      {/* =========================================================
          ZONE 04: QUIET COLLAPSIBLE CALL LOG FOOTER (WITH PAST DAYS)
         ========================================================= */}
      <div className="zone-block">
        <section className="card" style={{ padding: '0.9rem 1.35rem' }}>
          <div className="flex-between" style={{ gap: '0.6rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => setShowCallsDrawer((v) => !v)}
              className="ghost-action"
              style={{ padding: '0.32rem 0.68rem', color: 'var(--text-primary)', fontWeight: 600 }}
            >
              {showCallsDrawer ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
              {activeLogDateISO === todayISO
                ? `Today's Calls (${displayedCalls.length})`
                : `Calls · ${formatDate(parseLocalISO(activeLogDateISO) || new Date())} (${displayedCalls.length})`}
              {displayedCalls.length > 0 ? (
                <span style={{ color: 'var(--text-muted)', fontWeight: 500 }}>
                  · {formatDurationCompact(displayedCallsSeconds)}
                </span>
              ) : (
                <span style={{ color: 'var(--text-muted)', fontWeight: 400, fontSize: '0.75rem' }}>
                  · Call log &amp; CSV export
                </span>
              )}
            </button>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
              {onAddMissedCall && activeLogDateISO === todayISO && (
                <button
                  type="button"
                  onClick={() => {
                    setShowCallsDrawer(true);
                    setShowAddCallForm((v) => !v);
                  }}
                  className="ghost-action"
                  style={{ padding: '0.32rem 0.68rem', fontSize: '0.76rem', color: '#4ade80', borderColor: 'rgba(74, 222, 128, 0.35)' }}
                >
                  <Plus size={13} /> {showAddCallForm ? 'Cancel' : 'Add Missed Call'}
                </button>
              )}

              {displayedCalls.length > 0 && (
                <button
                  type="button"
                  onClick={exportCsv}
                  className="ghost-action"
                  style={{ padding: '0.32rem 0.68rem', fontSize: '0.76rem' }}
                >
                  <Download size={13} /> Export CSV
                </button>
              )}
            </div>
          </div>

          {showCallsDrawer && (
            <div style={{ marginTop: '0.85rem', paddingTop: '0.75rem', borderTop: '1px solid var(--border-subtle)' }}>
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
                    {['OPI', 'VRI'].map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setMissedTypeDraft(t)}
                        className={`preset-chip ${missedTypeDraft === t ? 'active' : ''}`}
                        style={{ padding: '0.28rem 0.55rem', fontSize: '0.73rem' }}
                      >
                        {t}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setMissedSurgeDraft((s) => !s)}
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
                <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  No completed calls logged yet for this day.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                  {[...displayedCalls].reverse().map((c) => (
                    <div
                      key={c.id}
                      className="flex-between font-mono"
                      style={{
                        padding: '0.52rem 0.25rem',
                        borderBottom: '1px solid rgba(148, 163, 184, 0.08)',
                        fontSize: '0.8rem',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                        <span style={{ color: 'var(--text-muted)' }}>
                          {new Date(c.startTimeMs).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                        <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
                          {formatDurationCompact(c.durationSec)}
                        </span>
                        {c.roundedUp && c.rawDurationSec > 0 && c.rawDurationSec < c.durationSec && (
                          <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                            ({formatDurationCompact(c.rawDurationSec)})
                          </span>
                        )}
                        <span
                          style={{
                            fontSize: '0.7rem',
                            color: c.surge ? '#fbbf24' : c.type === 'VRI' ? '#a78bfa' : 'var(--text-muted)',
                          }}
                        >
                          {c.type}{c.surge ? '⚡' : ''}
                        </span>
                      </div>

                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.55rem' }}>
                        <span style={{ color: 'var(--color-primary-bright)', fontWeight: 600 }}>+${c.earnings.toFixed(2)}</span>
                        {activeLogDateISO === todayISO && (
                          <button
                            type="button"
                            onClick={() => onDeleteLoggedCall(c.id)}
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
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
