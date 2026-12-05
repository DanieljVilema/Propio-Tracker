import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Trophy,
  DollarSign,
  Clock,
  TrendingUp,
  UserPlus,
  Copy,
  Check,
  Share2,
  X,
  RefreshCw,
  LogIn,
} from 'lucide-react';
import {
  getLast7DaysPeriod,
  getBiweeklyPeriod,
  getTwoCyclePeriod,
  parseLocalISO,
  DEFAULT_CYCLE_ANCHOR_ISO,
  formatDate,
  getDaysInRange,
  formatDurationCompact,
} from '../utils/dateUtils';
import {
  fetchHistoryAndFriendsData,
  addFriendByCode,
  removeFriendship,
} from '../services/cloudService';

const PALETTE = [
  '#22c55e',
  '#38bdf8',
  '#a78bfa',
  '#f59e0b',
  '#ec4899',
  '#14b8a6',
];

function colorForUser(uid, isMe) {
  if (isMe) return PALETTE[0];
  let hash = 0;
  for (let i = 0; i < uid.length; i++) {
    hash = uid.charCodeAt(i) + ((hash << 5) - hash);
  }
  return PALETTE[1 + (Math.abs(hash) % (PALETTE.length - 1))];
}

function computeNiceAxis(rawMax, metric) {
  const yTicks = 4;
  if (rawMax <= 0) {
    const defaultMax = metric === 'earnings' ? 100 : 200;
    const step = defaultMax / yTicks;
    return {
      maxVal: defaultMax,
      ticks: Array.from({ length: yTicks + 1 }, (_, i) => {
        const val = step * i;
        return { val, label: metric === 'earnings' ? `$${val}` : `${val}m` };
      }),
    };
  }

  const rawStep = rawMax / yTicks;
  const candidates =
    metric === 'earnings'
      ? [0.5, 1, 2, 5, 10, 15, 20, 25, 50, 100, 150, 200, 250, 500, 1000]
      : [1, 2, 5, 10, 15, 30, 50, 100, 150, 250, 500, 1000, 2000];

  let niceStep = candidates.find((c) => c >= rawStep);
  if (!niceStep) niceStep = Math.ceil(rawStep / 500) * 500;

  const niceMax = niceStep * yTicks;
  const hasDecimals = niceStep < 1;

  const ticks = Array.from({ length: yTicks + 1 }, (_, i) => {
    const val = niceStep * i;
    const label =
      metric === 'earnings'
        ? hasDecimals
          ? `$${val.toFixed(2)}`
          : `$${Math.round(val)}`
        : `${Math.round(val)}m`;
    return { val, label };
  });

  return { maxVal: niceMax, ticks };
}

function LeagueRaceChart({ participants, days, metric }) {
  if (!days.length || !participants.length) return null;

  const width = 660;
  const height = 270;
  const pad = { top: 20, right: 108, bottom: 28, left: 52 };
  const cW = width - pad.left - pad.right;
  const cH = height - pad.top - pad.bottom;

  const series = participants.map((p) => {
    let cum = 0;
    const rawPts = days.map((day, idx) => {
      const entry = p.daily?.[day];
      const delta = entry
        ? metric === 'earnings'
          ? Number(entry.earnings || 0)
          : Number(entry.seconds || 0) / 60
        : 0;
      cum += delta;
      return { day, idx, value: cum };
    });
    return {
      ...p,
      color: colorForUser(p.uid, p.isMe),
      rawPts,
      finalValue: cum,
    };
  });

  const rawMax = Math.max(0, ...series.map((s) => s.finalValue));
  const { maxVal, ticks } = computeNiceAxis(rawMax, metric);

  series.forEach((s) => {
    s.points = s.rawPts.map((pt) => ({
      ...pt,
      x: pad.left + (days.length > 1 ? (pt.idx / (days.length - 1)) * cW : cW / 2),
      y: pad.top + cH - (pt.value / maxVal) * cH,
    }));
    s.pathD = s.points.map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`).join(' ');
    s.areaD = `${s.pathD} L ${s.points[s.points.length - 1].x} ${pad.top + cH} L ${
      s.points[0].x
    } ${pad.top + cH} Z`;
    s.lastPt = s.points[s.points.length - 1];
  });

  const gridLines = ticks.map((t) => ({
    y: pad.top + cH - (t.val / maxVal) * cH,
    label: t.label,
  }));

  const formatEndVal = (val) =>
    metric === 'earnings'
      ? `$${val.toFixed(val > 0 && val < 10 ? 2 : 0)}`
      : `${Math.round(val)}m`;

  const endLabels = series
    .map((s) => ({
      uid: s.uid,
      color: s.color,
      rawY: s.lastPt.y + 3.5,
      x: s.lastPt.x + 10,
      text: `${s.displayName.slice(0, 7)} ${formatEndVal(s.finalValue)}`,
    }))
    .sort((a, b) => a.rawY - b.rawY);

  for (let i = 0; i < endLabels.length; i++) {
    let y = Math.max(12, Math.min(height - 10, endLabels[i].rawY));
    if (i > 0 && y < endLabels[i - 1].labelY + 13) {
      y = endLabels[i - 1].labelY + 13;
    }
    endLabels[i].labelY = y;
  }
  for (let i = endLabels.length - 1; i >= 0; i--) {
    const maxAllowed = i === endLabels.length - 1 ? height - 8 : endLabels[i + 1].labelY - 13;
    if (endLabels[i].labelY > maxAllowed) {
      endLabels[i].labelY = Math.max(12, maxAllowed);
    }
  }

  return (
    <svg viewBox={`0 0 ${width} ${height}`} style={{ width: '100%', height: 'auto' }}>
      <defs>
        {series.map((s) => (
          <linearGradient key={s.uid} id={`league-grad-${s.uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={s.color} stopOpacity={s.isMe ? '0.2' : '0.09'} />
            <stop offset="100%" stopColor={s.color} stopOpacity="0.0" />
          </linearGradient>
        ))}
      </defs>

      {gridLines.map((g, i) => (
        <g key={i}>
          <line
            x1={pad.left}
            y1={g.y}
            x2={pad.left + cW}
            y2={g.y}
            stroke="rgba(255,255,255,0.05)"
          />
          <text
            x={pad.left - 10}
            y={g.y + 3.5}
            textAnchor="end"
            fill="#71717a"
            fontSize="10.5"
            fontFamily="'JetBrains Mono', monospace"
          >
            {g.label}
          </text>
        </g>
      ))}

      {days.map((d, i) => {
        if (i === 0 || i === days.length - 1 || i === Math.floor(days.length / 2)) {
          const x = pad.left + (days.length > 1 ? (i / (days.length - 1)) * cW : cW / 2);
          return (
            <text
              key={d}
              x={x}
              y={height - 6}
              textAnchor={i === 0 ? 'start' : i === days.length - 1 ? 'end' : 'middle'}
              fill="#71717a"
              fontSize="10"
              fontFamily="'JetBrains Mono', monospace"
            >
              {d.slice(5)}
            </text>
          );
        }
        return null;
      })}

      {series.map((s) => (
        <path key={`a-${s.uid}`} d={s.areaD} fill={`url(#league-grad-${s.uid})`} />
      ))}

      {series.map((s) => (
        <path
          key={`l-${s.uid}`}
          d={s.pathD}
          fill="none"
          stroke={s.color}
          strokeWidth={s.isMe ? '2.8' : '2'}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}

      {series.map((s) => (
        <circle
          key={`dot-${s.uid}`}
          cx={s.lastPt.x}
          cy={s.lastPt.y}
          r="4.5"
          fill={s.color}
          stroke="#111114"
          strokeWidth="2"
        />
      ))}

      {endLabels.map((lbl) => (
        <text
          key={`lbl-${lbl.uid}`}
          x={lbl.x}
          y={lbl.labelY}
          fill={lbl.color}
          fontSize="11"
          fontWeight="700"
          fontFamily="'JetBrains Mono', monospace"
        >
          {lbl.text}
        </text>
      ))}
    </svg>
  );
}

function rankBadgeStyle(idx) {
  if (idx === 0) {
    return { background: 'rgba(245, 158, 11, 0.16)', color: '#fbbf24', border: '1px solid rgba(245, 158, 11, 0.35)' };
  }
  if (idx === 1) {
    return { background: 'rgba(228, 228, 231, 0.1)', color: '#e4e4e7', border: '1px solid rgba(228, 228, 231, 0.25)' };
  }
  if (idx === 2) {
    return { background: 'rgba(217, 119, 6, 0.14)', color: '#fdba74', border: '1px solid rgba(217, 119, 6, 0.3)' };
  }
  return { background: '#17171c', color: '#71717a', border: '1px solid rgba(255,255,255,0.06)' };
}

function buildDemoColleagues(days, todayISO, opiRate = 0.11) {
  const rate = Math.max(0.05, Number(opiRate || 0.11));
  const templates = [
    { uid: 'demo-sofia', displayName: 'Sofia M.', hrsPattern: [8.4, 7.9, 8.8, 8.1, 7.5, 6.2] },
    { uid: 'demo-carlos', displayName: 'Carlos R.', hrsPattern: [7.1, 7.6, 6.9, 8.0, 7.2, 5.5] },
    { uid: 'demo-valeria', displayName: 'Valeria G.', hrsPattern: [6.4, 6.8, 7.2, 6.0, 6.5, 4.0] },
  ];
  return templates.map((tpl, tIdx) => {
    const daily = {};
    days.forEach((dStr, i) => {
      if (dStr > todayISO) return;
      const dow = new Date(`${dStr}T12:00:00`).getDay();
      if (dow === 0 || (dow === 6 && i % 2 === 1)) return;
      const baseHrs = tpl.hrsPattern[(i + tIdx) % tpl.hrsPattern.length];
      const hrs = dStr === todayISO ? Number((baseHrs * 0.45).toFixed(2)) : baseHrs;
      const seconds = Math.round(hrs * 3600);
      daily[dStr] = {
        earnings: Number((hrs * 60 * rate).toFixed(2)),
        seconds,
      };
    });
    return {
      uid: tpl.uid,
      isMe: false,
      displayName: tpl.displayName,
      photoURL: '',
      daily,
    };
  });
}

export function InterpreterLeagueView({
  user,
  myFriendCode,
  localDailyHistory,
  cyclePriorAdjMap = {},
  isDemoMode = false,
  todayISO,
  liveTodayEntry,
  initialFriendCodeInput = '',
  onSignInGoogle,
  onClearPendingFriendCode,
  settings,
}) {
  const [periodType, setPeriodType] = useState('biweekly');
  const [metric, setMetric] = useState('earnings');
  const [loading, setLoading] = useState(false);
  const [cloudData, setCloudData] = useState({
    myDaily: {},
    friendsList: [],
    allParticipants: [],
  });

  const [friendInput, setFriendInput] = useState(initialFriendCodeInput || '');
  const [friendStatus, setFriendStatus] = useState(null);
  const [addingFriend, setAddingFriend] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    if (initialFriendCodeInput) setFriendInput(initialFriendCodeInput);
  }, [initialFriendCodeInput]);

  const anchorISO = settings?.cycleAnchorISO || DEFAULT_CYCLE_ANCHOR_ISO;

  const period = useMemo(() => {
    const refDate = parseLocalISO(todayISO) || new Date();
    if (periodType === '7d') return getLast7DaysPeriod(refDate);
    if (periodType === 'monthly') return getTwoCyclePeriod(refDate, anchorISO);
    return getBiweeklyPeriod(refDate, anchorISO);
  }, [periodType, todayISO, anchorISO]);

  const days = useMemo(() => getDaysInRange(period.start, period.end), [period]);

  const loadCloud = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const res = await fetchHistoryAndFriendsData(user);
      setCloudData(res);
    } catch (err) {
      console.error('Failed loading league data:', err);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    loadCloud();
  }, [loadCloud]);

  const mergedMyDaily = useMemo(() => {
    const combined = {
      ...(cloudData.myDaily || {}),
      ...(localDailyHistory || {}),
    };
    if (todayISO && liveTodayEntry) {
      combined[todayISO] = {
        earnings: Number(liveTodayEntry.earnings || 0),
        seconds: Number(liveTodayEntry.seconds || 0),
        opiSeconds: Number(liveTodayEntry.opiSeconds || 0),
        vriSeconds: Number(liveTodayEntry.vriSeconds || 0),
        callsCount: Number(liveTodayEntry.callsCount || 0),
      };
    }
    if (cyclePriorAdjMap && days.length > 0 && periodType !== '7d') {
      Object.entries(cyclePriorAdjMap).forEach(([cycleStartISO, adjVal]) => {
        const numAdj = Number(adjVal || 0);
        if (Math.abs(numAdj) < 0.005) return;
        if (cycleStartISO >= days[0] && cycleStartISO <= days[days.length - 1]) {
          const targetDay = cycleStartISO <= todayISO ? cycleStartISO : days[0];
          const existing = combined[targetDay] || { earnings: 0, seconds: 0, callsCount: 0 };
          combined[targetDay] = {
            ...existing,
            earnings: Math.max(0, Number(existing.earnings || 0) + numAdj),
          };
        }
      });
    }
    return combined;
  }, [cloudData.myDaily, localDailyHistory, todayISO, liveTodayEntry, cyclePriorAdjMap, days, periodType]);

  const participants = useMemo(() => {
    const me = {
      uid: user?.uid || 'local-me',
      isMe: true,
      displayName: user?.displayName?.split(' ')[0] || 'You',
      photoURL: user?.photoURL || '',
      friendCode: myFriendCode || '',
      daily: mergedMyDaily,
    };
    const others = isDemoMode
      ? buildDemoColleagues(days, todayISO, settings?.opiRate)
      : user
      ? cloudData.friendsList || []
      : [];
    return [me, ...others];
  }, [user, myFriendCode, mergedMyDaily, isDemoMode, days, todayISO, settings?.opiRate, cloudData.friendsList]);

  const leaderboard = useMemo(() => {
    const rows = participants.map((p) => {
      let periodEarnings = 0;
      let periodSeconds = 0;
      let activeDays = 0;

      days.forEach((d) => {
        const entry = p.daily?.[d];
        if (entry) {
          const e = Number(entry.earnings || 0);
          const s = Number(entry.seconds || 0);
          periodEarnings += e;
          periodSeconds += s;
          if (e > 0 || s > 0) activeDays += 1;
        }
      });

      const periodMinutes = periodSeconds / 60;
      const score = metric === 'earnings' ? periodEarnings : periodMinutes;

      return {
        ...p,
        periodEarnings,
        periodSeconds,
        periodMinutes,
        activeDays,
        score,
      };
    });

    return rows.sort((a, b) => b.score - a.score);
  }, [participants, days, metric]);

  const myRow = leaderboard.find((r) => r.isMe) || leaderboard[0];
  const leaderRow = leaderboard[0];
  const myRank = leaderboard.findIndex((r) => r.isMe) + 1;

  const handleAddFriend = async (e) => {
    e.preventDefault();
    if (!friendInput.trim()) return;
    setAddingFriend(true);
    setFriendStatus(null);
    try {
      const res = await addFriendByCode(user, myFriendCode, friendInput);
      if (res.error) {
        setFriendStatus({ type: 'error', text: res.error });
      } else {
        setFriendStatus({ type: 'ok', text: `Connected with ${res.friend.displayName}` });
        setFriendInput('');
        onClearPendingFriendCode?.();
        await loadCloud();
      }
    } catch {
      setFriendStatus({ type: 'error', text: 'Connection error. Try again.' });
    } finally {
      setAddingFriend(false);
    }
  };

  const handleRemoveFriend = async (pairId) => {
    await removeFriendship(pairId);
    await loadCloud();
  };

  const copyFriendCode = async () => {
    if (!myFriendCode) return;
    await navigator.clipboard.writeText(myFriendCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const copyInviteLink = async () => {
    if (!myFriendCode) return;
    const url = `${window.location.origin}/?friend=${encodeURIComponent(myFriendCode)}`;
    await navigator.clipboard.writeText(url);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  return (
    <div>
      <div className="zone-header" style={{ marginBottom: '0.85rem' }}>
        <span className="zone-step">LEAGUE</span>
        <div className="zone-title-wrap">
          <h2 className="zone-title">Interpreter Leaderboard</h2>
          <p className="zone-desc">
            Compare live talk time and cycle earnings with invited Propio colleagues to stay motivated on shift.
          </p>
        </div>
      </div>

      <div className="bento-layout">
      {/* LEFT STAGE: WIDE RACE CURVE */}
      <div className="bento-main">
        <div className="card">
          <div
            className="flex-between"
            style={{ marginBottom: '1.15rem', flexWrap: 'wrap', gap: '0.6rem' }}
          >
            <div>
              <span className="section-label">Cumulative Race</span>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                {formatDate(period.start)} — {formatDate(period.end)} ·{' '}
                {metric === 'earnings' ? 'Earnings ($)' : 'Talk Minutes'}
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
              <div className="segmented">
                <button
                  className={`segmented-btn ${periodType === '7d' ? 'active' : ''}`}
                  onClick={() => setPeriodType('7d')}
                >
                  7d
                </button>
                <button
                  className={`segmented-btn ${periodType === 'biweekly' ? 'active' : ''}`}
                  onClick={() => setPeriodType('biweekly')}
                >
                  14-Day
                </button>
                <button
                  className={`segmented-btn ${periodType === 'monthly' ? 'active' : ''}`}
                  onClick={() => setPeriodType('monthly')}
                >
                  2-Cycle
                </button>
              </div>

              <div className="segmented">
                <button
                  className={`segmented-btn ${metric === 'earnings' ? 'active' : ''}`}
                  onClick={() => setMetric('earnings')}
                >
                  <DollarSign size={12} /> $
                </button>
                <button
                  className={`segmented-btn ${metric === 'minutes' ? 'active' : ''}`}
                  onClick={() => setMetric('minutes')}
                >
                  <Clock size={12} /> Min
                </button>
              </div>

              {user && (
                <button
                  onClick={loadCloud}
                  className="ghost-action"
                  style={{ padding: '0.38rem' }}
                  title="Refresh rankings"
                >
                  <RefreshCw size={14} />
                </button>
              )}
            </div>
          </div>

          <LeagueRaceChart participants={leaderboard} days={days} metric={metric} />
        </div>
      </div>

      {/* RIGHT SIDEBAR: STANDINGS & CONTACTS */}
      <aside className="bento-side">
        <div className="card">
          <div className="flex-between" style={{ marginBottom: '1rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <Trophy size={15} color="#fbbf24" />
              <span className="section-label">Standings &amp; Contacts</span>
            </div>
            {loading && <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Syncing...</span>}
          </div>

          {!user && !isDemoMode ? (
            <div
              style={{
                textAlign: 'center',
                padding: '1.5rem 1rem',
                borderRadius: '12px',
                background: '#17171c',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <p style={{ margin: '0 0 1rem', fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                Sign in with Google to get your invite code, back up your history, and race colleagues live.
              </p>
              <button onClick={onSignInGoogle} className="btn btn-primary" style={{ width: '100%' }}>
                <LogIn size={15} /> Continue with Google
              </button>
            </div>
          ) : (
            <>
              {isDemoMode ? (
                <div
                  style={{
                    padding: '0.6rem 0.8rem',
                    borderRadius: '10px',
                    background: 'rgba(56, 189, 248, 0.08)',
                    border: '1px solid rgba(56, 189, 248, 0.25)',
                    fontSize: '0.76rem',
                    color: '#bae6fd',
                    marginBottom: '0.85rem',
                  }}
                >
                  Demo League Preview — exit Demo and sign in with Google to invite real colleagues.
                </div>
              ) : (
                <>
                  {/* Friend Code & Invite Link */}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                      gap: '0.6rem',
                      padding: '0.75rem 0.9rem',
                      borderRadius: '11px',
                      background: '#17171c',
                      border: '1px solid var(--border-subtle)',
                      marginBottom: '0.85rem',
                    }}
                  >
                    <div>
                      <div style={{ fontSize: '0.66rem', color: 'var(--text-muted)', letterSpacing: '0.06em' }}>
                        YOUR INVITE CODE
                      </div>
                      <div
                        className="font-mono"
                        style={{ fontSize: '1.05rem', fontWeight: 700, color: '#fafafa', marginTop: '2px' }}
                      >
                        {myFriendCode || '...'}
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: '0.35rem' }}>
                      <button
                        type="button"
                        onClick={copyFriendCode}
                        className="ghost-action"
                        style={{ fontSize: '0.74rem', padding: '0.36rem 0.55rem' }}
                      >
                        {copiedCode ? <Check size={13} color="#4ade80" /> : <Copy size={13} />}
                        {copiedCode ? 'Copied' : 'Code'}
                      </button>
                      <button
                        type="button"
                        onClick={copyInviteLink}
                        className="btn btn-primary"
                        style={{ padding: '0.36rem 0.7rem', fontSize: '0.74rem' }}
                      >
                        {copiedLink ? <Check size={13} /> : <Share2 size={13} />}
                        {copiedLink ? 'Copied' : 'Invite'}
                      </button>
                    </div>
                  </div>

                  {/* Add Friend */}
                  <form
                    onSubmit={handleAddFriend}
                    style={{ display: 'flex', gap: '0.45rem', marginBottom: '0.75rem' }}
                  >
                    <input
                      type="text"
                      className="input font-mono"
                      placeholder="PR-7X4K2"
                      value={friendInput}
                      onChange={(e) => {
                        setFriendInput(e.target.value);
                        setFriendStatus(null);
                      }}
                    />
                    <button
                      type="submit"
                      disabled={addingFriend || !friendInput.trim()}
                      className="btn btn-ghost"
                      style={{ whiteSpace: 'nowrap', color: '#fafafa' }}
                    >
                      <UserPlus size={14} /> {addingFriend ? '...' : 'Add'}
                    </button>
                  </form>

                  {friendStatus && (
                    <div
                      style={{
                        fontSize: '0.78rem',
                        marginBottom: '0.8rem',
                        color: friendStatus.type === 'error' ? '#f87171' : '#4ade80',
                      }}
                    >
                      {friendStatus.text}
                    </div>
                  )}
                </>
              )}

              {/* Overtake Coach */}
              {leaderboard.length > 1 && myRow && leaderRow && (
                <div
                  style={{
                    padding: '0.6rem 0.8rem',
                    borderRadius: '9px',
                    background: 'rgba(245, 158, 11, 0.08)',
                    border: '1px solid rgba(245, 158, 11, 0.22)',
                    fontSize: '0.78rem',
                    marginBottom: '0.9rem',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.45rem',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <TrendingUp size={14} color="#fbbf24" style={{ flexShrink: 0 }} />
                  {myRank === 1 ? (
                    <span>
                      Leading <strong style={{ color: '#fafafa' }}>{leaderboard[1].displayName}</strong>{' '}
                      by{' '}
                      <strong className="font-mono" style={{ color: '#4ade80' }}>
                        {metric === 'earnings'
                          ? `$${(myRow.periodEarnings - leaderboard[1].periodEarnings).toFixed(2)}`
                          : `${Math.round(myRow.periodMinutes - leaderboard[1].periodMinutes)}m`}
                      </strong>
                    </span>
                  ) : (
                    <span>
                      <strong className="font-mono" style={{ color: '#fbbf24' }}>
                        {metric === 'earnings'
                          ? `$${(leaderRow.periodEarnings - myRow.periodEarnings).toFixed(2)}`
                          : `${Math.ceil(leaderRow.periodMinutes - myRow.periodMinutes)}m`}
                      </strong>{' '}
                      {metric === 'earnings' && (
                        <>
                          (~
                          {Math.ceil(
                            (leaderRow.periodEarnings - myRow.periodEarnings) /
                              Math.max(0.01, settings.opiRate)
                          )}
                          m){' '}
                        </>
                      )}
                      to pass <strong style={{ color: '#fafafa' }}>{leaderRow.displayName}</strong>
                    </span>
                  )}
                </div>
              )}

              {/* Standings Rows */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                {leaderboard.map((row, idx) => {
                  const maxScore = Math.max(1, leaderRow?.score || 1);
                  const barPct = Math.min(100, (row.score / maxScore) * 100);
                  const color = colorForUser(row.uid, row.isMe);

                  return (
                    <div key={row.uid} style={{ padding: '0.2rem 0' }}>
                      <div className="flex-between" style={{ gap: '0.6rem', marginBottom: '0.4rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', minWidth: 0 }}>
                          <span
                            className="font-mono"
                            style={{
                              width: 24,
                              height: 24,
                              borderRadius: '6px',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontSize: '0.7rem',
                              fontWeight: 700,
                              ...rankBadgeStyle(idx),
                            }}
                          >
                            {idx + 1}
                          </span>

                          <div
                            className="avatar-circle"
                            style={{ width: 26, height: 26, backgroundColor: color, fontSize: '0.72rem' }}
                          >
                            {row.photoURL ? (
                              <img src={row.photoURL} alt={row.displayName} referrerPolicy="no-referrer" />
                            ) : (
                              row.displayName[0]
                            )}
                          </div>

                          <div style={{ minWidth: 0 }}>
                            <div
                              style={{
                                fontWeight: 600,
                                fontSize: '0.86rem',
                                color: '#fafafa',
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                              }}
                            >
                              {row.displayName}
                              {row.isMe && (
                                <span style={{ fontSize: '0.7rem', color: '#4ade80', marginLeft: '0.35rem' }}>
                                  you
                                </span>
                              )}
                            </div>
                            <div className="font-mono" style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                              {formatDurationCompact(row.periodSeconds)} · {row.activeDays}d
                            </div>
                          </div>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                          <div className="font-mono" style={{ fontWeight: 700, fontSize: '0.9rem', color: '#fafafa' }}>
                            {metric === 'earnings'
                              ? `$${row.periodEarnings.toFixed(2)}`
                              : `${Math.round(row.periodMinutes)}m`}
                          </div>

                          {!row.isMe && row.pairId && (
                            <button
                              onClick={() => handleRemoveFriend(row.pairId)}
                              style={{
                                background: 'none',
                                border: 'none',
                                color: 'var(--text-muted)',
                                cursor: 'pointer',
                                padding: 2,
                                display: 'flex',
                              }}
                              title="Remove contact"
                            >
                              <X size={13} />
                            </button>
                          )}
                        </div>
                      </div>

                      <div style={{ height: '5px', background: '#1c1c22', borderRadius: '999px', overflow: 'hidden' }}>
                        <div
                          style={{
                            height: '100%',
                            width: `${barPct}%`,
                            background: color,
                            borderRadius: '999px',
                            transition: 'width 0.4s ease',
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </aside>
      </div>
    </div>
  );
}
