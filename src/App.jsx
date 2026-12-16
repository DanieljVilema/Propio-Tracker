import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  AudioLines,
  HelpCircle,
  Cloud,
  CloudCheck,
  ChevronDown,
  RefreshCw,
  CheckCircle2,
  X,
} from 'lucide-react';
import {
  signInWithGoogle,
  logOutUser,
  subscribeToGoogleUser,
} from './firebase';
import {
  ensureUserProfile,
  syncDaySummary,
  syncUserPreferences,
  updateUserAlias,
  updateBackupFrequency,
  saveFullCloudBackup,
  fetchFullCloudBackup,
  submitUserFeedback,
} from './services/cloudService';
import { useAutoCallBridge } from './hooks/useAutoCallBridge';
import { PaycheckCommandView } from './components/PaycheckCommandView';
import { BridgeSetupModal } from './components/BridgeSetupModal';
import { SettingsModal } from './components/SettingsModal';
import { AccountProfileModal } from './components/AccountProfileModal';
import { HelpModal } from './components/HelpModal';
import { FloatingBuddyRenderer } from './components/FloatingBuddyPiP';
import { useFloatingBuddy } from './hooks/useFloatingBuddy';
import {
  getTodayISO,
  parseLocalISO,
  DEFAULT_CYCLE_ANCHOR_ISO,
  getBiweeklyPeriod,
  getTwoCyclePeriod,
  getDaysInRange,
} from './utils/dateUtils';
import { computePayPeriodSnapshot } from './utils/payPeriodEngine';
import { getStrings } from './utils/i18n';
import {
  hhmmToDateMs,
  addMinutesToHHMM,
  getSingleWindowState,
  computeCallEarningsWithWindows,
  applyWindowToCalls,
  revertCallsForDeletedWindow,
} from './utils/rateWindowEngine';

function loadJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export default function App() {
  // --- Settings ---
  const [settings, setSettings] = useState(() => {
    const saved = loadJson('propio_settings_v2', null);
    const legacyRate = parseFloat(localStorage.getItem('propio_rate') || '0.11') || 0.11;
    const baseOpi = saved?.opiRate ?? legacyRate;
    return {
      opiRate: baseOpi,
      vriRate: saved?.vriRate ?? baseOpi,
      surgeRate: saved?.surgeRate ?? Number((baseOpi * 1.25).toFixed(3)),
      payCycleMode: saved?.payCycleMode ?? 'biweekly', // 'biweekly' (14d) | 'monthly' (2-cycle 28d)
      cycleAnchorISO: saved?.cycleAnchorISO || DEFAULT_CYCLE_ANCHOR_ISO,
      biweeklyGoal: saved?.biweeklyGoal ?? saved?.paycheckGoal ?? 600,
      monthlyGoal: saved?.monthlyGoal ?? 1200,
      shiftTargetHours: saved?.shiftTargetHours ?? 8, // customizable daily hour goal (default 8h/day)
      roundUpMinutes: saved?.roundUpMinutes ?? true, // round up finished calls to whole minute (matches portal billing)
      taxReservePct: saved?.taxReservePct ?? 0, // optional % tax/withholding reserve
      transferFeeFlat: saved?.transferFeeFlat ?? 0, // optional flat transfer fee per paycheck ($)
      paydayLagDays: saved?.paydayLagDays ?? 5, // days after cycle end until payday
      showMoneyInTabTitle: saved?.showMoneyInTabTitle ?? false, // optional $ in browser tab title
      minCallSeconds: saved?.minCallSeconds ?? 10,
      browserFilter: saved?.browserFilter ?? 'any',
    };
  });

  const [lang, setLang] = useState(() => localStorage.getItem('propio_lang_v2') || 'en');
  const t = useMemo(() => getStrings(lang), [lang]);
  useEffect(() => {
    localStorage.setItem('propio_lang_v2', lang);
  }, [lang]);

  const [todayISO, setTodayISO] = useState(() => getTodayISO());

  // Multi-slot Surge / Boosted Rate Windows (supports multiple slots per day & past dates)
  const [rateWindows, setRateWindows] = useState(() => {
    const savedList = loadJson('propio_rate_windows_v2', null);
    if (Array.isArray(savedList)) {
      return savedList.filter((w) => w && w.dateISO && w.startTime && w.endTime);
    }
    const legacy = loadJson('propio_rate_window_v2', null);
    if (legacy && legacy.dateISO && legacy.startTime && legacy.endTime) {
      return [
        {
          id: legacy.id || crypto.randomUUID(),
          dateISO: legacy.dateISO,
          startTime: legacy.startTime,
          endTime: legacy.endTime,
          sourceZone: legacy.sourceZone || 'local',
          sourceStartTime: legacy.sourceStartTime || legacy.startTime,
          sourceEndTime: legacy.sourceEndTime || legacy.endTime,
          rate: Number(legacy.rate || 0.14),
          rule: legacy.rule === 'split' ? 'split' : 'start',
        },
      ];
    }
    return [];
  });
  const [clockMs, setClockMs] = useState(() => Date.now());

  const [goals, setGoals] = useState(() => loadJson('propio_goals', []));

  // --- Today's Calls & Portal Adjustments ---
  const [callsToday, setCallsToday] = useState(() => {
    return localStorage.getItem('propio_active_iso_v2') === getTodayISO()
      ? loadJson('propio_today_calls_v2', [])
      : [];
  });

  const [manualAdjustment, setManualAdjustment] = useState(() => {
    return localStorage.getItem('propio_active_iso_v2') === getTodayISO()
      ? parseFloat(localStorage.getItem('propio_manual_adj_v2') || '0') || 0
      : 0;
  });

  const [manualSecondsAdj, setManualSecondsAdj] = useState(() => {
    return localStorage.getItem('propio_active_iso_v2') === getTodayISO()
      ? parseFloat(localStorage.getItem('propio_manual_sec_adj_v2') || '0') || 0
      : 0;
  });

  // Persistent multi-day local history: { [YYYY-MM-DD]: { earnings, seconds, opiSeconds, vriSeconds, callsCount } }
  const [localDailyHistory, setLocalDailyHistory] = useState(() =>
    loadJson('propio_local_daily_v2', {})
  );
  // Persistent 30-day individual call archive: { [YYYY-MM-DD]: Array<Call> }
  const [callHistoryByDate, setCallHistoryByDate] = useState(() =>
    loadJson('propio_call_history_v2', {})
  );

  // --- Active Live Call State ---
  const [isCallActive, setIsCallActive] = useState(false);
  const [activeCallStartMs, setActiveCallStartMs] = useState(null);
  const [activeCallType, setActiveCallType] = useState('OPI');
  const [activeCallSource, setActiveCallSource] = useState('MANUAL');
  const [durationSeconds, setDurationSeconds] = useState(0);
  const [currentSessionEarnings, setCurrentSessionEarnings] = useState(0);

  // --- Online Shift Time (connected desk time vs. talk time) ---
  const [shiftState, setShiftState] = useState(() => {
    const saved = loadJson('propio_shift_online_v2', null);
    if (saved && saved.dateISO === getTodayISO()) {
      return {
        dateISO: saved.dateISO,
        accumulatedSec: Math.max(0, Number(saved.accumulatedSec || 0)),
        isOnline: Boolean(saved.isOnline),
        segmentStartMs: saved.isOnline ? Number(saved.segmentStartMs || Date.now()) : null,
      };
    }
    return { dateISO: getTodayISO(), accumulatedSec: 0, isOnline: false, segmentStartMs: null };
  });
  const [shiftNowMs, setShiftNowMs] = useState(() => Date.now());
  const [idlePromptSnoozedUntilMs, setIdlePromptSnoozedUntilMs] = useState(0);
  const [autoPauseNotice, setAutoPauseNotice] = useState(null);
  const hadPortalTabDuringShiftRef = useRef(false);
  const portalClosedSinceRef = useRef(null);

  useEffect(() => {
    localStorage.setItem('propio_shift_online_v2', JSON.stringify(shiftState));
  }, [shiftState]);

  useEffect(() => {
    if (!shiftState.isOnline) return undefined;
    const id = setInterval(() => setShiftNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [shiftState.isOnline]);

  // Auto-clock-in when a call starts so online shift time tracks seamlessly
  useEffect(() => {
    if (!isCallActive || !activeCallStartMs) return;
    setShiftState((prev) => {
      if (prev.dateISO === todayISO && prev.isOnline) return prev;
      const baseAcc = prev.dateISO === todayISO ? prev.accumulatedSec : 0;
      return {
        dateISO: todayISO,
        accumulatedSec: baseAcc,
        isOnline: true,
        segmentStartMs: activeCallStartMs,
      };
    });
    setShiftNowMs(Date.now());
  }, [isCallActive, activeCallStartMs, todayISO]);

  const handleToggleShiftOnline = useCallback(() => {
    const now = Date.now();
    setShiftNowMs(now);
    setAutoPauseNotice(null);
    setShiftState((prev) => {
      const sameDay = prev.dateISO === todayISO;
      const baseAcc = sameDay ? prev.accumulatedSec : 0;
      if (sameDay && prev.isOnline) {
        const deltaSec = prev.segmentStartMs
          ? Math.max(0, (now - prev.segmentStartMs) / 1000)
          : 0;
        return {
          dateISO: todayISO,
          accumulatedSec: Math.round(baseAcc + deltaSec),
          isOnline: false,
          segmentStartMs: null,
        };
      }
      return {
        dateISO: todayISO,
        accumulatedSec: baseAcc,
        isOnline: true,
        segmentStartMs: now,
      };
    });
  }, [todayISO]);

  const handleAdjustShiftSeconds = useCallback(
    (deltaSec) => {
      const now = Date.now();
      setShiftNowMs(now);
      setShiftState((prev) => {
        const sameDay = prev.dateISO === todayISO;
        const baseAcc = sameDay ? prev.accumulatedSec : 0;
        const liveDelta =
          sameDay && prev.isOnline && prev.segmentStartMs
            ? Math.max(0, (now - prev.segmentStartMs) / 1000)
            : 0;
        const currentTotal = baseAcc + liveDelta;
        const nextTotal = Math.max(0, Math.round(currentTotal + deltaSec));
        const keepRunning = nextTotal > 0 && sameDay && prev.isOnline;
        return {
          dateISO: todayISO,
          accumulatedSec: nextTotal,
          isOnline: keepRunning,
          segmentStartMs: keepRunning ? now : null,
        };
      });
    },
    [todayISO]
  );

  const handleSetExactShiftSeconds = useCallback(
    (exactSec) => {
      const now = Date.now();
      const safeSec = Math.max(0, Math.min(24 * 3600, Math.round(Number(exactSec) || 0)));
      setShiftNowMs(now);
      setAutoPauseNotice(null);
      setShiftState((prev) => {
        const sameDay = prev.dateISO === todayISO;
        const keepRunning = safeSec > 0 && sameDay && prev.isOnline;
        return {
          dateISO: todayISO,
          accumulatedSec: safeSec,
          isOnline: keepRunning,
          segmentStartMs: keepRunning ? now : null,
        };
      });
    },
    [todayISO]
  );

  const handleResetShiftOnly = useCallback(() => {
    hadPortalTabDuringShiftRef.current = false;
    portalClosedSinceRef.current = null;
    setAutoPauseNotice(null);
    setIdlePromptSnoozedUntilMs(0);
    setShiftState({
      dateISO: todayISO,
      accumulatedSec: 0,
      isOnline: false,
      segmentStartMs: null,
    });
  }, [todayISO]);

  // Crash-safe recovered call checkpoint (if browser crashed / GPU froze / reloaded mid-call)
  const [recoveredCall, setRecoveredCall] = useState(() => {
    const saved = loadJson('propio_active_call_checkpoint_v2', null);
    if (!saved || saved.dateISO !== getTodayISO()) return null;
    const elapsedSec = Math.max(0, ((saved.lastSeenMs || Date.now()) - (saved.startTimeMs || 0)) / 1000);
    if (!saved.startTimeMs || elapsedSec < 15) return null;
    return saved;
  });

  // --- Auto-Bridge Armed State & Modals ---
  const [isAutoArmed, setIsAutoArmed] = useState(() => {
    const saved = localStorage.getItem('propio_auto_armed_v2');
    return saved === null ? true : saved === 'true';
  });
  const [showBridgeModal, setShowBridgeModal] = useState(false);
  const [showPortalRefreshPrompt, setShowPortalRefreshPrompt] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showAccountModal, setShowAccountModal] = useState(false);
  const [showHelpModal, setShowHelpModal] = useState(false);
  const [dismissedEdgeNotice, setDismissedEdgeNotice] = useState(
    () => sessionStorage.getItem('propio_edge_notice_dismissed') === '1'
  );
  const [copiedEdgeLink, setCopiedEdgeLink] = useState(false);
  const isEdgeBrowser = useMemo(() => {
    if (typeof navigator === 'undefined') return true;
    return /Edg\//i.test(navigator.userAgent || '');
  }, []);

  useEffect(() => {
    delete document.documentElement.dataset.theme;
    localStorage.removeItem('propio_theme_v2');
  }, []);

  // --- Google Auth & Cloud Backup ---
  const [user, setUser] = useState(null);
  const [myFriendCode, setMyFriendCode] = useState('');
  const [userAlias, setUserAlias] = useState('');
  const [backupFrequency, setBackupFrequency] = useState(
    () => localStorage.getItem('propio_backup_freq_v2') || 'realtime'
  );
  const [lastBackupAtMs, setLastBackupAtMs] = useState(() => {
    const raw = parseInt(localStorage.getItem('propio_last_backup_ms_v2') || '0', 10);
    return Number.isFinite(raw) && raw > 0 ? raw : null;
  });
  const [cloudBackupMeta, setCloudBackupMeta] = useState(null);
  const [isBackingUp, setIsBackingUp] = useState(false);
  const [authBannerError, setAuthBannerError] = useState(null);
  const [restoreBanner, setRestoreBanner] = useState(null);
  const [cloudSyncedPulse, setCloudSyncedPulse] = useState(false);
  const cloudHydratedRef = useRef(false);
  const lastBackupAtMsRef = useRef(lastBackupAtMs);
  const lastBackedUpHashRef = useRef('');
  const backupDataHashRef = useRef('');

  useEffect(() => {
    lastBackupAtMsRef.current = lastBackupAtMs;
  }, [lastBackupAtMs]);

  // --- Interactive Pace Simulator & Prior Cycle Balance State ---
  const [cyclePriorAdjMap, setCyclePriorAdjMap] = useState(() =>
    loadJson('propio_cycle_prior_adj_v2', {})
  );
  const [plannedDaysByMode, setPlannedDaysByMode] = useState(() => {
    const savedMap = loadJson('propio_planned_days_by_mode_v2', null);
    if (savedMap && typeof savedMap === 'object') {
      return {
        biweekly: savedMap.biweekly ?? null,
        monthly: savedMap.monthly ?? null,
      };
    }
    const legacy = loadJson('propio_planned_days_v2', null);
    return {
      biweekly: typeof legacy === 'number' ? legacy : null,
      monthly: null,
    };
  });
  const [includeRestOfToday, setIncludeRestOfToday] = useState(() => {
    const saved = localStorage.getItem('propio_include_today_v2');
    return saved === null ? true : saved === 'true';
  });
  const [simHoursPerDay, setSimHoursPerDay] = useState(null);
  const [isAutoFitGoal, setIsAutoFitGoal] = useState(() => {
    const saved = localStorage.getItem('propio_autofit_goal_v2');
    return saved === null ? true : saved === 'true';
  });

  const hasTodayRateWindows = useMemo(
    () => rateWindows.some((w) => w.dateISO === todayISO),
    [rateWindows, todayISO]
  );

  // Lightweight 1s clock tick while any Surge Window is configured for today or a call is live
  useEffect(() => {
    if (!hasTodayRateWindows && !isCallActive) return undefined;
    const id = setInterval(() => setClockMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [hasTodayRateWindows, isCallActive]);

  const activeRateWindowNow = useMemo(() => {
    const live = rateWindows
      .filter((w) => w.dateISO === todayISO && getSingleWindowState(w, clockMs, todayISO).status === 'active')
      .sort((a, b) => Number(b.rate || 0) - Number(a.rate || 0));
    return live[0] || null;
  }, [rateWindows, clockMs, todayISO]);
  const isRateWindowLive = Boolean(activeRateWindowNow);

  const getBaseRate = useCallback(
    (callType = 'OPI') => (callType === 'VRI' ? settings.vriRate : settings.opiRate),
    [settings.vriRate, settings.opiRate]
  );

  const getEffectiveRate = useCallback(
    (callType = 'OPI') => {
      if (isRateWindowLive && activeRateWindowNow?.rate) return Number(activeRateWindowNow.rate);
      return getBaseRate(callType);
    },
    [isRateWindowLive, activeRateWindowNow, getBaseRate]
  );

  const extractBackupMeta = useCallback((snap) => {
    if (!snap || typeof snap !== 'object' || !snap.savedAtMs) return null;
    const daysObj = snap.localDailyHistory || {};
    const daysCount = Object.values(daysObj).filter(
      (d) => (Number(d?.seconds) || 0) > 0 || (Number(d?.earnings) || 0) > 0
    ).length;
    const goalsCount = Array.isArray(snap.goals) ? snap.goals.length : 0;
    return {
      savedAtMs: snap.savedAtMs,
      daysCount,
      goalsCount,
    };
  }, []);

  const applyBackupPayload = useCallback(
    (snap) => {
      if (!snap || typeof snap !== 'object') return false;
      const looksValid =
        snap.settings ||
        Array.isArray(snap.goals) ||
        snap.localDailyHistory ||
        snap.callHistoryByDate;
      if (!looksValid) return false;

      if (snap.settings && typeof snap.settings === 'object') {
        setSettings((prev) => ({ ...prev, ...snap.settings }));
      }
      if (Array.isArray(snap.goals)) {
        setGoals(snap.goals);
      }
      if (snap.localDailyHistory && typeof snap.localDailyHistory === 'object') {
        setLocalDailyHistory(snap.localDailyHistory);
      }
      if (snap.callHistoryByDate && typeof snap.callHistoryByDate === 'object') {
        setCallHistoryByDate(snap.callHistoryByDate);
      }
      if (snap.cyclePriorAdjMap && typeof snap.cyclePriorAdjMap === 'object') {
        setCyclePriorAdjMap(snap.cyclePriorAdjMap);
      }
      if (snap.plannedDaysByMode && typeof snap.plannedDaysByMode === 'object') {
        setPlannedDaysByMode({
          biweekly: snap.plannedDaysByMode.biweekly ?? null,
          monthly: snap.plannedDaysByMode.monthly ?? null,
        });
      }
      if (Array.isArray(snap.rateWindows)) {
        setRateWindows(snap.rateWindows);
      }
      if (snap.activeDateISO === todayISO) {
        if (Array.isArray(snap.callsToday)) {
          setCallsToday(snap.callsToday);
        } else if (Array.isArray(snap.callHistoryByDate?.[todayISO])) {
          setCallsToday(snap.callHistoryByDate[todayISO]);
        }
        if (typeof snap.manualAdjustment === 'number') {
          setManualAdjustment(snap.manualAdjustment);
        }
        if (typeof snap.manualSecondsAdj === 'number') {
          setManualSecondsAdj(snap.manualSecondsAdj);
        }
      }
      return true;
    },
    [todayISO]
  );

  // Subscribe to Google Auth (safe: never double-counts old days over local PC data)
  useEffect(() => {
    const unsub = subscribeToGoogleUser(async (googleUser) => {
      cloudHydratedRef.current = false;
      setUser(googleUser);
      if (googleUser) {
        try {
          const profile = await ensureUserProfile(googleUser);
          if (profile?.friendCode) setMyFriendCode(profile.friendCode);
          setUserAlias(
            profile?.customName ||
            profile?.displayName ||
            googleUser.displayName ||
            (googleUser.email ? googleUser.email.split('@')[0] : 'Interpreter')
          );
          if (profile?.backupFrequency) {
            setBackupFrequency(profile.backupFrequency);
            localStorage.setItem('propio_backup_freq_v2', profile.backupFrequency);
          }
          if (profile?.lastBackupAtMs) {
            setLastBackupAtMs(profile.lastBackupAtMs);
            localStorage.setItem('propio_last_backup_ms_v2', String(profile.lastBackupAtMs));
          }
          setCloudBackupMeta(extractBackupMeta(profile?.backupSnapshot));

          // Auto-restore ONLY if this browser/PC is completely fresh & empty
          const storedCalls = loadJson('propio_today_calls_v2', []);
          const storedGoals = loadJson('propio_goals', []);
          const storedPrior = loadJson('propio_cycle_prior_adj_v2', {});
          const storedDaily = loadJson('propio_local_daily_v2', {});
          const hasLocalWork = Object.values(storedDaily).some(
            (d) => (Number(d?.seconds) || 0) > 0 || (Number(d?.earnings) || 0) > 0
          );
          const isBrandNewBrowser =
            storedCalls.length === 0 &&
            storedGoals.length === 0 &&
            Object.keys(storedPrior).length === 0 &&
            !hasLocalWork;

          if (isBrandNewBrowser && profile?.backupSnapshot) {
            const restored = applyBackupPayload(profile.backupSnapshot);
            if (restored) {
              setRestoreBanner('Welcome back! Your cloud backup was restored automatically.');
            }
          }
          // Avoid redundant write right after login if a cloud backup already exists
          if (profile?.lastBackupAtMs) {
            lastBackedUpHashRef.current = backupDataHashRef.current;
          }
        } catch (err) {
          console.error('Error initializing cloud profile:', err);
        } finally {
          cloudHydratedRef.current = true;
        }
      } else {
        setMyFriendCode('');
        setUserAlias('');
        setCloudBackupMeta(null);
      }
    });
    return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Aggregate today's completed calls + adjustments
  const completedStatsToday = useMemo(() => {
    let opiSeconds = 0;
    let vriSeconds = 0;
    let callEarnings = 0;

    callsToday.forEach((c) => {
      if (c.type === 'VRI') vriSeconds += c.durationSec;
      else opiSeconds += c.durationSec;
      callEarnings += c.earnings;
    });

    const rawSeconds = opiSeconds + vriSeconds;
    const seconds = Math.max(0, rawSeconds + manualSecondsAdj);
    const earnings = Math.max(0, callEarnings + manualAdjustment);

    return {
      callEarnings,
      rawSeconds,
      earnings,
      seconds,
      opiSeconds,
      vriSeconds,
      callsCount: callsToday.length,
    };
  }, [callsToday, manualAdjustment, manualSecondsAdj]);

  // Persist user's session & update localDailyHistory
  useEffect(() => {
    localStorage.setItem('propio_active_iso_v2', todayISO);
    localStorage.setItem('propio_today_calls_v2', JSON.stringify(callsToday));
    localStorage.setItem('propio_manual_adj_v2', String(manualAdjustment));
    localStorage.setItem('propio_manual_sec_adj_v2', String(manualSecondsAdj));

    setLocalDailyHistory((prev) => {
      const next = {
        ...prev,
        [todayISO]: {
          earnings: completedStatsToday.earnings,
          seconds: completedStatsToday.seconds,
          opiSeconds: completedStatsToday.opiSeconds,
          vriSeconds: completedStatsToday.vriSeconds,
          callsCount: completedStatsToday.callsCount,
        },
      };
      localStorage.setItem('propio_local_daily_v2', JSON.stringify(next));
      return next;
    });

    setCallHistoryByDate((prev) => {
      const next = { ...prev };
      if (callsToday.length > 0) {
        next[todayISO] = callsToday;
      } else {
        delete next[todayISO];
      }
      const sortedDates = Object.keys(next).sort();
      while (sortedDates.length > 30) {
        const oldest = sortedDates.shift();
        if (oldest && oldest !== todayISO) delete next[oldest];
      }
      localStorage.setItem('propio_call_history_v2', JSON.stringify(next));
      return next;
    });
  }, [todayISO, callsToday, manualAdjustment, manualSecondsAdj, completedStatsToday]);

  useEffect(() => {
    localStorage.setItem('propio_settings_v2', JSON.stringify(settings));
    localStorage.setItem('propio_goals', JSON.stringify(goals));
    localStorage.setItem('propio_auto_armed_v2', String(isAutoArmed));
    localStorage.setItem('propio_cycle_prior_adj_v2', JSON.stringify(cyclePriorAdjMap));
    localStorage.setItem('propio_planned_days_by_mode_v2', JSON.stringify(plannedDaysByMode));
    localStorage.setItem('propio_include_today_v2', String(includeRestOfToday));
    localStorage.setItem('propio_autofit_goal_v2', String(isAutoFitGoal));
    localStorage.setItem('propio_rate_windows_v2', JSON.stringify(rateWindows));
  }, [
    settings,
    goals,
    isAutoArmed,
    cyclePriorAdjMap,
    plannedDaysByMode,
    includeRestOfToday,
    isAutoFitGoal,
    rateWindows,
  ]);

  const backupDataHash = useMemo(
    () =>
      JSON.stringify({
        todayISO,
        callsToday,
        manualAdjustment,
        manualSecondsAdj,
        goals,
        settings,
        cyclePriorAdjMap,
        plannedDaysByMode,
        historyDaysCount: Object.keys(localDailyHistory || {}).length,
      }),
    [
      todayISO,
      callsToday,
      manualAdjustment,
      manualSecondsAdj,
      goals,
      settings,
      cyclePriorAdjMap,
      plannedDaysByMode,
      localDailyHistory,
    ]
  );

  useEffect(() => {
    backupDataHashRef.current = backupDataHash;
  }, [backupDataHash]);

  const runFullCloudBackup = useCallback(async () => {
    if (!user) return false;
    setIsBackingUp(true);
    try {
      const mergedDaily = {
        ...(localDailyHistory || {}),
        [todayISO]: {
          earnings: completedStatsToday.earnings,
          seconds: completedStatsToday.seconds,
          opiSeconds: completedStatsToday.opiSeconds,
          vriSeconds: completedStatsToday.vriSeconds,
          callsCount: completedStatsToday.callsCount,
        },
      };
      const payload = await saveFullCloudBackup(user, {
        settings,
        goals,
        localDailyHistory: mergedDaily,
        callHistoryByDate,
        cyclePriorAdjMap,
        plannedDaysByMode,
        manualAdjustment,
        manualSecondsAdj,
        activeDateISO: todayISO,
        callsToday,
        rateWindows,
      });
      await syncDaySummary(user, myFriendCode, todayISO, completedStatsToday);
      lastBackedUpHashRef.current = backupDataHashRef.current;
      if (payload?.savedAtMs) {
        setLastBackupAtMs(payload.savedAtMs);
        localStorage.setItem('propio_last_backup_ms_v2', String(payload.savedAtMs));
        setCloudBackupMeta(extractBackupMeta(payload));
      }
      setCloudSyncedPulse(true);
      setTimeout(() => setCloudSyncedPulse(false), 2000);
      return true;
    } catch (err) {
      console.error('Cloud backup error:', err);
      return false;
    } finally {
      setIsBackingUp(false);
    }
  }, [
    user,
    localDailyHistory,
    todayISO,
    completedStatsToday,
    settings,
    goals,
    callHistoryByDate,
    cyclePriorAdjMap,
    plannedDaysByMode,
    manualAdjustment,
    manualSecondsAdj,
    callsToday,
    rateWindows,
    myFriendCode,
    extractBackupMeta,
  ]);

  const runFullCloudBackupRef = useRef(runFullCloudBackup);
  useEffect(() => {
    runFullCloudBackupRef.current = runFullCloudBackup;
  }, [runFullCloudBackup]);

  // WhatsApp-style automatic cloud backup schedule (ONLY runs when data actually changed!)
  const syncTimeoutRef = useRef(null);
  useEffect(() => {
    if (!user || !cloudHydratedRef.current) return;
    if (backupFrequency === 'manual') return;
    if (backupDataHash === lastBackedUpHashRef.current) return;

    const intervalMs =
      backupFrequency === 'daily'
        ? 24 * 60 * 60 * 1000
        : backupFrequency === 'weekly'
          ? 7 * 24 * 60 * 60 * 1000
          : 0;

    const lastMs = lastBackupAtMsRef.current;
    if (intervalMs > 0 && lastMs && Date.now() - lastMs < intervalMs) {
      return;
    }

    if (syncTimeoutRef.current) clearTimeout(syncTimeoutRef.current);
    syncTimeoutRef.current = setTimeout(() => {
      if (backupDataHashRef.current === lastBackedUpHashRef.current) return;
      runFullCloudBackupRef.current();
    }, 1500);
    return () => clearTimeout(syncTimeoutRef.current);
  }, [user, backupFrequency, backupDataHash]);

  // Periodic timer check for Daily / Weekly backup schedules while tab remains open
  useEffect(() => {
    if (!user || (backupFrequency !== 'daily' && backupFrequency !== 'weekly')) return undefined;
    const intervalMs =
      backupFrequency === 'daily' ? 24 * 60 * 60 * 1000 : 7 * 24 * 60 * 60 * 1000;
    const id = setInterval(() => {
      if (!cloudHydratedRef.current) return;
      const storedMs = parseInt(localStorage.getItem('propio_last_backup_ms_v2') || '0', 10) || 0;
      if (!storedMs || Date.now() - storedMs >= intervalMs) {
        runFullCloudBackupRef.current();
      }
    }, 15 * 60 * 1000);
    return () => clearInterval(id);
  }, [user, backupFrequency]);

  // Local midnight rollover
  useEffect(() => {
    const id = setInterval(() => {
      const nowIso = getTodayISO();
      if (nowIso !== todayISO) {
        setTodayISO(nowIso);
        setCallsToday([]);
        setManualAdjustment(0);
        setManualSecondsAdj(0);
        setShiftState({ dateISO: nowIso, accumulatedSec: 0, isOnline: false, segmentStartMs: null });
      }
    }, 15000);
    return () => clearInterval(id);
  }, [todayISO]);

  // Live Call Ticker (supports automatic split-rate transitions across Rate Window boundaries)
  useEffect(() => {
    if (!isCallActive || !activeCallStartMs) {
      setDurationSeconds(0);
      setCurrentSessionEarnings(0);
      return;
    }

    const baseRate = getBaseRate(activeCallType);
    const updateTick = () => {
      const now = Date.now();
      const diffSec = Math.max(0, (now - activeCallStartMs) / 1000);
      setDurationSeconds(diffSec);
      const { earnings } = computeCallEarningsWithWindows(
        activeCallStartMs,
        now,
        baseRate,
        rateWindows,
        todayISO
      );
      setCurrentSessionEarnings(earnings);
    };

    updateTick();
    const interval = setInterval(updateTick, 100);
    return () => clearInterval(interval);
  }, [isCallActive, activeCallStartMs, activeCallType, getBaseRate, rateWindows, todayISO]);

  // Save a disk checkpoint every 2s during a live call so GPU crashes / F5 reloads never lose it
  useEffect(() => {
    if (!isCallActive || !activeCallStartMs) return undefined;
    const writeCheckpoint = () => {
      try {
        localStorage.setItem(
          'propio_active_call_checkpoint_v2',
          JSON.stringify({
            startTimeMs: activeCallStartMs,
            lastSeenMs: Date.now(),
            callType: activeCallType,
            source: activeCallSource,
            dateISO: todayISO,
          })
        );
      } catch {
        // Ignore storage quota errors
      }
    };
    writeCheckpoint();
    const id = setInterval(writeCheckpoint, 2000);
    return () => clearInterval(id);
  }, [isCallActive, activeCallStartMs, activeCallType, activeCallSource, todayISO]);

  // Finalize & record a call
  const finalizeCall = useCallback(
    (endTimeMs = Date.now()) => {
      if (!isCallActive || !activeCallStartMs) return;
      const safeEnd = Math.max(activeCallStartMs + 500, endTimeMs);
      const rawSeconds = (safeEnd - activeCallStartMs) / 1000;
      const shouldRoundUp = settings.roundUpMinutes !== false;
      const billedSeconds = shouldRoundUp
        ? Math.max(1, Math.ceil(rawSeconds / 60)) * 60
        : rawSeconds;
      const billedEndMs = activeCallStartMs + billedSeconds * 1000;
      const baseRate = getBaseRate(activeCallType);
      const { earnings, boostedSec, effectiveRate, matchedWindow } = computeCallEarningsWithWindows(
        activeCallStartMs,
        billedEndMs,
        baseRate,
        rateWindows,
        todayISO
      );

      const newCall = {
        id: crypto.randomUUID(),
        startTimeMs: activeCallStartMs,
        endTimeMs: safeEnd,
        durationSec: billedSeconds,
        rawDurationSec: Math.round(rawSeconds),
        roundedUp: shouldRoundUp,
        type: activeCallType,
        surge: boostedSec > 0,
        surgeWindowId: matchedWindow?.id || null,
        source: activeCallSource,
        rate: Number(effectiveRate.toFixed(4)),
        earnings,
      };

      setCallsToday((prev) => [...prev, newCall]);
      setIsCallActive(false);
      setActiveCallStartMs(null);
      setDurationSeconds(0);
      setCurrentSessionEarnings(0);
      setRecoveredCall(null);
      localStorage.removeItem('propio_active_call_checkpoint_v2');
    },
    [
      isCallActive,
      activeCallStartMs,
      activeCallType,
      activeCallSource,
      settings.roundUpMinutes,
      getBaseRate,
      rateWindows,
      todayISO,
    ]
  );

  const {
    bridgeConnected,
    bridgeInfo,
    verifyingCall,
    forceResetBridgeCall,
  } = useAutoCallBridge({
    isArmed: isAutoArmed,
    enableLocalPolling: false,
    browserFilter: settings.browserFilter,
    minCallSeconds: settings.minCallSeconds,
    onAutoStart: ({ startTimeMs, callType }) => {
      if (!isCallActive) {
        // If we had a recent crash checkpoint for the same live call, inherit its earlier start time seamlessly
        let effectiveStartMs = startTimeMs;
        if (
          recoveredCall &&
          recoveredCall.dateISO === todayISO &&
          Date.now() - (recoveredCall.lastSeenMs || 0) < 90000 &&
          recoveredCall.startTimeMs < startTimeMs
        ) {
          effectiveStartMs = recoveredCall.startTimeMs;
        }
        setRecoveredCall(null);
        setActiveCallStartMs(effectiveStartMs);
        setActiveCallType(callType || 'OPI');
        setActiveCallSource('AUTO');
        setIsCallActive(true);
      } else if (activeCallSource === 'MANUAL') {
        // User started manually after a glitch -> bind to live sensor so it auto-stops when portal hangs up
        setActiveCallSource('AUTO');
      }
    },
    onAutoUpgradeType: (newType) => {
      if (isCallActive) setActiveCallType(newType);
    },
    onAutoAdjustStart: ({ startTimeMs }) => {
      if (isCallActive && activeCallSource === 'AUTO' && startTimeMs > 0) {
        setActiveCallStartMs(startTimeMs);
      }
    },
    onAutoStop: ({ endTimeMs }) => {
      if (isCallActive && activeCallSource === 'AUTO') {
        finalizeCall(endTimeMs);
      }
    },
  });

  const watchedPortalTabsCount = Number(bridgeInfo?.watchedTabsCount || 0);
  const isExtBridgeConnected = bridgeConnected && bridgeInfo?.source === 'extension';

  // If the user just clicked "Refresh & Connect Now" after installing the extension,
  // automatically prompt them to refresh their portal tab if 0 portal tabs are connected yet.
  useEffect(() => {
    if (!isExtBridgeConnected) return;
    let pending = false;
    try {
      pending = sessionStorage.getItem('propio_post_install_check') === '1';
    } catch {
      pending = false;
    }
    if (!pending) return;
    try {
      sessionStorage.removeItem('propio_post_install_check');
    } catch {
      // Ignore storage errors
    }
    if (watchedPortalTabsCount === 0) {
      setShowPortalRefreshPrompt(true);
    }
  }, [isExtBridgeConnected, watchedPortalTabsCount]);

  const handleCloseBridgeModal = () => {
    setShowBridgeModal(false);
    if (isExtBridgeConnected && watchedPortalTabsCount === 0) {
      try {
        if (sessionStorage.getItem('propio_portal_refresh_prompted') !== '1') {
          sessionStorage.setItem('propio_portal_refresh_prompted', '1');
          setShowPortalRefreshPrompt(true);
        }
      } catch {
        setShowPortalRefreshPrompt(true);
      }
    }
  };

  const handleStartManualCall = (type = 'OPI') => {
    if (isCallActive) return;
    const startMs = verifyingCall
      ? Date.now() - verifyingCall.elapsedSec * 1000
      : Date.now();
    setActiveCallStartMs(startMs);
    setActiveCallType(type);
    setActiveCallSource(verifyingCall ? 'AUTO' : 'MANUAL');
    setIsCallActive(true);
  };

  const handleStopCall = () => {
    forceResetBridgeCall();
    finalizeCall(Date.now());
  };

  const handleDiscardActiveCall = () => {
    forceResetBridgeCall();
    setIsCallActive(false);
    setActiveCallStartMs(null);
    setDurationSeconds(0);
    setCurrentSessionEarnings(0);
    setRecoveredCall(null);
    localStorage.removeItem('propio_active_call_checkpoint_v2');
  };

  const handleSaveRecoveredCall = () => {
    if (!recoveredCall) return;
    const rawSeconds = Math.max(
      1,
      ((recoveredCall.lastSeenMs || Date.now()) - recoveredCall.startTimeMs) / 1000
    );
    const shouldRoundUp = settings.roundUpMinutes !== false;
    const billedSeconds = shouldRoundUp
      ? Math.max(1, Math.ceil(rawSeconds / 60)) * 60
      : rawSeconds;
    const callType = recoveredCall.callType || 'OPI';
    const baseRate = getBaseRate(callType);
    const { earnings, boostedSec, effectiveRate, matchedWindow } = computeCallEarningsWithWindows(
      recoveredCall.startTimeMs,
      recoveredCall.startTimeMs + billedSeconds * 1000,
      baseRate,
      rateWindows,
      todayISO
    );
    const newCall = {
      id: crypto.randomUUID(),
      startTimeMs: recoveredCall.startTimeMs,
      endTimeMs: recoveredCall.lastSeenMs || Date.now(),
      durationSec: billedSeconds,
      rawDurationSec: Math.round(rawSeconds),
      roundedUp: shouldRoundUp,
      type: callType,
      surge: boostedSec > 0,
      surgeWindowId: matchedWindow?.id || null,
      source: 'RECOVERED',
      rate: Number(effectiveRate.toFixed(4)),
      earnings,
    };
    setCallsToday((prev) => [...prev, newCall].sort((a, b) => a.startTimeMs - b.startTimeMs));
    setRecoveredCall(null);
    localStorage.removeItem('propio_active_call_checkpoint_v2');
  };

  const handleDiscardRecoveredCall = () => {
    setRecoveredCall(null);
    localStorage.removeItem('propio_active_call_checkpoint_v2');
  };

  const handleAddMissedCall = ({
    minutes,
    type = 'OPI',
    surge = false,
    surgeRate = null,
    startTimeHHMM = '',
  }) => {
    const mins = Math.max(1, Math.min(600, Math.round(Number(minutes) || 0)));
    const durationSec = mins * 60;
    const nowMs = Date.now();
    let startMs = nowMs - durationSec * 1000;
    if (startTimeHHMM && startTimeHHMM.includes(':')) {
      const parsed = hhmmToDateMs(startTimeHHMM, todayISO);
      if (parsed) startMs = parsed;
    }
    const baseRate = getBaseRate(type);
    const explicitSurge = Number(surgeRate);
    let appliedRate = baseRate;
    let isBoosted = Boolean(surge);
    let matchedId = null;

    if (isBoosted) {
      appliedRate =
        Number.isFinite(explicitSurge) && explicitSurge > 0
          ? explicitSurge
          : Number(activeRateWindowNow?.rate || settings.surgeRate || baseRate);
    } else {
      // Auto-check if the missed call's start time fell inside a saved surge window today
      const autoCheck = computeCallEarningsWithWindows(
        startMs,
        startMs + durationSec * 1000,
        baseRate,
        rateWindows,
        todayISO
      );
      if (autoCheck.boostedSec > 0) {
        isBoosted = true;
        appliedRate = autoCheck.effectiveRate;
        matchedId = autoCheck.matchedWindow?.id || null;
      }
    }

    const earnings = mins * appliedRate;
    const newCall = {
      id: crypto.randomUUID(),
      startTimeMs: startMs,
      endTimeMs: startMs + durationSec * 1000,
      durationSec,
      rawDurationSec: durationSec,
      roundedUp: false,
      type,
      surge: isBoosted,
      surgeWindowId: matchedId,
      source: 'MANUAL',
      rate: Number(appliedRate.toFixed(4)),
      earnings,
    };
    setCallsToday((prev) => [...prev, newCall].sort((a, b) => a.startTimeMs - b.startTimeMs));
  };

  const handleDeleteLoggedCall = (id, dateISO = todayISO) => {
    if (dateISO === todayISO) {
      setCallsToday((prev) => prev.filter((c) => c.id !== id));
      return;
    }
    const existing = Array.isArray(callHistoryByDate[dateISO]) ? callHistoryByDate[dateISO] : [];
    const removed = existing.find((c) => c.id === id);
    if (!removed) return;
    const filtered = existing.filter((c) => c.id !== id);
    setCallHistoryByDate((prev) => {
      const next = { ...prev };
      if (filtered.length > 0) next[dateISO] = filtered;
      else delete next[dateISO];
      localStorage.setItem('propio_call_history_v2', JSON.stringify(next));
      return next;
    });
    setLocalDailyHistory((prevDaily) => {
      const cur = prevDaily[dateISO];
      if (!cur) return prevDaily;
      const nextDaily = {
        ...prevDaily,
        [dateISO]: {
          ...cur,
          earnings: Math.max(0, Number(cur.earnings || 0) - Number(removed.earnings || 0)),
          seconds: Math.max(0, Number(cur.seconds || 0) - Number(removed.durationSec || 0)),
          callsCount: Math.max(0, Number(cur.callsCount || 0) - 1),
        },
      };
      localStorage.setItem('propio_local_daily_v2', JSON.stringify(nextDaily));
      return nextDaily;
    });
  };

  const handleEditLoggedCall = (
    id,
    { minutes, type, surge, surgeRate = null, startTimeHHMM, dateISO = todayISO }
  ) => {
    const mins = Math.max(1, Math.min(600, Math.round(Number(minutes) || 0)));
    const durationSec = mins * 60;
    const baseRate = getBaseRate(type);
    const explicitSurge = Number(surgeRate);
    const appliedRate = surge
      ? Number.isFinite(explicitSurge) && explicitSurge > 0
        ? explicitSurge
        : Number(activeRateWindowNow?.rate || settings.surgeRate || baseRate)
      : baseRate;
    const earnings = mins * appliedRate;

    const patchList = (list) =>
      list
        .map((c) => {
          if (c.id !== id) return c;
          let nextStartMs = c.startTimeMs;
          if (startTimeHHMM && startTimeHHMM.includes(':')) {
            const parsed = hhmmToDateMs(startTimeHHMM, dateISO);
            if (parsed) nextStartMs = parsed;
          }
          return {
            ...c,
            startTimeMs: nextStartMs,
            endTimeMs: nextStartMs + durationSec * 1000,
            durationSec,
            rawDurationSec: durationSec,
            roundedUp: false,
            type,
            surge: Boolean(surge),
            rate: Number(appliedRate.toFixed(4)),
            earnings,
          };
        })
        .sort((a, b) => a.startTimeMs - b.startTimeMs);

    if (dateISO === todayISO) {
      setCallsToday((prev) => patchList(prev));
      return;
    }

    const existing = Array.isArray(callHistoryByDate[dateISO]) ? callHistoryByDate[dateISO] : [];
    const oldCall = existing.find((c) => c.id === id);
    if (!oldCall) return;
    const updated = patchList(existing);
    setCallHistoryByDate((prev) => {
      const next = { ...prev, [dateISO]: updated };
      localStorage.setItem('propio_call_history_v2', JSON.stringify(next));
      return next;
    });
    const deltaEarn = earnings - Number(oldCall.earnings || 0);
    const deltaSec = durationSec - Number(oldCall.durationSec || 0);
    setLocalDailyHistory((prevDaily) => {
      const cur = prevDaily[dateISO] || { earnings: 0, seconds: 0, callsCount: updated.length };
      const nextDaily = {
        ...prevDaily,
        [dateISO]: {
          ...cur,
          earnings: Math.max(0, Number(cur.earnings || 0) + deltaEarn),
          seconds: Math.max(0, Number(cur.seconds || 0) + deltaSec),
          callsCount: updated.length,
        },
      };
      localStorage.setItem('propio_local_daily_v2', JSON.stringify(nextDaily));
      return nextDaily;
    });
  };

  const currentModeKey = settings.payCycleMode === 'monthly' ? 'monthly' : 'biweekly';
  const activeCycleAnchorISO = settings.cycleAnchorISO || DEFAULT_CYCLE_ANCHOR_ISO;

  const { biweeklyPeriod, twoCyclePeriod, current14dStartISO } = useMemo(() => {
    const refDate = parseLocalISO(todayISO) || new Date();
    const bw = getBiweeklyPeriod(refDate, activeCycleAnchorISO);
    const tc = getTwoCyclePeriod(refDate, activeCycleAnchorISO);
    return {
      biweeklyPeriod: bw,
      twoCyclePeriod: tc,
      current14dStartISO: bw.startISO,
    };
  }, [todayISO, activeCycleAnchorISO]);

  const activeCyclePriorAdj = useMemo(() => {
    if (currentModeKey === 'monthly') {
      return (
        Number(cyclePriorAdjMap[twoCyclePeriod.cycle1StartISO] || 0) +
        Number(cyclePriorAdjMap[twoCyclePeriod.cycle2StartISO] || 0)
      );
    }
    return Number(cyclePriorAdjMap[current14dStartISO] || 0);
  }, [currentModeKey, cyclePriorAdjMap, twoCyclePeriod, current14dStartISO]);

  const activePlannedFutureDays = plannedDaysByMode[currentModeKey];

  const handleChangePlannedFutureDays = useCallback(
    (val) => {
      setPlannedDaysByMode((prev) => ({ ...prev, [currentModeKey]: val }));
    },
    [currentModeKey]
  );

  const handleSyncPortalProgress = useCallback(
    ({ cycleTotalDollars, todayHours = 0, todayMinutes = 0 }) => {
      const safeCycleTotal = Math.max(0, Number(cycleTotalDollars) || 0);
      const targetTodaySec = Math.max(
        0,
        Math.round(((Number(todayHours) || 0) * 60 + (Number(todayMinutes) || 0)) * 60)
      );

      const period = currentModeKey === 'monthly' ? twoCyclePeriod : biweeklyPeriod;
      const days = getDaysInRange(period.start, period.end);
      let priorHistorySum = 0;
      for (const d of days) {
        if (d < todayISO) {
          priorHistorySum += Number(localDailyHistory?.[d]?.earnings || 0);
        }
      }

      const rawTrackedSec = completedStatsToday.rawSeconds + durationSeconds;
      const rawTrackedEarnings = completedStatsToday.callEarnings + currentSessionEarnings;

      let todayDollars = 0;
      if (targetTodaySec > 0) {
        if (targetTodaySec === rawTrackedSec && rawTrackedSec > 0) {
          todayDollars = rawTrackedEarnings;
        } else {
          const deltaSec = targetTodaySec - rawTrackedSec;
          const computedToday = Math.max(
            0,
            rawTrackedEarnings + (deltaSec / 60) * settings.opiRate
          );
          todayDollars = Number(Math.min(safeCycleTotal, computedToday).toFixed(2));
        }
      }

      const newManualAdj = Number((todayDollars - rawTrackedEarnings).toFixed(4));
      const newManualSecAdj = Math.round(targetTodaySec - rawTrackedSec);
      const priorCycleDollars = Math.max(0, safeCycleTotal - todayDollars);
      const otherCycleAdj =
        currentModeKey === 'monthly' &&
          current14dStartISO === twoCyclePeriod.cycle2StartISO
          ? Number(cyclePriorAdjMap[twoCyclePeriod.cycle1StartISO] || 0)
          : 0;
      const newPriorAdj = Number(
        (priorCycleDollars - priorHistorySum - otherCycleAdj).toFixed(4)
      );

      setManualAdjustment(newManualAdj);
      setManualSecondsAdj(newManualSecAdj);
      setCyclePriorAdjMap((prev) => ({
        ...prev,
        [current14dStartISO]: newPriorAdj,
      }));
      setIsAutoFitGoal(true);
    },
    [
      currentModeKey,
      twoCyclePeriod,
      biweeklyPeriod,
      todayISO,
      localDailyHistory,
      completedStatsToday.rawSeconds,
      completedStatsToday.callEarnings,
      durationSeconds,
      currentSessionEarnings,
      settings.opiRate,
      current14dStartISO,
      cyclePriorAdjMap,
    ]
  );

  const handleChangeCycleAnchor = useCallback(
    (newAnchorISO) => {
      if (!parseLocalISO(newAnchorISO)) return;
      const refDate = parseLocalISO(todayISO) || new Date();
      const oldStart = getBiweeklyPeriod(refDate, activeCycleAnchorISO).startISO;
      const newStart = getBiweeklyPeriod(refDate, newAnchorISO).startISO;
      if (oldStart !== newStart) {
        setCyclePriorAdjMap((prev) => {
          const oldVal = Number(prev[oldStart] || 0);
          if (oldVal !== 0 && !prev[newStart]) {
            const next = { ...prev, [newStart]: oldVal };
            delete next[oldStart];
            return next;
          }
          return prev;
        });
      }
      const merged = { ...settings, cycleAnchorISO: newAnchorISO };
      setSettings(merged);
      if (user) syncUserPreferences(user, { goals, settings: merged });
    },
    [todayISO, activeCycleAnchorISO, settings, user, goals]
  );

  const handleAddGoal = (goal) => {
    const updated = [...goals, { ...goal, id: crypto.randomUUID() }];
    setGoals(updated);
    if (user) syncUserPreferences(user, { goals: updated, settings });
  };

  const handleDeleteGoal = (id) => {
    const updated = goals.filter((g) => g.id !== id);
    setGoals(updated);
    if (user) syncUserPreferences(user, { goals: updated, settings });
  };

  const handleEditGoal = (id, patch) => {
    const updated = goals.map((g) => (g.id === id ? { ...g, ...patch } : g));
    setGoals(updated);
    if (user) syncUserPreferences(user, { goals: updated, settings });
  };

  const handleReorderGoal = (fromIndex, toIndex) => {
    if (
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= goals.length ||
      toIndex >= goals.length
    ) {
      return;
    }
    const updated = [...goals];
    const [item] = updated.splice(fromIndex, 1);
    updated.splice(toIndex, 0, item);
    setGoals(updated);
    if (user) syncUserPreferences(user, { goals: updated, settings });
  };

  const handleUpdateSettings = (partialOrFull) => {
    const merged = { ...settings, ...partialOrFull };
    setSettings(merged);
    if (user) syncUserPreferences(user, { goals, settings: merged });
  };

  const handleResetToday = () => {
    forceResetBridgeCall();
    setIsCallActive(false);
    setActiveCallStartMs(null);
    setDurationSeconds(0);
    setCurrentSessionEarnings(0);
    setCallsToday([]);
    setManualAdjustment(0);
    setManualSecondsAdj(0);
    setRecoveredCall(null);
    setShiftState({ dateISO: todayISO, accumulatedSec: 0, isOnline: false, segmentStartMs: null });
    localStorage.removeItem('propio_active_call_checkpoint_v2');
  };

  // Localhost-only sample shift loader (stripped from production builds by import.meta.env.DEV)
  const handleToggleDevSample = () => {
    if (!import.meta.env.DEV) return;
    if (callsToday.length > 0) {
      handleResetToday();
      setLocalDailyHistory({});
      setCallHistoryByDate({});
      setGoals([]);
      setCyclePriorAdjMap({});
      localStorage.removeItem('propio_local_daily_v2');
      localStorage.removeItem('propio_call_history_v2');
      localStorage.removeItem('propio_goals');
      localStorage.removeItem('propio_cycle_prior_adj_v2');
      return;
    }
    const baseDate = parseLocalISO(todayISO) || new Date();
    const mk = (h, m, mins, type, surge) => {
      const startMs = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate(), h, m, 0).getTime();
      const rate = surge ? 0.14 : 0.11;
      const billedSec = mins * 60;
      const rawSec = Math.max(30, billedSec - 24);
      return {
        id: crypto.randomUUID(),
        startTimeMs: startMs,
        endTimeMs: startMs + rawSec * 1000,
        durationSec: billedSec,
        rawDurationSec: rawSec,
        roundedUp: true,
        type,
        surge,
        source: 'AUTO',
        rate,
        earnings: mins * rate,
      };
    };
    const sampleToday = [
      mk(9, 12, 42, 'OPI', false),
      mk(10, 4, 18, 'VRI', false),
      mk(10, 31, 26, 'OPI', false),
      mk(11, 15, 14, 'VRI', false),
      mk(13, 5, 24, 'OPI', true),
      mk(13, 36, 16, 'VRI', true),
      mk(14, 18, 22, 'OPI', false),
      mk(14, 52, 9, 'OPI', false),
      mk(15, 10, 19, 'VRI', false),
    ];
    // Seed 9 past days in current cycle for rich 14-day bar chart
    const pastHistory = {};
    const sampleDailyDollars = [58.4, 44.2, 62.1, 35.8, 0, 51.6, 48.9, 64.5, 41.2];
    sampleDailyDollars.forEach((amt, idx) => {
      const d = new Date(baseDate.getTime() - (idx + 1) * 24 * 60 * 60 * 1000);
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      if (amt > 0) {
        pastHistory[iso] = {
          earnings: amt,
          seconds: Math.round((amt / 0.11) * 60),
          callsCount: Math.max(6, Math.round(amt / 3.5)),
        };
      }
    });
    setLocalDailyHistory(pastHistory);
    setCallsToday(sampleToday);
    setGoals([
      { id: 'sample-1', name: 'Rent & Bills', cost: 280, category: 'bills' },
      { id: 'sample-2', name: 'Savings Fund', cost: 180, category: 'savings' },
      { id: 'sample-3', name: 'Noise-Canceling Headset', cost: 90, category: 'personal' },
    ]);
    setShiftState({
      dateISO: todayISO,
      accumulatedSec: 5 * 3600 + 25 * 60,
      isOnline: true,
      segmentStartMs: Date.now() - 4 * 60 * 1000,
    });
    setShiftNowMs(Date.now());
  };

  const handleResetProjection = useCallback(() => {
    handleChangePlannedFutureDays(null);
    setSimHoursPerDay(null);
    setIncludeRestOfToday(true);
    setIsAutoFitGoal(false);
  }, [handleChangePlannedFutureDays]);

  const handleEnableAutoFit = useCallback(() => {
    setIsAutoFitGoal(true);
  }, []);

  const handleManualSimHours = useCallback((val) => {
    setIsAutoFitGoal(false);
    setSimHoursPerDay(val);
  }, []);

  const applySurgeWindowRetroactively = useCallback(
    (savedWin) => {
      if (!savedWin || !savedWin.dateISO) return { changedCount: 0, deltaDollars: 0 };
      const targetDate = savedWin.dateISO;
      if (targetDate === todayISO) {
        const res = applyWindowToCalls(callsToday, todayISO, savedWin, getBaseRate);
        if (res.changedCount > 0) {
          setCallsToday(res.updatedCalls);
        }
        return { changedCount: res.changedCount, deltaDollars: res.deltaDollars };
      }

      const dayCalls = Array.isArray(callHistoryByDate[targetDate])
        ? callHistoryByDate[targetDate]
        : [];
      if (!dayCalls.length) return { changedCount: 0, deltaDollars: 0 };
      const res = applyWindowToCalls(dayCalls, targetDate, savedWin, getBaseRate);
      if (res.changedCount === 0) return { changedCount: 0, deltaDollars: 0 };

      setCallHistoryByDate((prev) => {
        const next = { ...prev, [targetDate]: res.updatedCalls };
        localStorage.setItem('propio_call_history_v2', JSON.stringify(next));
        return next;
      });
      if (Math.abs(res.deltaDollars) > 0.0001) {
        setLocalDailyHistory((prevDaily) => {
          const cur = prevDaily[targetDate] || {
            earnings:
              res.updatedCalls.reduce((s, c) => s + Number(c.earnings || 0), 0) - res.deltaDollars,
            seconds: res.updatedCalls.reduce((s, c) => s + Number(c.durationSec || 0), 0),
            callsCount: res.updatedCalls.length,
          };
          const nextDaily = {
            ...prevDaily,
            [targetDate]: {
              ...cur,
              earnings: Math.max(0, Number(cur.earnings || 0) + res.deltaDollars),
            },
          };
          localStorage.setItem('propio_local_daily_v2', JSON.stringify(nextDaily));
          return nextDaily;
        });
      }
      return { changedCount: res.changedCount, deltaDollars: res.deltaDollars };
    },
    [todayISO, callsToday, callHistoryByDate, getBaseRate]
  );

  const handleSaveRateWindow = useCallback(
    ({
      id = null,
      dateISO = todayISO,
      startTime,
      endTime,
      sourceZone = 'local',
      sourceStartTime,
      sourceEndTime,
      rate,
      rule = 'start',
      applyToExistingCalls = true,
    }) => {
      const safeRate = Math.max(0.01, Number(rate) || settings.surgeRate || settings.opiRate);
      const savedWin = {
        id: id || crypto.randomUUID(),
        dateISO: dateISO || todayISO,
        startTime,
        endTime,
        sourceZone: sourceZone || 'local',
        sourceStartTime: sourceStartTime || startTime,
        sourceEndTime: sourceEndTime || endTime,
        rate: safeRate,
        rule: rule === 'split' ? 'split' : 'start',
      };

      setRateWindows((prev) => {
        const exists = prev.some((w) => w.id === savedWin.id);
        const updated = exists
          ? prev.map((w) => (w.id === savedWin.id ? savedWin : w))
          : [...prev, savedWin];
        // Sort newest date first, earliest start time first within a date
        return updated
          .sort((a, b) =>
            a.dateISO !== b.dateISO
              ? b.dateISO.localeCompare(a.dateISO)
              : a.startTime.localeCompare(b.startTime)
          )
          .slice(0, 60);
      });

      // Remember this surge rate as the default for quick edits / next slots
      if (safeRate !== settings.surgeRate) {
        setSettings((prev) => ({ ...prev, surgeRate: safeRate }));
      }

      if (applyToExistingCalls) {
        applySurgeWindowRetroactively(savedWin);
      }

      setClockMs(Date.now());
    },
    [todayISO, settings.surgeRate, settings.opiRate, applySurgeWindowRetroactively]
  );

  const handleExtendRateWindow = useCallback((windowId, extraMins) => {
    setRateWindows((prev) =>
      prev.map((w) => {
        if (w.id !== windowId) return w;
        return {
          ...w,
          endTime: addMinutesToHHMM(w.endTime, extraMins),
          sourceEndTime: addMinutesToHHMM(w.sourceEndTime || w.endTime, extraMins),
        };
      })
    );
    setClockMs(Date.now());
  }, []);

  const handleDeleteRateWindow = useCallback(
    (windowId, revertCalls = false) => {
      const deletedWin = rateWindows.find((w) => w.id === windowId) || null;
      const remaining = rateWindows.filter((w) => w.id !== windowId);
      setRateWindows(remaining);

      if (revertCalls && deletedWin) {
        const targetDate = deletedWin.dateISO;
        if (targetDate === todayISO) {
          const res = revertCallsForDeletedWindow(
            callsToday,
            todayISO,
            deletedWin,
            remaining,
            getBaseRate
          );
          if (res.changedCount > 0) setCallsToday(res.updatedCalls);
        } else {
          const dayCalls = Array.isArray(callHistoryByDate[targetDate])
            ? callHistoryByDate[targetDate]
            : [];
          if (dayCalls.length) {
            const res = revertCallsForDeletedWindow(
              dayCalls,
              targetDate,
              deletedWin,
              remaining,
              getBaseRate
            );
            if (res.changedCount > 0) {
              setCallHistoryByDate((prev) => {
                const next = { ...prev, [targetDate]: res.updatedCalls };
                localStorage.setItem('propio_call_history_v2', JSON.stringify(next));
                return next;
              });
              if (Math.abs(res.deltaDollars) > 0.0001) {
                setLocalDailyHistory((prevDaily) => {
                  const cur = prevDaily[targetDate];
                  if (!cur) return prevDaily;
                  const nextDaily = {
                    ...prevDaily,
                    [targetDate]: {
                      ...cur,
                      earnings: Math.max(0, Number(cur.earnings || 0) + res.deltaDollars),
                    },
                  };
                  localStorage.setItem('propio_local_daily_v2', JSON.stringify(nextDaily));
                  return nextDaily;
                });
              }
            }
          }
        }
      }
      setClockMs(Date.now());
    },
    [rateWindows, todayISO, callsToday, callHistoryByDate, getBaseRate]
  );

  const handleSetCycleGoal = useCallback(
    (newGoalAmount) => {
      const safeVal = Math.max(10, Math.round(Number(newGoalAmount) || 0));
      if (currentModeKey === 'monthly') {
        handleUpdateSettings({ monthlyGoal: safeVal });
      } else {
        handleUpdateSettings({ biweeklyGoal: safeVal });
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [currentModeKey, settings, goals, user]
  );

  const handleGoogleSignIn = async () => {
    setAuthBannerError(null);
    const { error } = await signInWithGoogle();
    if (error) setAuthBannerError(error);
  };

  const handleSignOut = async () => {
    cloudHydratedRef.current = false;
    await logOutUser();
  };

  const handleSaveAlias = async (rawAlias) => {
    if (!user) return;
    const saved = await updateUserAlias(user, myFriendCode, rawAlias);
    if (saved) setUserAlias(saved);
  };

  const handleChangeBackupFrequency = async (freq) => {
    setBackupFrequency(freq);
    localStorage.setItem('propio_backup_freq_v2', freq);
    if (user) {
      try {
        await updateBackupFrequency(user, freq);
      } catch (err) {
        console.error('Could not save backup frequency:', err);
      }
    }
  };

  const handleRestoreFromCloud = async () => {
    if (!user) return false;
    const snap = await fetchFullCloudBackup(user);
    if (!snap) return false;
    const ok = applyBackupPayload(snap);
    if (ok) {
      setCloudBackupMeta(extractBackupMeta(snap));
    }
    return ok;
  };

  const handleDownloadLocalBackup = () => {
    const payload = {
      version: 2,
      savedAtMs: Date.now(),
      settings,
      goals,
      localDailyHistory: {
        ...(localDailyHistory || {}),
        [todayISO]: {
          earnings: completedStatsToday.earnings,
          seconds: completedStatsToday.seconds,
          opiSeconds: completedStatsToday.opiSeconds,
          vriSeconds: completedStatsToday.vriSeconds,
          callsCount: completedStatsToday.callsCount,
        },
      },
      callHistoryByDate,
      cyclePriorAdjMap,
      plannedDaysByMode,
      manualAdjustment,
      manualSecondsAdj,
      activeDateISO: todayISO,
      callsToday,
      rateWindows,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `interpreter-tracker-backup-${todayISO}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportLocalBackup = (parsed) => {
    return applyBackupPayload(parsed);
  };

  const handleClearOldHistory = () => {
    const todayOnlyDaily = {
      [todayISO]: {
        earnings: completedStatsToday.earnings,
        seconds: completedStatsToday.seconds,
        opiSeconds: completedStatsToday.opiSeconds,
        vriSeconds: completedStatsToday.vriSeconds,
        callsCount: completedStatsToday.callsCount,
      },
    };
    const todayOnlyCalls = callsToday.length > 0 ? { [todayISO]: callsToday } : {};
    setLocalDailyHistory(todayOnlyDaily);
    setCallHistoryByDate(todayOnlyCalls);
    localStorage.setItem('propio_local_daily_v2', JSON.stringify(todayOnlyDaily));
    localStorage.setItem('propio_call_history_v2', JSON.stringify(todayOnlyCalls));
  };

  const totalEarnedToday = completedStatsToday.earnings + currentSessionEarnings;
  const totalSecondsToday = completedStatsToday.seconds + durationSeconds;

  const effectivePaycheckGoal = Number(
    currentModeKey === 'monthly'
      ? settings.monthlyGoal ?? 1200
      : settings.biweeklyGoal ?? 600
  );

  // Live online shift seconds (always >= totalSecondsToday once started or calls logged)
  const rawShiftSeconds =
    shiftState.dateISO === todayISO
      ? shiftState.accumulatedSec +
      (shiftState.isOnline && shiftState.segmentStartMs
        ? Math.max(0, (shiftNowMs - shiftState.segmentStartMs) / 1000)
        : 0)
      : 0;
  const onlineShiftSeconds = Math.max(
    rawShiftSeconds,
    shiftState.isOnline || rawShiftSeconds > 0 ? totalSecondsToday : 0
  );

  // Waiting time since last completed call (while clocked in & idle)
  const lastCallEndMsToday = useMemo(() => {
    if (!callsToday.length) return 0;
    return callsToday.reduce(
      (maxMs, c) => Math.max(maxMs, Number(c.endTimeMs || (c.startTimeMs || 0) + (c.durationSec || 0) * 1000)),
      0
    );
  }, [callsToday]);

  const waitingSeconds = useMemo(() => {
    if (!shiftState.isOnline || isCallActive || shiftState.dateISO !== todayISO) return 0;
    const anchor = Math.max(lastCallEndMsToday, Number(shiftState.segmentStartMs || 0));
    if (!anchor) return 0;
    return Math.max(0, Math.floor((shiftNowMs - anchor) / 1000));
  }, [shiftState.isOnline, shiftState.dateISO, shiftState.segmentStartMs, isCallActive, lastCallEndMsToday, shiftNowMs, todayISO]);

  // Trim forgotten idle waiting time and pause shift cleanly
  const handleTrimIdleAndPause = useCallback(
    (trimSec = waitingSeconds) => {
      const now = Date.now();
      setShiftNowMs(now);
      setIdlePromptSnoozedUntilMs(0);
      setShiftState((prev) => {
        const sameDay = prev.dateISO === todayISO;
        const baseAcc = sameDay ? prev.accumulatedSec : 0;
        const liveDelta =
          sameDay && prev.isOnline && prev.segmentStartMs
            ? Math.max(0, (now - prev.segmentStartMs) / 1000)
            : 0;
        const trimmed = Math.max(
          Math.round(totalSecondsToday),
          Math.max(0, Math.round(baseAcc + liveDelta - Math.max(0, trimSec)))
        );
        return {
          dateISO: todayISO,
          accumulatedSec: trimmed,
          isOnline: false,
          segmentStartMs: null,
        };
      });
    },
    [todayISO, totalSecondsToday, waitingSeconds]
  );

  // Trim forgotten idle waiting time and STAY Online starting fresh from 0m right now
  const handleTrimIdleAndKeepOnline = useCallback(
    (trimSec = waitingSeconds) => {
      const now = Date.now();
      setShiftNowMs(now);
      setIdlePromptSnoozedUntilMs(0);
      setAutoPauseNotice(null);
      setShiftState((prev) => {
        const sameDay = prev.dateISO === todayISO;
        const baseAcc = sameDay ? prev.accumulatedSec : 0;
        const liveDelta =
          sameDay && prev.isOnline && prev.segmentStartMs
            ? Math.max(0, (now - prev.segmentStartMs) / 1000)
            : 0;
        const trimmed = Math.max(
          Math.round(totalSecondsToday),
          Math.max(0, Math.round(baseAcc + liveDelta - Math.max(0, trimSec)))
        );
        return {
          dateISO: todayISO,
          accumulatedSec: trimmed,
          isOnline: true,
          segmentStartMs: now,
        };
      });
    },
    [todayISO, totalSecondsToday, waitingSeconds]
  );

  const handleSnoozeIdlePrompt = useCallback(() => {
    setIdlePromptSnoozedUntilMs(Date.now() + 30 * 60 * 1000);
  }, []);

  // Safeguard 1: Auto-pause online shift if Edge Auto-Sensor detects portal tab closed for > 2 min
  useEffect(() => {
    if (!shiftState.isOnline || isCallActive || !isExtBridgeConnected) {
      portalClosedSinceRef.current = null;
      return;
    }
    if (watchedPortalTabsCount > 0) {
      hadPortalTabDuringShiftRef.current = true;
      portalClosedSinceRef.current = null;
      return;
    }
    if (!hadPortalTabDuringShiftRef.current) return;

    const now = shiftNowMs;
    if (!portalClosedSinceRef.current) {
      portalClosedSinceRef.current = now;
      return;
    }
    if (now - portalClosedSinceRef.current >= 2 * 60 * 1000) {
      const deadSec = Math.round((now - portalClosedSinceRef.current) / 1000);
      portalClosedSinceRef.current = null;
      hadPortalTabDuringShiftRef.current = false;
      handleTrimIdleAndPause(deadSec);
      setAutoPauseNotice(t.autoPausedPortal);
    }
  }, [
    shiftState.isOnline,
    isCallActive,
    isExtBridgeConnected,
    watchedPortalTabsCount,
    shiftNowMs,
    handleTrimIdleAndPause,
    t.autoPausedPortal,
  ]);

  const showIdleRollbackPrompt =
    shiftState.isOnline &&
    shiftState.dateISO === todayISO &&
    !isCallActive &&
    waitingSeconds >= 15 * 60 &&
    shiftNowMs >= idlePromptSnoozedUntilMs;

  // Live call surge calculation (locked onto matching window even after that window ends!)
  const activeCallSurgeCalc = useMemo(() => {
    const base = getBaseRate(activeCallType);
    if (!isCallActive || !activeCallStartMs) {
      return { earnings: 0, boostedSec: 0, effectiveRate: base, matchedWindow: null };
    }
    return computeCallEarningsWithWindows(
      activeCallStartMs,
      Math.max(activeCallStartMs, clockMs || shiftNowMs),
      base,
      rateWindows,
      todayISO
    );
  }, [isCallActive, activeCallStartMs, activeCallType, getBaseRate, clockMs, shiftNowMs, rateWindows, todayISO]);

  // Compute today's surge bonus separately (for portal reconciliation & Floating Buddy)
  const todaySurgeBonusDollars = useMemo(() => {
    let bonus = 0;
    callsToday.forEach((c) => {
      if (c.surge) {
        const base = getBaseRate(c.type || 'OPI');
        const diff = Math.max(0, Number(c.rate || base) - base);
        bonus += (Number(c.durationSec || 0) / 60) * diff;
      }
    });
    if (isCallActive && activeCallSurgeCalc.boostedSec > 0) {
      const base = getBaseRate(activeCallType);
      const baseOnly = (durationSeconds / 60) * base;
      bonus += Math.max(0, activeCallSurgeCalc.earnings - baseOnly);
    }
    return bonus;
  }, [callsToday, getBaseRate, isCallActive, activeCallSurgeCalc, activeCallType, durationSeconds]);

  // Single source of truth for Paycheck Goal & Pace Simulator (shared with Floating Buddy)
  const payPeriodSnap = useMemo(() => {
    const mergedHistory = {
      ...(localDailyHistory || {}),
      [todayISO]: {
        earnings: totalEarnedToday,
        seconds: totalSecondsToday,
        shiftSeconds: Math.round(onlineShiftSeconds),
        callsCount: callsToday.length,
      },
    };
    return computePayPeriodSnapshot({
      cycleMode: currentModeKey,
      cycleAnchorISO: activeCycleAnchorISO,
      todayISO,
      mergedHistory,
      paycheckGoal: effectivePaycheckGoal,
      effectiveRatePerMin: getEffectiveRate(activeCallType),
      opiRate: settings.opiRate,
      dailyHoursGoal: settings.shiftTargetHours || 8,
      priorCycleAdj: activeCyclePriorAdj,
      plannedFutureDays: activePlannedFutureDays,
      includeRestOfToday,
      simHoursPerDay,
      isAutoFitGoal,
      goals,
      paydayLagDays: settings.paydayLagDays ?? 5,
      locale: t.locale,
    });
  }, [
    localDailyHistory,
    todayISO,
    totalEarnedToday,
    totalSecondsToday,
    onlineShiftSeconds,
    callsToday.length,
    currentModeKey,
    activeCycleAnchorISO,
    effectivePaycheckGoal,
    getEffectiveRate,
    activeCallType,
    settings.opiRate,
    settings.shiftTargetHours,
    settings.paydayLagDays,
    activeCyclePriorAdj,
    activePlannedFutureDays,
    includeRestOfToday,
    simHoursPerDay,
    isAutoFitGoal,
    goals,
    t.locale,
  ]);

  const activeTodayTargetHours =
    payPeriodSnap.activeSimHours || Math.max(1, Number(settings.shiftTargetHours || 8));
  const dailyGoalDollars = Number((activeTodayTargetHours * 60 * settings.opiRate).toFixed(2));
  const isActiveCallBoosted = activeCallSurgeCalc.boostedSec > 0;
  const activeCallEffectiveRate = activeCallSurgeCalc.effectiveRate;
  const activeCallMatchedWindow = activeCallSurgeCalc.matchedWindow;
  const hasCustomProjection =
    activePlannedFutureDays !== null ||
    simHoursPerDay !== null ||
    !includeRestOfToday ||
    isAutoFitGoal;

  const accountStats = useMemo(() => {
    const merged = {
      ...(localDailyHistory || {}),
      [todayISO]: {
        earnings: totalEarnedToday,
        seconds: totalSecondsToday,
        callsCount: callsToday.length,
      },
    };
    let daysWorked = 0;
    let totalSeconds = 0;
    let totalEarnings = 0;
    let totalCalls = 0;
    Object.values(merged).forEach((d) => {
      const sec = Number(d?.seconds) || 0;
      const earn = Number(d?.earnings) || 0;
      const cnt = Number(d?.callsCount) || 0;
      if (sec > 0 || earn > 0) daysWorked += 1;
      totalSeconds += sec;
      totalEarnings += earn;
      totalCalls += cnt;
    });
    return { daysWorked, totalSeconds, totalEarnings, totalCalls };
  }, [localDailyHistory, todayISO, totalEarnedToday, totalSecondsToday, callsToday.length]);

  useEffect(() => {
    if (settings.showMoneyInTabTitle) {
      const prefix = isCallActive ? '● ' : '';
      document.title = `${prefix}$${totalEarnedToday.toFixed(2)} · Interpreter Tracker`;
    } else {
      document.title = 'Interpreter Tracker';
    }
  }, [settings.showMoneyInTabTitle, isCallActive, totalEarnedToday]);

  const buddy = useFloatingBuddy();

  return (
    <div>
      {/* TOPBAR */}
      <header className="topbar">
        <div className="brand-group">
          <div className="brand-logo">
            <AudioLines size={16} />
          </div>
          <h1 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 700, letterSpacing: '-0.02em' }}>
            Interpreter Tracker
          </h1>
        </div>

        <div className="topbar-actions">
          {import.meta.env.DEV && (
            <button
              type="button"
              onClick={handleToggleDevSample}
              className="ghost-action font-mono"
              style={{
                padding: '0.35rem 0.58rem',
                fontSize: '0.72rem',
                color: callsToday.length > 0 ? '#fca5a5' : '#4ade80',
                borderColor: callsToday.length > 0 ? 'rgba(239, 68, 68, 0.35)' : 'rgba(74, 222, 128, 0.4)',
              }}
              title="Local dev preview only (not in production)"
            >
              {callsToday.length > 0 ? 'Clear Sample' : 'Load Sample Shift'}
            </button>
          )}

          <button
            type="button"
            onClick={() => setLang((l) => (l === 'en' ? 'es' : 'en'))}
            className="ghost-action font-mono"
            style={{ padding: '0.35rem 0.55rem', fontSize: '0.73rem' }}
            title="Switch interface language (English / Español)"
          >
            {lang === 'es' ? 'ES' : 'EN'}
          </button>

          <button
            type="button"
            onClick={() => setShowHelpModal(true)}
            className="ghost-action"
            style={{ padding: '0.35rem 0.62rem', fontSize: '0.78rem' }}
            title="Quick Tour, FAQ & Report a Bug"
          >
            <HelpCircle size={14} color="#38bdf8" />
            {t.help}
          </button>

          <div
            style={{
              width: 1,
              height: 18,
              background: 'var(--border-subtle)',
              margin: '0 0.15rem',
            }}
          />

          {user ? (
            <button
              type="button"
              onClick={() => setShowAccountModal(true)}
              className="ghost-action"
              style={{ padding: '0.28rem 0.55rem 0.28rem 0.32rem', gap: '0.42rem' }}
              title={`Profile & Cloud Backup (${user.email || userAlias})`}
            >
              <div
                className="avatar-circle"
                style={{ width: 22, height: 22, backgroundColor: '#22c55e', fontSize: '0.65rem' }}
              >
                {user.photoURL ? (
                  <img src={user.photoURL} alt="" referrerPolicy="no-referrer" />
                ) : (
                  (userAlias || user.displayName || 'U')[0].toUpperCase()
                )}
              </div>
              <span
                style={{
                  maxWidth: '92px',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  fontSize: '0.76rem',
                }}
              >
                {userAlias || user.displayName?.split(' ')[0] || 'Account'}
              </span>
              <CloudCheck
                size={13}
                color={cloudSyncedPulse || lastBackupAtMs ? '#4ade80' : '#94a3b8'}
              />
              <ChevronDown size={12} color="#94a3b8" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setShowAccountModal(true)}
              className="ghost-action"
              style={{ color: 'var(--text-primary)' }}
              title="Back up your history and goals to Google Cloud"
            >
              <Cloud size={14} color="#38bdf8" /> {t.cloudBackup}
            </button>
          )}
        </div>
      </header>

      {!isEdgeBrowser && !bridgeConnected && !dismissedEdgeNotice && (
        <div
          style={{
            padding: '0.62rem 0.9rem',
            borderRadius: '10px',
            background: 'rgba(245, 158, 11, 0.1)',
            border: '1px solid rgba(245, 158, 11, 0.34)',
            color: '#fde68a',
            fontSize: '0.79rem',
            marginBottom: '1rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '0.65rem',
            flexWrap: 'wrap',
          }}
        >
          <span>
            <strong>Best in Microsoft Edge:</strong> Open this tracker in Edge for 1-click Auto-Sensor setup (or use manual .zip install).
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(window.location.origin);
                  setCopiedEdgeLink(true);
                  setTimeout(() => setCopiedEdgeLink(false), 2000);
                } catch {
                  // ignore
                }
              }}
              className="ghost-action"
              style={{ fontSize: '0.72rem', padding: '0.25rem 0.58rem', color: '#fef3c7', borderColor: 'rgba(251, 191, 36, 0.4)' }}
            >
              {copiedEdgeLink ? 'Copied!' : 'Copy Link'}
            </button>
            <button
              type="button"
              onClick={() => setShowBridgeModal(true)}
              className="ghost-action"
              style={{ fontSize: '0.72rem', padding: '0.25rem 0.58rem', color: '#fef3c7', borderColor: 'rgba(251, 191, 36, 0.4)' }}
            >
              Install Guide
            </button>
            <button
              type="button"
              onClick={() => {
                setDismissedEdgeNotice(true);
                try {
                  sessionStorage.setItem('propio_edge_notice_dismissed', '1');
                } catch {
                  // ignore
                }
              }}
              style={{ background: 'none', border: 'none', color: '#fde68a', cursor: 'pointer', padding: '0.15rem' }}
              aria-label="Dismiss Edge notice"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {showIdleRollbackPrompt && (
        <div
          style={{
            padding: '0.72rem 0.95rem',
            borderRadius: '10px',
            background: 'rgba(245, 158, 11, 0.12)',
            border: '1px solid rgba(245, 158, 11, 0.38)',
            color: '#fde68a',
            fontSize: '0.81rem',
            marginBottom: '1rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '0.75rem',
            flexWrap: 'wrap',
          }}
        >
          <span>
            <strong>{t.didYouTakeBreak}</strong> {Math.round(waitingSeconds / 60)}m {t.idleSinceLast}
          </span>
          <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => handleTrimIdleAndKeepOnline(waitingSeconds)}
              className="btn btn-primary"
              style={{ padding: '0.32rem 0.72rem', fontSize: '0.75rem', background: '#22c55e', color: '#0b0e14' }}
            >
              {t.eraseIdlePrefix} -{Math.round(waitingSeconds / 60)}m · {t.backNow}
            </button>
            <button
              type="button"
              onClick={() => handleTrimIdleAndPause(waitingSeconds)}
              className="btn btn-primary"
              style={{ padding: '0.32rem 0.72rem', fontSize: '0.75rem', background: '#f59e0b', color: '#0b0e14' }}
            >
              {t.eraseIdlePrefix} -{Math.round(waitingSeconds / 60)}m · {t.pauseShort}
            </button>
            <button
              type="button"
              onClick={handleSnoozeIdlePrompt}
              className="ghost-action"
              style={{ padding: '0.3rem 0.65rem', fontSize: '0.75rem', color: '#fef3c7', borderColor: 'rgba(251, 191, 36, 0.45)' }}
            >
              {t.slowQueue}
            </button>
          </div>
        </div>
      )}

      {autoPauseNotice && (
        <div
          style={{
            padding: '0.68rem 0.95rem',
            borderRadius: '10px',
            background: 'rgba(56, 189, 248, 0.11)',
            border: '1px solid rgba(56, 189, 248, 0.34)',
            color: '#bae6fd',
            fontSize: '0.8rem',
            marginBottom: '1rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '0.5rem',
          }}
        >
          <span>{autoPauseNotice}</span>
          <button
            type="button"
            onClick={() => setAutoPauseNotice(null)}
            style={{ background: 'none', border: 'none', color: '#bae6fd', cursor: 'pointer' }}
          >
            ✕
          </button>
        </div>
      )}

      {recoveredCall && !isCallActive && (
        <div
          style={{
            padding: '0.72rem 0.95rem',
            borderRadius: '10px',
            background: 'rgba(56, 189, 248, 0.12)',
            border: '1px solid rgba(56, 189, 248, 0.38)',
            color: '#e0f2fe',
            fontSize: '0.82rem',
            marginBottom: '1rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '0.75rem',
            flexWrap: 'wrap',
          }}
        >
          <span>
            <strong>Recovered interrupted call:</strong>{' '}
            {Math.max(
              1,
              Math.round(((recoveredCall.lastSeenMs || Date.now()) - recoveredCall.startTimeMs) / 60000)
            )}
            m ({recoveredCall.callType || 'OPI'}) started at{' '}
            {new Date(recoveredCall.startTimeMs).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            })}
          </span>
          <div style={{ display: 'flex', gap: '0.45rem' }}>
            <button
              type="button"
              onClick={handleSaveRecoveredCall}
              className="btn btn-primary"
              style={{ padding: '0.32rem 0.72rem', fontSize: '0.76rem' }}
            >
              Save Call
            </button>
            <button
              type="button"
              onClick={handleDiscardRecoveredCall}
              className="ghost-action"
              style={{ padding: '0.3rem 0.65rem', fontSize: '0.76rem' }}
            >
              Discard
            </button>
          </div>
        </div>
      )}

      {restoreBanner && (
        <div
          style={{
            padding: '0.7rem 0.95rem',
            borderRadius: '10px',
            background: 'rgba(34, 197, 94, 0.12)',
            border: '1px solid rgba(34, 197, 94, 0.35)',
            color: '#86efac',
            fontSize: '0.82rem',
            marginBottom: '1rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '0.5rem',
          }}
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            <CheckCircle2 size={15} /> {restoreBanner}
          </span>
          <button
            type="button"
            onClick={() => setRestoreBanner(null)}
            style={{ background: 'none', border: 'none', color: '#86efac', cursor: 'pointer' }}
          >
            ✕
          </button>
        </div>
      )}

      {authBannerError && (
        <div
          style={{
            padding: '0.7rem 0.95rem',
            borderRadius: '10px',
            background: 'rgba(239, 68, 68, 0.12)',
            border: '1px solid rgba(239, 68, 68, 0.35)',
            color: '#fca5a5',
            fontSize: '0.82rem',
            marginBottom: '1rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '0.5rem',
          }}
        >
          <span>{authBannerError}</span>
          <button
            onClick={() => setAuthBannerError(null)}
            style={{ background: 'none', border: 'none', color: '#fca5a5', cursor: 'pointer' }}
          >
            ✕
          </button>
        </div>
      )}

      <PaycheckCommandView
        todayISO={todayISO}
        lang={lang}
        totalEarnedToday={totalEarnedToday}
        totalSecondsToday={totalSecondsToday}
        todaySurgeBonusDollars={todaySurgeBonusDollars}
        onlineShiftSeconds={onlineShiftSeconds}
        isShiftOnline={shiftState.isOnline && shiftState.dateISO === todayISO}
        waitingSeconds={waitingSeconds}
        nowMs={shiftNowMs}
        onToggleShiftOnline={handleToggleShiftOnline}
        onAdjustShiftSeconds={handleAdjustShiftSeconds}
        onSetExactShiftSeconds={handleSetExactShiftSeconds}
        onResetShiftOnly={handleResetShiftOnly}
        onTrimIdleKeepOnline={handleTrimIdleAndKeepOnline}
        onTrimIdleAndPause={handleTrimIdleAndPause}
        localDailyHistory={localDailyHistory}
        payPeriodSnap={payPeriodSnap}
        callsToday={callsToday}
        callHistoryByDate={callHistoryByDate}
        isCallActive={isCallActive}
        activeCallType={activeCallType}
        isActiveCallBoosted={isActiveCallBoosted}
        activeCallEffectiveRate={activeCallEffectiveRate}
        activeCallMatchedWindow={activeCallMatchedWindow}
        rateWindows={rateWindows}
        clockMs={clockMs}
        onSaveRateWindow={handleSaveRateWindow}
        onApplyRateWindow={applySurgeWindowRetroactively}
        onExtendRateWindow={handleExtendRateWindow}
        onDeleteRateWindow={handleDeleteRateWindow}
        currentSessionEarnings={currentSessionEarnings}
        durationSeconds={durationSeconds}
        settings={settings}
        onUpdateSettings={handleUpdateSettings}
        onChangeCycleAnchor={handleChangeCycleAnchor}
        onSetCycleGoal={handleSetCycleGoal}
        onSyncPortalProgress={handleSyncPortalProgress}
        goals={goals}
        verifyingCall={verifyingCall}
        bridgeConnected={bridgeConnected}
        isAutoArmed={isAutoArmed}
        isBuddyOpen={buddy.isBuddyOpen}
        onOpenBuddy={buddy.openBuddy}
        onOpenAutoModal={() => setShowBridgeModal(true)}
        onOpenSettings={() => setShowSettingsModal(true)}
        onStartManualCall={handleStartManualCall}
        onSwitchActiveCallType={setActiveCallType}
        onStopCall={handleStopCall}
        onDiscardActiveCall={handleDiscardActiveCall}
        onAddMissedCall={handleAddMissedCall}
        onEditLoggedCall={handleEditLoggedCall}
        onDeleteLoggedCall={handleDeleteLoggedCall}
        onAddGoal={handleAddGoal}
        onEditGoal={handleEditGoal}
        onReorderGoal={handleReorderGoal}
        onDeleteGoal={handleDeleteGoal}
        simHoursPerDay={simHoursPerDay}
        isAutoFitGoal={isAutoFitGoal}
        includeRestOfToday={includeRestOfToday}
        hasCustomProjection={hasCustomProjection}
        onChangePlannedFutureDays={handleChangePlannedFutureDays}
        onToggleIncludeRestOfToday={setIncludeRestOfToday}
        onChangeSimHours={handleManualSimHours}
        onEnableAutoFit={handleEnableAutoFit}
        onResetProjection={handleResetProjection}
      />

      {showBridgeModal && (
        <BridgeSetupModal
          bridgeConnected={bridgeConnected}
          bridgeInfo={bridgeInfo}
          isAutoArmed={isAutoArmed}
          onToggleAutoArmed={() => setIsAutoArmed((a) => !a)}
          onClose={handleCloseBridgeModal}
        />
      )}

      {showPortalRefreshPrompt && (
        <div className="modal-overlay" onClick={() => setShowPortalRefreshPrompt(false)}>
          <div
            className="modal-content card"
            style={{ maxWidth: '420px' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex-between" style={{ marginBottom: '0.65rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                {watchedPortalTabsCount > 0 ? (
                  <CheckCircle2 size={20} color="#4ade80" />
                ) : (
                  <RefreshCw size={18} color="#38bdf8" />
                )}
                <h3 style={{ margin: 0, fontSize: '1.02rem' }}>
                  {watchedPortalTabsCount > 0
                    ? 'Portal Tab Connected!'
                    : 'Did you refresh your portal tab?'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowPortalRefreshPrompt(false)}
                className="btn-ghost"
                style={{ border: 'none', borderRadius: '8px', padding: '0.3rem' }}
                aria-label="Close portal refresh prompt"
              >
                <X size={16} />
              </button>
            </div>

            {watchedPortalTabsCount > 0 ? (
              <p style={{ margin: '0 0 1rem', fontSize: '0.84rem', color: '#86efac', lineHeight: 1.5 }}>
                Your Auto-Sensor is now watching your interpreter portal tab and will automatically start &amp; stop your next OPI or VRI call.
              </p>
            ) : (
              <>
                <p style={{ margin: '0 0 0.85rem', fontSize: '0.83rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                  Your extension is installed, but it needs your interpreter portal tab to be reloaded once before it can detect calls.
                </p>
                <div
                  style={{
                    padding: '0.65rem 0.8rem',
                    borderRadius: '9px',
                    background: 'rgba(56, 189, 248, 0.08)',
                    border: '1px solid rgba(56, 189, 248, 0.28)',
                    fontSize: '0.78rem',
                    color: '#e2e8f0',
                    marginBottom: '0.95rem',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.5rem',
                  }}
                >
                  <span className="status-dot amber" />
                  <span>Switch to your portal tab and press <strong>F5</strong> — this window updates automatically!</span>
                </div>
              </>
            )}

            <button
              type="button"
              onClick={() => setShowPortalRefreshPrompt(false)}
              className="btn btn-primary"
              style={{ width: '100%' }}
            >
              {watchedPortalTabsCount > 0 ? 'Awesome, Start Tracking' : 'Got it, I refreshed it'}
            </button>
          </div>
        </div>
      )}

      {showSettingsModal && (
        <SettingsModal
          settings={settings}
          onUpdateSettings={handleUpdateSettings}
          onResetToday={handleResetToday}
          onClose={() => setShowSettingsModal(false)}
        />
      )}

      {showAccountModal && (
        <AccountProfileModal
          user={user}
          alias={userAlias}
          stats={accountStats}
          backupFrequency={backupFrequency}
          lastBackupAtMs={lastBackupAtMs}
          cloudBackupMeta={cloudBackupMeta}
          isBackingUp={isBackingUp}
          authError={authBannerError}
          onSignInGoogle={handleGoogleSignIn}
          onSignOut={handleSignOut}
          onSaveAlias={handleSaveAlias}
          onChangeBackupFrequency={handleChangeBackupFrequency}
          onBackupNow={runFullCloudBackup}
          onRestoreFromCloud={handleRestoreFromCloud}
          onDownloadLocalBackup={handleDownloadLocalBackup}
          onImportLocalBackup={handleImportLocalBackup}
          onClearOldHistory={handleClearOldHistory}
          onClose={() => setShowAccountModal(false)}
        />
      )}

      {showHelpModal && (
        <HelpModal
          user={user}
          alias={userAlias}
          onOpenAutoSetup={() => setShowBridgeModal(true)}
          onOpenAccount={() => setShowAccountModal(true)}
          onSubmitFeedback={({ category, message }) =>
            submitUserFeedback({ user, alias: userAlias, category, message })
          }
          onClose={() => setShowHelpModal(false)}
        />
      )}

      <FloatingBuddyRenderer
        buddy={buddy}
        lang={lang}
        totalEarnedToday={totalEarnedToday}
        totalSecondsToday={totalSecondsToday}
        callsCountToday={callsToday.length}
        todaySurgeBonusDollars={todaySurgeBonusDollars}
        onlineShiftSeconds={onlineShiftSeconds}
        isShiftOnline={shiftState.isOnline && shiftState.dateISO === todayISO}
        waitingSeconds={waitingSeconds}
        showIdleRollbackPrompt={showIdleRollbackPrompt}
        dailyGoalDollars={dailyGoalDollars}
        dailyTargetHours={activeTodayTargetHours}
        dailyTargetLabel={payPeriodSnap.activeSimHoursLabel}
        remainingTodaySeconds={payPeriodSnap.rawRemainingTodaySeconds}
        remainingTodayLabel={payPeriodSnap.rawRemainingTodayHoursLabel}
        activeGoalLabel={
          payPeriodSnap.activeGoal
            ? `${t.buddyFunding} ${payPeriodSnap.activeGoal.name} · $${payPeriodSnap.activeGoal.remainingDollars.toFixed(2)} ${t.buddyLeftShort}`
            : ''
        }
        isCallActive={isCallActive}
        activeCallType={activeCallType}
        isSurgeActive={isActiveCallBoosted}
        durationSeconds={durationSeconds}
        currentSessionEarnings={currentSessionEarnings}
        verifyingCall={verifyingCall}
        onStartManual={handleStartManualCall}
        onSwitchCallType={setActiveCallType}
        onStopCall={handleStopCall}
        onDiscardCall={handleDiscardActiveCall}
        onToggleShiftOnline={handleToggleShiftOnline}
        onTrimIdleKeepOnline={handleTrimIdleAndKeepOnline}
        onTrimIdleAndPause={handleTrimIdleAndPause}
        onSnoozeIdlePrompt={handleSnoozeIdlePrompt}
      />
    </div>
  );
}
