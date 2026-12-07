import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  AudioLines,
  Settings,
  LogIn,
  LogOut,
  CloudCheck,
  LayoutDashboard,
  Trophy,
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

  // --- Auto-Bridge Armed State & Modals ---
  const [isAutoArmed, setIsAutoArmed] = useState(() => {
    const saved = localStorage.getItem('propio_auto_armed_v2');
    return saved === null ? true : saved === 'true';
  });
  const [localWinBridgeEnabled, setLocalWinBridgeEnabled] = useState(
    () => localStorage.getItem('propio_win_bridge_v2') === 'true'
  );
  const [showBridgeModal, setShowBridgeModal] = useState(false);
  const [showPortalRefreshPrompt, setShowPortalRefreshPrompt] = useState(false);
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
  const [isAutoFitGoal, setIsAutoFitGoal] = useState(() => {
    const saved = localStorage.getItem('propio_autofit_goal_v2');
    return saved === null ? true : saved === 'true';
  });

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
  ]);

  // Automatic cloud sync whenever completed totals change
  const syncTimeoutRef = useRef(null);
  useEffect(() => {
    if (!user) return;
    if (syncTimeoutRef.current) clearTimeout(syncTimeoutRef.current);
    syncTimeoutRef.current = setTimeout(async () => {
      try {
        await syncDaySummary(user, myFriendCode, todayISO, completedStatsToday);
        setCloudSyncedPulse(true);
        setTimeout(() => setCloudSyncedPulse(false), 2000);
      } catch (err) {
        console.error('Auto cloud sync error:', err);
      }
    }, 600);
    return () => clearTimeout(syncTimeoutRef.current);
  }, [user, myFriendCode, todayISO, completedStatsToday]);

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

      setCallsToday((prev) => [...prev, newCall]);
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
  };

  const handleDeleteLoggedCall = (id) => {
    setCallsToday((prev) => prev.filter((c) => c.id !== id));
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

  const totalEarnedToday = completedStatsToday.earnings + currentSessionEarnings;
  const totalSecondsToday = completedStatsToday.seconds + durationSeconds;

  const effectivePaycheckGoal = Number(
    currentModeKey === 'monthly'
      ? settings.monthlyGoal ?? 1200
      : settings.biweeklyGoal ?? 600
  );

  // Single source of truth for Paycheck Goal & Pace Simulator (shared with Floating Buddy)
  const payPeriodSnap = useMemo(() => {
    const mergedHistory = {
      ...(localDailyHistory || {}),
      [todayISO]: {
        earnings: totalEarnedToday,
        seconds: totalSecondsToday,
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
    });
  }, [
    localDailyHistory,
    todayISO,
    totalEarnedToday,
    totalSecondsToday,
    callsToday.length,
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
    goals,
  ]);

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

  useEffect(() => {
    document.title = 'Interpreter Tracker';
  }, []);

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
            onClick={() => setShowSettingsModal(true)}
            className="ghost-action"
            style={{ padding: '0.35rem 0.65rem', fontSize: '0.78rem' }}
            title="Edit OPI/VRI pay rates and default shift hours"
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
          localDailyHistory={localDailyHistory}
          payPeriodSnap={payPeriodSnap}
          callsToday={callsToday}
          callHistoryByDate={callHistoryByDate}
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
      ) : (
        <InterpreterLeagueView
          user={user}
          myFriendCode={myFriendCode}
          localDailyHistory={localDailyHistory}
          cyclePriorAdjMap={cyclePriorAdjMap}
          isDemoMode={false}
          todayISO={todayISO}
          liveTodayEntry={{
            earnings: totalEarnedToday,
            seconds: totalSecondsToday,
            opiSeconds: completedStatsToday.opiSeconds,
            vriSeconds: completedStatsToday.vriSeconds,
            callsCount: callsToday.length,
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

      <FloatingBuddyRenderer
        buddy={buddy}
        totalEarnedToday={totalEarnedToday}
        totalSecondsToday={totalSecondsToday}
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
