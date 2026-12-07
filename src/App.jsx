import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  AudioLines,
  Settings,
  LogIn,
  LogOut,
  CloudCheck,
  PictureInPicture2,
  Sparkles,
  Phone,
  PhoneOff,
  LayoutDashboard,
  Trophy,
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
} from './services/cloudService';
import { useAutoCallBridge } from './hooks/useAutoCallBridge';
import { PaycheckCommandView } from './components/PaycheckCommandView';
import { InterpreterLeagueView } from './components/InterpreterLeagueView';
import { BridgeSetupModal } from './components/BridgeSetupModal';
import { SettingsModal } from './components/SettingsModal';
import { FloatingBuddyRenderer } from './components/FloatingBuddyPiP';
import { useFloatingBuddy } from './hooks/useFloatingBuddy';
import {
  getTodayISO,
  parseLocalISO,
  DEFAULT_CYCLE_ANCHOR_ISO,
  getBiweeklyPeriod,
  getTwoCyclePeriod,
  getDaysInRange,
  formatDurationHMS,
} from './utils/dateUtils';
import { computePayPeriodSnapshot } from './utils/payPeriodEngine';

function hhmmToTodayMs(hhmm, dateISO) {
  if (!hhmm || typeof hhmm !== 'string' || !hhmm.includes(':')) return null;
  const [hStr, mStr] = hhmm.split(':');
  const h = parseInt(hStr, 10);
  const m = parseInt(mStr, 10);
  if (isNaN(h) || isNaN(m)) return null;
  const [y, mo, d] = dateISO.split('-').map((n) => parseInt(n, 10));
  return new Date(y, mo - 1, d, h, m, 0, 0).getTime();
}

function addMinutesToHHMM(hhmm, addMins) {
  if (!hhmm || !hhmm.includes(':')) return hhmm;
  const [hStr, mStr] = hhmm.split(':');
  const total = Math.min(23 * 60 + 59, parseInt(hStr, 10) * 60 + parseInt(mStr, 10) + addMins);
  const nh = Math.floor(total / 60);
  const nm = total % 60;
  return `${String(nh).padStart(2, '0')}:${String(nm).padStart(2, '0')}`;
}

function getRateWindowState(rateWindow, nowMs, todayISO) {
  if (!rateWindow || rateWindow.dateISO !== todayISO) return { status: 'none', startMs: null, endMs: null };
  const startMs = hhmmToTodayMs(rateWindow.startTime, todayISO);
  const endMs = hhmmToTodayMs(rateWindow.endTime, todayISO);
  if (!startMs || !endMs || endMs <= startMs) return { status: 'none', startMs: null, endMs: null };
  if (nowMs >= startMs && nowMs < endMs) return { status: 'active', startMs, endMs };
  if (nowMs < startMs) return { status: 'scheduled', startMs, endMs };
  return { status: 'expired', startMs, endMs };
}

/**
 * Computes call earnings with an optional scheduled Rate Window.
 * - Default ('start'): All-or-nothing by call start time — if the call starts
 *   inside the window, 100% of its duration is billed at the boosted rate (even
 *   if it finishes after the window ends), matching real interpreter statements.
 * - Optional ('split'): Only the exact overlapping seconds are billed at boostRate.
 */
function computeSplitCallEarnings(startMs, endMs, baseRate, rateWindow, todayISO) {
  const safeEnd = Math.max(startMs, endMs);
  const totalSec = (safeEnd - startMs) / 1000;
  if (!rateWindow || rateWindow.dateISO !== todayISO) {
    return { earnings: (totalSec / 60) * baseRate, boostedSec: 0, effectiveRate: baseRate };
  }
  const wStart = hhmmToTodayMs(rateWindow.startTime, todayISO);
  const wEnd = hhmmToTodayMs(rateWindow.endTime, todayISO);
  if (!wStart || !wEnd || wEnd <= wStart) {
    return { earnings: (totalSec / 60) * baseRate, boostedSec: 0, effectiveRate: baseRate };
  }
  const boostRate = Number(rateWindow.rate || baseRate);
  const rule = rateWindow.rule || 'start';

  if (rule === 'start') {
    const qualifies = startMs >= wStart && startMs < wEnd;
    const appliedRate = qualifies ? boostRate : baseRate;
    return {
      earnings: (totalSec / 60) * appliedRate,
      boostedSec: qualifies ? totalSec : 0,
      effectiveRate: appliedRate,
    };
  }

  const overlapStart = Math.max(startMs, wStart);
  const overlapEnd = Math.min(safeEnd, wEnd);
  const boostedSec = Math.max(0, (overlapEnd - overlapStart) / 1000);
  const normalSec = Math.max(0, totalSec - boostedSec);
  const earnings = (normalSec / 60) * baseRate + (boostedSec / 60) * boostRate;
  const effectiveRate = totalSec > 0 ? (earnings / totalSec) * 60 : baseRate;
  return { earnings, boostedSec, effectiveRate };
}

function buildDemoDataset(todayISO, settings) {
  const rate = Number(settings?.opiRate || 0.11);
  const vriRate = Number(settings?.vriRate || rate);
  const refDate = parseLocalISO(todayISO) || new Date();
  const period = getTwoCyclePeriod(refDate, settings?.cycleAnchorISO || DEFAULT_CYCLE_ANCHOR_ISO);
  const days = getDaysInRange(period.start, period.end);
  const todayIdx = Math.max(0, days.indexOf(todayISO));

  const sampleHoursPattern = [7.5, 8.2, 6.8, 8.5, 7.2, 0, 0, 7.8, 8.6, 7.0, 7.6, 8.1];
  const history = {};

  for (let i = 0; i < todayIdx; i++) {
    const dStr = days[i];
    const dow = new Date(`${dStr}T12:00:00`).getDay();
    if (dow === 0 || dow === 6) {
      if (dow === 6 && i === 0) {
        const hrs = 4.0;
        history[dStr] = {
          earnings: Number((hrs * 60 * rate).toFixed(2)),
          seconds: Math.round(hrs * 3600),
          opiSeconds: Math.round(hrs * 2400),
          vriSeconds: Math.round(hrs * 1200),
          callsCount: 9,
        };
      }
      continue;
    }
    const hrs = sampleHoursPattern[i % sampleHoursPattern.length] || 7.5;
    history[dStr] = {
      earnings: Number((hrs * 60 * rate).toFixed(2)),
      seconds: Math.round(hrs * 3600),
      opiSeconds: Math.round(hrs * 2700),
      vriSeconds: Math.round(hrs * 900),
      callsCount: Math.round(hrs * 2.3),
    };
  }

  const now = Date.now();
  const demoCalls = [
    {
      id: 'demo-call-1',
      startTimeMs: now - 3.6 * 3600 * 1000,
      endTimeMs: now - 2.9 * 3600 * 1000,
      durationSec: 42 * 60,
      type: 'OPI',
      surge: false,
      source: 'AUTO',
      rate,
      earnings: 42 * rate,
    },
    {
      id: 'demo-call-2',
      startTimeMs: now - 2.5 * 3600 * 1000,
      endTimeMs: now - 1.75 * 3600 * 1000,
      durationSec: 45 * 60,
      type: 'VRI',
      surge: false,
      source: 'AUTO',
      rate: vriRate,
      earnings: 45 * vriRate,
    },
    {
      id: 'demo-call-3',
      startTimeMs: now - 1.4 * 3600 * 1000,
      endTimeMs: now - 0.55 * 3600 * 1000,
      durationSec: 51 * 60,
      type: 'OPI',
      surge: false,
      source: 'AUTO',
      rate,
      earnings: 51 * rate,
    },
    {
      id: 'demo-call-4',
      startTimeMs: now - 32 * 60 * 1000,
      endTimeMs: now - 6 * 60 * 1000,
      durationSec: 26 * 60,
      type: 'VRI',
      surge: false,
      source: 'AUTO',
      rate: vriRate,
      earnings: 26 * vriRate,
    },
  ];

  // Clean $600 paycheck breakdown by category (sums neatly to $600)
  const demoGoals = [
    { id: 'demo-goal-1', name: 'Rent & Internet', category: 'bills', cost: 280 },
    { id: 'demo-goal-2', name: 'Emergency Savings', category: 'savings', cost: 180 },
    { id: 'demo-goal-3', name: 'New Headset', category: 'reward', cost: 140 },
  ];

  return { history, demoCalls, demoGoals, demoPaycheckGoal: 600 };
}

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
      minCallSeconds: saved?.minCallSeconds ?? 10,
      browserFilter: saved?.browserFilter ?? 'any',
    };
  });

  const [pendingFriendCode, setPendingFriendCode] = useState(() => {
    try {
      return new URLSearchParams(window.location.search).get('friend') || '';
    } catch {
      return '';
    }
  });
  const [activeTab, setActiveTab] = useState(() => {
    try {
      return new URLSearchParams(window.location.search).get('friend') ? 'league' : 'tracker';
    } catch {
      return 'tracker';
    }
  });

  const handleClearPendingFriendCode = useCallback(() => {
    setPendingFriendCode('');
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.has('friend')) {
        url.searchParams.delete('friend');
        window.history.replaceState({}, '', url.pathname + url.search);
      }
    } catch {
      // ignore history errors
    }
  }, []);

  const [todayISO, setTodayISO] = useState(() => getTodayISO());

  // Optional time-boxed Rate Window (e.g. Propio email: "09:30–10:30 at $0.15/m")
  const [rateWindow, setRateWindow] = useState(() => {
    const saved = loadJson('propio_rate_window_v2', null);
    return saved && saved.dateISO === getTodayISO() ? saved : null;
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

  // --- Active Live Call State ---
  const [isCallActive, setIsCallActive] = useState(false);
  const [activeCallStartMs, setActiveCallStartMs] = useState(null);
  const [activeCallType, setActiveCallType] = useState('OPI');
  const [activeCallSource, setActiveCallSource] = useState('MANUAL');
  const [durationSeconds, setDurationSeconds] = useState(0);
  const [currentSessionEarnings, setCurrentSessionEarnings] = useState(0);

  // --- Auto-Bridge Armed State & Modals ---
  const [isAutoArmed, setIsAutoArmed] = useState(() => {
    const saved = localStorage.getItem('propio_auto_armed_v2');
    return saved === null ? true : saved === 'true';
  });
  const [localWinBridgeEnabled, setLocalWinBridgeEnabled] = useState(
    () => localStorage.getItem('propio_win_bridge_v2') === 'true'
  );
  const [showBridgeModal, setShowBridgeModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);

  // --- Google Auth & Cloud Sync ---
  const [user, setUser] = useState(null);
  const [myFriendCode, setMyFriendCode] = useState('');
  const [authBannerError, setAuthBannerError] = useState(null);
  const [cloudSyncedPulse, setCloudSyncedPulse] = useState(false);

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
  const [isAutoFitGoal, setIsAutoFitGoal] = useState(
    () => localStorage.getItem('propio_autofit_goal_v2') === 'true'
  );

  // --- Non-Destructive Demo Preview State (Zero localStorage / Firestore writes) ---
  const [isDemoMode, setIsDemoMode] = useState(false);
  const [demoCallsToday, setDemoCallsToday] = useState([]);
  const [demoHistory, setDemoHistory] = useState({});
  const [demoGoals, setDemoGoals] = useState([]);
  const [demoGoalByMode, setDemoGoalByMode] = useState({ biweekly: 600, monthly: 1200 });
  const [demoPlannedDaysByMode, setDemoPlannedDaysByMode] = useState({
    biweekly: null,
    monthly: null,
  });
  const [demoCycleAnchorISO, setDemoCycleAnchorISO] = useState(null);
  const [demoCyclePriorAdj, setDemoCyclePriorAdj] = useState(0);
  const [demoManualAdj, setDemoManualAdj] = useState(0);
  const [demoManualSecAdj, setDemoManualSecAdj] = useState(0);

  // Lightweight 1s clock tick only while a Rate Window is configured
  useEffect(() => {
    if (!rateWindow) return undefined;
    const id = setInterval(() => setClockMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [rateWindow]);

  const rateWindowInfo = useMemo(
    () => getRateWindowState(rateWindow, clockMs, todayISO),
    [rateWindow, clockMs, todayISO]
  );
  const isRateWindowLive = rateWindowInfo.status === 'active';

  const getBaseRate = useCallback(
    (callType = 'OPI') => (callType === 'VRI' ? settings.vriRate : settings.opiRate),
    [settings.vriRate, settings.opiRate]
  );

  const getEffectiveRate = useCallback(
    (callType = 'OPI') => {
      if (isRateWindowLive && rateWindow?.rate) return Number(rateWindow.rate);
      return getBaseRate(callType);
    },
    [isRateWindowLive, rateWindow, getBaseRate]
  );

  // Subscribe to Google Auth
  useEffect(() => {
    const unsub = subscribeToGoogleUser(async (googleUser) => {
      setUser(googleUser);
      if (googleUser) {
        try {
          const legacyNick = localStorage.getItem('propio_nickname') || '';
          const profile = await ensureUserProfile(googleUser, legacyNick);
          if (profile?.friendCode) setMyFriendCode(profile.friendCode);
          if (profile?.goals?.length && goals.length === 0) setGoals(profile.goals);
          if (profile?.statsDaily) {
            setLocalDailyHistory((prev) => ({ ...profile.statsDaily, ...prev }));
          }
        } catch (err) {
          console.error('Error initializing cloud profile:', err);
        }
      } else {
        setMyFriendCode('');
      }
    });
    return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const activeCallsToday = isDemoMode ? demoCallsToday : callsToday;
  const activeManualAdj = isDemoMode ? demoManualAdj : manualAdjustment;
  const activeManualSecAdj = isDemoMode ? demoManualSecAdj : manualSecondsAdj;
  const activeDailyHistory = isDemoMode ? demoHistory : localDailyHistory;
  const activeGoals = isDemoMode ? demoGoals : goals;

  // Aggregate today's completed calls + adjustments (real vs demo)
  const completedStatsToday = useMemo(() => {
    let opiSeconds = 0;
    let vriSeconds = 0;
    let callEarnings = 0;

    activeCallsToday.forEach((c) => {
      if (c.type === 'VRI') vriSeconds += c.durationSec;
      else opiSeconds += c.durationSec;
      callEarnings += c.earnings;
    });

    const rawSeconds = opiSeconds + vriSeconds;
    const seconds = Math.max(0, rawSeconds + activeManualSecAdj);
    const earnings = Math.max(0, callEarnings + activeManualAdj);

    return {
      callEarnings,
      rawSeconds,
      earnings,
      seconds,
      opiSeconds,
      vriSeconds,
      callsCount: activeCallsToday.length,
    };
  }, [activeCallsToday, activeManualAdj, activeManualSecAdj]);

  // Real user completed stats (for safe persistence/cloud sync, unaffected by Demo Mode)
  const realCompletedStatsToday = useMemo(() => {
    let opiSeconds = 0;
    let vriSeconds = 0;
    let callEarnings = 0;
    callsToday.forEach((c) => {
      if (c.type === 'VRI') vriSeconds += c.durationSec;
      else opiSeconds += c.durationSec;
      callEarnings += c.earnings;
    });
    const rawSeconds = opiSeconds + vriSeconds;
    return {
      callEarnings,
      rawSeconds,
      earnings: Math.max(0, callEarnings + manualAdjustment),
      seconds: Math.max(0, rawSeconds + manualSecondsAdj),
      opiSeconds,
      vriSeconds,
      callsCount: callsToday.length,
    };
  }, [callsToday, manualAdjustment, manualSecondsAdj]);

  // Persist real user's session & update localDailyHistory
  useEffect(() => {
    localStorage.setItem('propio_active_iso_v2', todayISO);
    localStorage.setItem('propio_today_calls_v2', JSON.stringify(callsToday));
    localStorage.setItem('propio_manual_adj_v2', String(manualAdjustment));
    localStorage.setItem('propio_manual_sec_adj_v2', String(manualSecondsAdj));

    setLocalDailyHistory((prev) => {
      const next = {
        ...prev,
        [todayISO]: {
          earnings: realCompletedStatsToday.earnings,
          seconds: realCompletedStatsToday.seconds,
          opiSeconds: realCompletedStatsToday.opiSeconds,
          vriSeconds: realCompletedStatsToday.vriSeconds,
          callsCount: realCompletedStatsToday.callsCount,
        },
      };
      localStorage.setItem('propio_local_daily_v2', JSON.stringify(next));
      return next;
    });
  }, [todayISO, callsToday, manualAdjustment, manualSecondsAdj, realCompletedStatsToday]);

  useEffect(() => {
    if (isDemoMode) return;
    localStorage.setItem('propio_settings_v2', JSON.stringify(settings));
    localStorage.setItem('propio_goals', JSON.stringify(goals));
    localStorage.setItem('propio_auto_armed_v2', String(isAutoArmed));
    localStorage.setItem('propio_win_bridge_v2', String(localWinBridgeEnabled));
    localStorage.setItem('propio_cycle_prior_adj_v2', JSON.stringify(cyclePriorAdjMap));
    localStorage.setItem('propio_planned_days_by_mode_v2', JSON.stringify(plannedDaysByMode));
    localStorage.setItem('propio_include_today_v2', String(includeRestOfToday));
    localStorage.setItem('propio_autofit_goal_v2', String(isAutoFitGoal));
    if (rateWindow) localStorage.setItem('propio_rate_window_v2', JSON.stringify(rateWindow));
    else localStorage.removeItem('propio_rate_window_v2');
  }, [
    settings,
    goals,
    isAutoArmed,
    localWinBridgeEnabled,
    cyclePriorAdjMap,
    plannedDaysByMode,
    includeRestOfToday,
    isAutoFitGoal,
    rateWindow,
    isDemoMode,
  ]);

  // Automatic cloud sync whenever real user's completed totals change
  const syncTimeoutRef = useRef(null);
  useEffect(() => {
    if (!user || isDemoMode) return;
    if (syncTimeoutRef.current) clearTimeout(syncTimeoutRef.current);
    syncTimeoutRef.current = setTimeout(async () => {
      try {
        await syncDaySummary(user, myFriendCode, todayISO, realCompletedStatsToday);
        setCloudSyncedPulse(true);
        setTimeout(() => setCloudSyncedPulse(false), 2000);
      } catch (err) {
        console.error('Auto cloud sync error:', err);
      }
    }, 600);
    return () => clearTimeout(syncTimeoutRef.current);
  }, [user, myFriendCode, todayISO, realCompletedStatsToday, isDemoMode]);

  // Local midnight rollover
  useEffect(() => {
    const id = setInterval(() => {
      const nowIso = getTodayISO();
      if (nowIso !== todayISO) {
        setTodayISO(nowIso);
        setCallsToday([]);
        setManualAdjustment(0);
        setManualSecondsAdj(0);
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
      const { earnings } = computeSplitCallEarnings(
        activeCallStartMs,
        now,
        baseRate,
        rateWindow,
        todayISO
      );
      setCurrentSessionEarnings(earnings);
    };

    updateTick();
    const interval = setInterval(updateTick, 100);
    return () => clearInterval(interval);
  }, [isCallActive, activeCallStartMs, activeCallType, getBaseRate, rateWindow, todayISO]);

  // Finalize & record a call
  const finalizeCall = useCallback(
    (endTimeMs = Date.now()) => {
      if (!isCallActive || !activeCallStartMs) return;
      const safeEnd = Math.max(activeCallStartMs + 500, endTimeMs);
      const diffSeconds = (safeEnd - activeCallStartMs) / 1000;
      const baseRate = getBaseRate(activeCallType);
      const { earnings, boostedSec, effectiveRate } = computeSplitCallEarnings(
        activeCallStartMs,
        safeEnd,
        baseRate,
        rateWindow,
        todayISO
      );

      const newCall = {
        id: crypto.randomUUID(),
        startTimeMs: activeCallStartMs,
        endTimeMs: safeEnd,
        durationSec: diffSeconds,
        type: activeCallType,
        surge: boostedSec > 0,
        source: activeCallSource,
        rate: Number(effectiveRate.toFixed(4)),
        earnings,
      };

      if (isDemoMode) {
        setDemoCallsToday((prev) => [...prev, newCall]);
      } else {
        setCallsToday((prev) => [...prev, newCall]);
      }
      setIsCallActive(false);
      setActiveCallStartMs(null);
      setDurationSeconds(0);
      setCurrentSessionEarnings(0);
    },
    [
      isCallActive,
      activeCallStartMs,
      activeCallType,
      activeCallSource,
      getBaseRate,
      rateWindow,
      todayISO,
      isDemoMode,
    ]
  );

  const {
    bridgeConnected,
    bridgeInfo,
    verifyingCall,
    forceResetBridgeCall,
  } = useAutoCallBridge({
    isArmed: isAutoArmed,
    enableLocalPolling: localWinBridgeEnabled,
    browserFilter: settings.browserFilter,
    minCallSeconds: settings.minCallSeconds,
    onAutoStart: ({ startTimeMs, callType }) => {
      if (!isCallActive) {
        setActiveCallStartMs(startTimeMs);
        setActiveCallType(callType || 'OPI');
        setActiveCallSource('AUTO');
        setIsCallActive(true);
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
  };

  const handleDeleteLoggedCall = (id) => {
    if (isDemoMode) {
      setDemoCallsToday((prev) => prev.filter((c) => c.id !== id));
    } else {
      setCallsToday((prev) => prev.filter((c) => c.id !== id));
    }
  };

  const handleSetExactTodayEarnings = useCallback(
    (exactPortalDollars) => {
      const target = Math.max(0, Number(exactPortalDollars) || 0);
      const newAdj = target - completedStatsToday.callEarnings - currentSessionEarnings;
      if (isDemoMode) setDemoManualAdj(Number(newAdj.toFixed(4)));
      else setManualAdjustment(Number(newAdj.toFixed(4)));
    },
    [completedStatsToday.callEarnings, currentSessionEarnings, isDemoMode]
  );

  const currentModeKey = settings.payCycleMode === 'monthly' ? 'monthly' : 'biweekly';
  const activeCycleAnchorISO =
    isDemoMode && demoCycleAnchorISO
      ? demoCycleAnchorISO
      : settings.cycleAnchorISO || DEFAULT_CYCLE_ANCHOR_ISO;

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
    if (isDemoMode) return demoCyclePriorAdj;
    if (currentModeKey === 'monthly') {
      return (
        Number(cyclePriorAdjMap[twoCyclePeriod.cycle1StartISO] || 0) +
        Number(cyclePriorAdjMap[twoCyclePeriod.cycle2StartISO] || 0)
      );
    }
    return Number(cyclePriorAdjMap[current14dStartISO] || 0);
  }, [isDemoMode, demoCyclePriorAdj, currentModeKey, cyclePriorAdjMap, twoCyclePeriod, current14dStartISO]);

  const activePlannedFutureDays = isDemoMode
    ? demoPlannedDaysByMode[currentModeKey]
    : plannedDaysByMode[currentModeKey];

  const handleChangePlannedFutureDays = useCallback(
    (val) => {
      if (isDemoMode) {
        setDemoPlannedDaysByMode((prev) => ({ ...prev, [currentModeKey]: val }));
      } else {
        setPlannedDaysByMode((prev) => ({ ...prev, [currentModeKey]: val }));
      }
    },
    [isDemoMode, currentModeKey]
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
          priorHistorySum += Number(activeDailyHistory?.[d]?.earnings || 0);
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
        !isDemoMode &&
          currentModeKey === 'monthly' &&
          current14dStartISO === twoCyclePeriod.cycle2StartISO
          ? Number(cyclePriorAdjMap[twoCyclePeriod.cycle1StartISO] || 0)
          : 0;
      const newPriorAdj = Number(
        (priorCycleDollars - priorHistorySum - otherCycleAdj).toFixed(4)
      );

      if (isDemoMode) {
        setDemoManualAdj(newManualAdj);
        setDemoManualSecAdj(newManualSecAdj);
        setDemoCyclePriorAdj(newPriorAdj);
      } else {
        setManualAdjustment(newManualAdj);
        setManualSecondsAdj(newManualSecAdj);
        setCyclePriorAdjMap((prev) => ({
          ...prev,
          [current14dStartISO]: newPriorAdj,
        }));
      }
    },
    [
      currentModeKey,
      twoCyclePeriod,
      biweeklyPeriod,
      todayISO,
      activeDailyHistory,
      completedStatsToday.rawSeconds,
      completedStatsToday.callEarnings,
      durationSeconds,
      currentSessionEarnings,
      settings.opiRate,
      isDemoMode,
      current14dStartISO,
      cyclePriorAdjMap,
    ]
  );

  const handleChangeCycleAnchor = useCallback(
    (newAnchorISO) => {
      if (!parseLocalISO(newAnchorISO)) return;
      if (isDemoMode) {
        setDemoCycleAnchorISO(newAnchorISO);
        return;
      }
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
    [isDemoMode, todayISO, activeCycleAnchorISO, settings, user, goals]
  );

  const handleAddGoal = (goal) => {
    if (isDemoMode) {
      setDemoGoals((prev) => [...prev, { ...goal, id: crypto.randomUUID() }]);
      return;
    }
    const updated = [...goals, { ...goal, id: crypto.randomUUID() }];
    setGoals(updated);
    if (user) syncUserPreferences(user, { goals: updated, settings });
  };

  const handleDeleteGoal = (id) => {
    if (isDemoMode) {
      setDemoGoals((prev) => prev.filter((g) => g.id !== id));
      return;
    }
    const updated = goals.filter((g) => g.id !== id);
    setGoals(updated);
    if (user) syncUserPreferences(user, { goals: updated, settings });
  };

  const handleEditGoal = (id, patch) => {
    if (isDemoMode) {
      setDemoGoals((prev) => prev.map((g) => (g.id === id ? { ...g, ...patch } : g)));
      return;
    }
    const updated = goals.map((g) => (g.id === id ? { ...g, ...patch } : g));
    setGoals(updated);
    if (user) syncUserPreferences(user, { goals: updated, settings });
  };

  const handleUpdateSettings = (partialOrFull) => {
    const merged = { ...settings, ...partialOrFull };
    setSettings(merged);
    if (user && !isDemoMode) syncUserPreferences(user, { goals, settings: merged });
  };

  const handleResetToday = () => {
    forceResetBridgeCall();
    setIsCallActive(false);
    setActiveCallStartMs(null);
    setDurationSeconds(0);
    setCurrentSessionEarnings(0);
    if (isDemoMode) {
      setDemoCallsToday([]);
      setDemoManualAdj(0);
      setDemoManualSecAdj(0);
    } else {
      setCallsToday([]);
      setManualAdjustment(0);
      setManualSecondsAdj(0);
    }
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

  const handleSetRateWindow = useCallback(
    ({ startTime, endTime, rate, rule = 'start' }) => {
      setRateWindow({
        dateISO: todayISO,
        startTime,
        endTime,
        rate: Math.max(0.01, Number(rate) || settings.surgeRate || settings.opiRate),
        rule: rule === 'split' ? 'split' : 'start',
      });
      setClockMs(Date.now());
    },
    [todayISO, settings.surgeRate, settings.opiRate]
  );

  const handleExtendRateWindow = useCallback((extraMins) => {
    setRateWindow((prev) => {
      if (!prev) return null;
      return { ...prev, endTime: addMinutesToHHMM(prev.endTime, extraMins) };
    });
    setClockMs(Date.now());
  }, []);

  const handleClearRateWindow = useCallback(() => {
    setRateWindow(null);
  }, []);

  const handleSetCycleGoal = useCallback(
    (newGoalAmount) => {
      const safeVal = Math.max(10, Math.round(Number(newGoalAmount) || 0));
      if (isDemoMode) {
        setDemoGoalByMode((prev) => ({ ...prev, [currentModeKey]: safeVal }));
        return;
      }
      if (currentModeKey === 'monthly') {
        handleUpdateSettings({ monthlyGoal: safeVal });
      } else {
        handleUpdateSettings({ biweeklyGoal: safeVal });
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isDemoMode, currentModeKey, settings, goals, user]
  );

  const handleToggleDemoMode = () => {
    if (isDemoMode) {
      setIsDemoMode(false);
      setIsCallActive(false);
      setActiveCallStartMs(null);
      setDurationSeconds(0);
      setCurrentSessionEarnings(0);
      setDemoCycleAnchorISO(null);
      setIsAutoFitGoal(localStorage.getItem('propio_autofit_goal_v2') === 'true');
      return;
    }
    const dataset = buildDemoDataset(todayISO, settings);
    setDemoHistory(dataset.history);
    setDemoCallsToday(dataset.demoCalls);
    setDemoGoals(dataset.demoGoals);
    setDemoGoalByMode({ biweekly: dataset.demoPaycheckGoal, monthly: 1200 });
    setDemoPlannedDaysByMode({ biweekly: null, monthly: null });
    setDemoCycleAnchorISO(null);
    setDemoCyclePriorAdj(0);
    setDemoManualAdj(0);
    setDemoManualSecAdj(0);
    setSimHoursPerDay(null);
    setIncludeRestOfToday(true);
    setIsAutoFitGoal(false);
    setIsDemoMode(true);
  };

  const handleSimulateLiveCall = () => {
    if (isCallActive) {
      handleStopCall();
      return;
    }
    // Start a live call already 3m 42s in progress so ticker & projection react immediately
    setActiveCallStartMs(Date.now() - 222 * 1000);
    setActiveCallType('OPI');
    setActiveCallSource('MANUAL');
    setIsCallActive(true);
  };

  const handleGoogleSignIn = async () => {
    setAuthBannerError(null);
    const { error } = await signInWithGoogle();
    if (error) setAuthBannerError(error);
  };

  const totalEarnedToday = completedStatsToday.earnings + currentSessionEarnings;
  const totalSecondsToday = completedStatsToday.seconds + durationSeconds;

  const effectivePaycheckGoal = isDemoMode
    ? demoGoalByMode[currentModeKey]
    : Number(
      currentModeKey === 'monthly'
        ? settings.monthlyGoal ?? 1200
        : settings.biweeklyGoal ?? 600
    );

  // Single source of truth for Paycheck Goal & Pace Simulator (shared with Floating Buddy)
  const payPeriodSnap = useMemo(() => {
    const mergedHistory = {
      ...(activeDailyHistory || {}),
      [todayISO]: {
        earnings: totalEarnedToday,
        seconds: totalSecondsToday,
        callsCount: activeCallsToday.length,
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
      goals: activeGoals,
    });
  }, [
    activeDailyHistory,
    todayISO,
    totalEarnedToday,
    totalSecondsToday,
    activeCallsToday.length,
    currentModeKey,
    activeCycleAnchorISO,
    effectivePaycheckGoal,
    getEffectiveRate,
    activeCallType,
    settings.opiRate,
    settings.shiftTargetHours,
    activeCyclePriorAdj,
    activePlannedFutureDays,
    includeRestOfToday,
    simHoursPerDay,
    isAutoFitGoal,
    activeGoals,
  ]);

  const activePeriodEarned = payPeriodSnap.periodEarnedSoFar;
  const activeTodayTargetHours =
    payPeriodSnap.activeSimHours || Math.max(1, Number(settings.shiftTargetHours || 8));
  const dailyGoalDollars = Number((activeTodayTargetHours * 60 * settings.opiRate).toFixed(2));
  const isActiveCallBoosted = useMemo(() => {
    if (!isCallActive || !activeCallStartMs || !rateWindow || rateWindow.dateISO !== todayISO) {
      return false;
    }
    const { boostedSec } = computeSplitCallEarnings(
      activeCallStartMs,
      Math.max(activeCallStartMs, clockMs || Date.now()),
      getBaseRate(activeCallType),
      rateWindow,
      todayISO
    );
    return boostedSec > 0;
  }, [isCallActive, activeCallStartMs, rateWindow, todayISO, clockMs, getBaseRate, activeCallType]);
  const hasCustomProjection =
    activePlannedFutureDays !== null ||
    simHoursPerDay !== null ||
    !includeRestOfToday ||
    isAutoFitGoal;
  const hasUnassignedTodayHoursHint =
    totalEarnedToday > 25 && totalSecondsToday < 60 && !isCallActive;

  // Live Browser Tab Title (visible even while working inside Propio's tab!)
  useEffect(() => {
    if (isCallActive) {
      document.title = `● ${formatDurationHMS(durationSeconds)} (+$${currentSessionEarnings.toFixed(
        2
      )}) · Live`;
    } else if (totalEarnedToday > 0) {
      document.title = `$${totalEarnedToday.toFixed(2)} · Interpreter Tracker`;
    } else {
      document.title = 'Interpreter Tracker';
    }
  }, [isCallActive, durationSeconds, currentSessionEarnings, totalEarnedToday]);

  const buddy = useFloatingBuddy();

  return (
    <div>
      {/* TOPBAR WITH CLEAN TRACKER | LEAGUE NAVIGATION */}
      <header className="topbar">
        <div className="brand-group">
          <div className="brand-logo">
            <AudioLines size={16} />
          </div>
          <h1 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 700, letterSpacing: '-0.02em' }}>
            Interpreter Tracker
          </h1>
        </div>

        <nav className="topbar-nav" aria-label="Main navigation">
          <button
            type="button"
            onClick={() => setActiveTab('tracker')}
            className={`window-tab ${activeTab === 'tracker' ? 'active' : ''}`}
          >
            <LayoutDashboard size={14} />
            Tracker
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('league')}
            className={`window-tab ${activeTab === 'league' ? 'active' : ''}`}
          >
            <Trophy size={14} />
            League
          </button>
        </nav>

        <div className="topbar-actions">
          <button
            onClick={handleToggleDemoMode}
            className={`ghost-action ${isDemoMode ? 'active' : ''}`}
            style={
              isDemoMode
                ? { background: 'rgba(56, 189, 248, 0.14)', color: '#38bdf8' }
                : undefined
            }
            title="Preview realistic 14-day projections & live call simulation without changing your real data"
          >
            <Sparkles size={13} />
            Demo
          </button>

          <button
            onClick={buddy.openBuddy}
            className={`ghost-action ${buddy.isBuddyOpen ? 'active' : ''}`}
            title="Pop out Always-on-Top Floating Buddy over your portal"
          >
            <PictureInPicture2 size={14} />
            Buddy
          </button>

          <button
            onClick={() => setShowBridgeModal(true)}
            className={`ghost-action ${bridgeConnected ? (isAutoArmed ? 'active' : 'warn') : ''
              }`}
            title="Hands-free Edge extension & bridge setup"
          >
            <span
              className={`status-dot ${bridgeConnected ? (isAutoArmed ? 'green' : 'amber') : 'muted'
                }`}
            />
            {bridgeConnected ? (isAutoArmed ? 'Auto' : 'Paused') : 'Auto'}
          </button>

          <button
            onClick={() => setShowSettingsModal(true)}
            className="ghost-action"
            style={{ padding: '0.35rem 0.6rem', fontSize: '0.78rem' }}
            title="Edit OPI/VRI rates, shift defaults, and today's balance"
          >
            <Settings size={14} />
            Settings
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
              onClick={logOutUser}
              className="ghost-action"
              style={{ padding: '0.28rem 0.45rem' }}
              title={`Signed in as ${user.email || user.displayName} — Click to sign out`}
            >
              <div
                className="avatar-circle"
                style={{ width: 22, height: 22, backgroundColor: '#22c55e', fontSize: '0.65rem' }}
              >
                {user.photoURL ? (
                  <img src={user.photoURL} alt="" referrerPolicy="no-referrer" />
                ) : (
                  (user.displayName || 'U')[0]
                )}
              </div>
              {cloudSyncedPulse ? <CloudCheck size={13} color="#4ade80" /> : <LogOut size={13} />}
            </button>
          ) : (
            <button
              onClick={handleGoogleSignIn}
              className="ghost-action"
              style={{ color: 'var(--text-primary)' }}
            >
              <LogIn size={14} /> Sign in
            </button>
          )}
        </div>
      </header>

      {isDemoMode && (
        <div className="demo-banner">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#e2e8f0' }}>
            <Sparkles size={14} color="#38bdf8" />
            <span>
              <strong style={{ color: '#38bdf8' }}>Demo Preview</strong> · Sample 14-day data (your real storage &amp; cloud sync are paused)
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={handleSimulateLiveCall}
              className={`btn ${isCallActive ? 'btn-danger' : 'btn-call'}`}
              style={{ padding: '0.32rem 0.72rem', fontSize: '0.75rem' }}
            >
              {isCallActive ? <PhoneOff size={12} /> : <Phone size={12} />}
              {isCallActive ? 'Stop Sim Call' : 'Simulate Live Call'}
            </button>
            <button
              type="button"
              onClick={buddy.toggleInPagePreview}
              className={`pill-btn ${buddy.inPageFallbackOpen ? 'live' : ''}`}
              style={{ padding: '0.3rem 0.65rem', fontSize: '0.74rem' }}
              title="Preview Floating Buddy right inside this window"
            >
              <PictureInPicture2 size={12} />
              {buddy.inPageFallbackOpen ? 'Hide Buddy' : 'Preview Buddy'}
            </button>
            <button
              type="button"
              onClick={handleToggleDemoMode}
              className="ghost-action"
              style={{ padding: '0.3rem 0.6rem', fontSize: '0.74rem' }}
            >
              Exit Demo
            </button>
          </div>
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

      {activeTab === 'tracker' ? (
        <PaycheckCommandView
          todayISO={todayISO}
          totalEarnedToday={totalEarnedToday}
          totalSecondsToday={totalSecondsToday}
          localDailyHistory={activeDailyHistory}
          payPeriodSnap={payPeriodSnap}
          callsToday={activeCallsToday}
          isCallActive={isCallActive}
          activeCallType={activeCallType}
          isActiveCallBoosted={isActiveCallBoosted}
          rateWindow={rateWindow}
          rateWindowStatus={rateWindowInfo.status}
          onSetRateWindow={handleSetRateWindow}
          onExtendRateWindow={handleExtendRateWindow}
          onClearRateWindow={handleClearRateWindow}
          currentSessionEarnings={currentSessionEarnings}
          durationSeconds={durationSeconds}
          settings={settings}
          onUpdateSettings={handleUpdateSettings}
          onChangeCycleAnchor={handleChangeCycleAnchor}
          onSetCycleGoal={handleSetCycleGoal}
          onSyncPortalProgress={handleSyncPortalProgress}
          hasUnassignedTodayHoursHint={hasUnassignedTodayHoursHint}
          goals={activeGoals}
          verifyingCall={verifyingCall}
          bridgeConnected={bridgeConnected}
          isAutoArmed={isAutoArmed}
          onOpenAutoModal={() => setShowBridgeModal(true)}
          onOpenSettings={() => setShowSettingsModal(true)}
          onStartManualCall={handleStartManualCall}
          onSwitchActiveCallType={setActiveCallType}
          onStopCall={handleStopCall}
          onDiscardActiveCall={handleDiscardActiveCall}
          onDeleteLoggedCall={handleDeleteLoggedCall}
          onAddGoal={handleAddGoal}
          onEditGoal={handleEditGoal}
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
      ) : (
        <InterpreterLeagueView
          user={user}
          myFriendCode={myFriendCode}
          localDailyHistory={activeDailyHistory}
          cyclePriorAdjMap={
            isDemoMode ? { [current14dStartISO]: demoCyclePriorAdj } : cyclePriorAdjMap
          }
          isDemoMode={isDemoMode}
          todayISO={todayISO}
          liveTodayEntry={{
            earnings: totalEarnedToday,
            seconds: totalSecondsToday,
            opiSeconds: completedStatsToday.opiSeconds,
            vriSeconds: completedStatsToday.vriSeconds,
            callsCount: activeCallsToday.length,
          }}
          initialFriendCodeInput={pendingFriendCode}
          onSignInGoogle={handleGoogleSignIn}
          onClearPendingFriendCode={handleClearPendingFriendCode}
          settings={{ ...settings, cycleAnchorISO: activeCycleAnchorISO }}
        />
      )}

      {showBridgeModal && (
        <BridgeSetupModal
          bridgeConnected={bridgeConnected}
          bridgeInfo={bridgeInfo}
          isAutoArmed={isAutoArmed}
          localWinBridgeEnabled={localWinBridgeEnabled}
          onToggleLocalWinBridge={(val) => setLocalWinBridgeEnabled(val)}
          onToggleAutoArmed={() => setIsAutoArmed((a) => !a)}
          onClose={() => setShowBridgeModal(false)}
        />
      )}

      {showSettingsModal && (
        <SettingsModal
          settings={settings}
          onUpdateSettings={handleUpdateSettings}
          totalEarnedToday={totalEarnedToday}
          onSetExactTodayEarnings={handleSetExactTodayEarnings}
          onResetToday={handleResetToday}
          onClose={() => setShowSettingsModal(false)}
        />
      )}

      <FloatingBuddyRenderer
        buddy={buddy}
        totalEarnedToday={totalEarnedToday}
        totalSecondsToday={totalSecondsToday}
        activePeriodEarned={activePeriodEarned}
        dailyGoalDollars={dailyGoalDollars}
        dailyTargetHours={activeTodayTargetHours}
        dailyTargetLabel={payPeriodSnap.activeSimHoursLabel}
        remainingTodaySeconds={payPeriodSnap.rawRemainingTodaySeconds}
        remainingTodayLabel={payPeriodSnap.rawRemainingTodayHoursLabel}
        activeGoalLabel={
          payPeriodSnap.activeGoal
            ? `Funding ${payPeriodSnap.activeGoal.name} · $${payPeriodSnap.activeGoal.remainingDollars.toFixed(2)} left`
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
      />
    </div>
  );
}
