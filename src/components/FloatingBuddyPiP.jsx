import React from 'react';
import { createPortal } from 'react-dom';
import {
  ExternalLink,
  ChevronDown,
  ChevronUp,
  Phone,
  PhoneOff,
  Video,
  Mic,
  Target,
  Pause,
  Play,
  Coffee,
  XCircle,
} from 'lucide-react';
import { formatDurationHMS, formatDurationCompact } from '../utils/dateUtils';
import { getStrings } from '../utils/i18n';

function CallStatusBadge({
  isCallActive,
  activeCallType,
  isSurgeActive,
  verifyingCall,
  isShiftOnline,
  onlineShiftSeconds,
  showIdleRollbackPrompt,
}) {
  const isShiftPaused = !isCallActive && !isShiftOnline && onlineShiftSeconds > 0;
  const bg = isCallActive
    ? isSurgeActive
      ? 'linear-gradient(135deg, #f59e0b, #d97706)'
      : activeCallType === 'VRI'
        ? 'linear-gradient(135deg, #8b5cf6, #6d28d9)'
        : 'linear-gradient(135deg, #10b981, #059669)'
    : verifyingCall || showIdleRollbackPrompt
      ? 'linear-gradient(135deg, #f59e0b, #d97706)'
      : '#1a2130';

  const dotColor = !isCallActive && !verifyingCall && !showIdleRollbackPrompt
    ? isShiftOnline
      ? '#4ade80'
      : isShiftPaused
        ? '#f59e0b'
        : null
    : null;

  return (
    <div
      style={{
        position: 'relative',
        width: 38,
        height: 38,
        borderRadius: '11px',
        background: bg,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
        border: isCallActive || showIdleRollbackPrompt
          ? '1px solid rgba(255, 255, 255, 0.18)'
          : isShiftPaused
            ? '1px solid rgba(245, 158, 11, 0.4)'
            : '1px solid rgba(148, 163, 184, 0.22)',
      }}
    >
      {isCallActive ? (
        activeCallType === 'VRI' ? <Video size={17} color="#fff" /> : <Mic size={17} color="#fff" />
      ) : verifyingCall ? (
        <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '0.72rem', fontWeight: 700, color: '#fff' }}>
          ...
        </span>
      ) : showIdleRollbackPrompt ? (
        <Coffee size={17} color="#0b0e14" />
      ) : (
        <span
          style={{
            fontFamily: "'JetBrains Mono', monospace",
            fontSize: '0.84rem',
            fontWeight: 700,
            color: isShiftPaused ? '#fbbf24' : '#4ade80',
          }}
        >
          $
        </span>
      )}

      {dotColor && (
        <span
          style={{
            position: 'absolute',
            right: -2,
            bottom: -2,
            width: 9,
            height: 9,
            borderRadius: '50%',
            background: dotColor,
            border: '2px solid #0e121a',
            boxShadow: `0 0 6px ${dotColor}99`,
          }}
        />
      )}
    </div>
  );
}

function BuddyCardContent({
  lang = 'en',
  expanded,
  onToggleExpand,
  totalEarnedToday,
  totalSecondsToday,
  callsCountToday = 0,
  todaySurgeBonusDollars = 0,
  onlineShiftSeconds = 0,
  isShiftOnline = false,
  waitingSeconds = 0,
  showIdleRollbackPrompt = false,
  dailyGoalDollars,
  dailyTargetHours,
  dailyTargetLabel,
  remainingTodaySeconds,
  remainingTodayLabel,
  activeGoalLabel,
  isCallActive,
  activeCallType,
  isSurgeActive,
  durationSeconds,
  currentSessionEarnings,
  verifyingCall,
  onStartManual,
  onSwitchCallType,
  onStopCall,
  onDiscardCall,
  onToggleShiftOnline,
  onTrimIdleKeepOnline,
  onTrimIdleAndPause,
  onSnoozeIdlePrompt,
  onFocusMainApp,
}) {
  const t = getStrings(lang);
  const isShiftPaused = !isShiftOnline && onlineShiftSeconds > 0;
  const accentColor = isCallActive
    ? isSurgeActive
      ? '#fbbf24'
      : activeCallType === 'VRI'
        ? '#a78bfa'
        : '#4ade80'
    : verifyingCall || showIdleRollbackPrompt
      ? '#fbbf24'
      : '#4ade80';

  const remainingTodayDollars = Math.max(0, (dailyGoalDollars || 0) - totalEarnedToday);
  const safeRemainingSec = Math.max(0, Number(remainingTodaySeconds || 0));
  const isDailyGoalHit = remainingTodayDollars <= 0.005 && safeRemainingSec <= 0;

  const todayTargetSec = Math.max(1, (dailyTargetHours || 8) * 3600);
  const todayPct = Math.min(
    100,
    Math.max(
      (totalSecondsToday / todayTargetSec) * 100,
      dailyGoalDollars > 0 ? (totalEarnedToday / dailyGoalDollars) * 100 : 0
    )
  );

  // Format live call money with 3rd fractional cent digit while call is ticking
  const callFixed3 = Math.max(0, currentSessionEarnings).toFixed(3);
  const callWholeCents = callFixed3.slice(0, -1);
  const callThirdDigit = callFixed3.slice(-1);

  const todayFixed3 = Math.max(0, totalEarnedToday).toFixed(3);
  const todayWholeCents = todayFixed3.slice(0, -1);

  // Compact Xh Ym remaining label so minimal view never shows two competing HH:MM:SS clocks
  const compactRemainingLabel = isDailyGoalHit
    ? t.buddyShiftHit
    : remainingTodayLabel || formatDurationCompact(safeRemainingSec);

  const utilPct =
    onlineShiftSeconds >= 60
      ? Math.min(100, Math.round((totalSecondsToday / onlineShiftSeconds) * 100))
      : null;
  const realPerHr =
    onlineShiftSeconds >= 60 ? totalEarnedToday / (onlineShiftSeconds / 3600) : null;

  const idleMins = Math.round(waitingSeconds / 60);
  const canShowIdleErase =
    isShiftOnline &&
    !isCallActive &&
    waitingSeconds >= 120 &&
    Boolean(onTrimIdleKeepOnline) &&
    Boolean(onTrimIdleAndPause);

  return (
    <div
      style={{
        fontFamily: "'Plus Jakarta Sans', system-ui, -apple-system, sans-serif",
        color: '#f8fafc',
        background: '#0e121a',
        padding: '9px 11px 8px',
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        userSelect: 'none',
      }}
    >
      {/* Mode-Shifting Minimal HUD: Call Timer on calls, Today's Total when idle */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
        }}
      >
        <div
          onClick={onToggleExpand}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            minWidth: 0,
            flex: 1,
            cursor: 'pointer',
            padding: '2px 0',
          }}
          title={expanded ? 'Click to collapse' : 'Click for shift breakdown, break erase & controls'}
        >
          <CallStatusBadge
            isCallActive={isCallActive}
            activeCallType={activeCallType}
            isSurgeActive={isSurgeActive}
            verifyingCall={verifyingCall}
            isShiftOnline={isShiftOnline}
            onlineShiftSeconds={onlineShiftSeconds}
            showIdleRollbackPrompt={showIdleRollbackPrompt}
          />

          <div
            style={{
              minWidth: 0,
              flex: 1,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '8px',
            }}
          >
            {isCallActive ? (
              <>
                <div style={{ minWidth: 0 }}>
                  <div
                    style={{
                      fontFamily: "'JetBrains Mono', ui-monospace, monospace",
                      fontSize: '1.42rem',
                      fontWeight: 800,
                      color: accentColor,
                      lineHeight: 1.04,
                      letterSpacing: '-0.03em',
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {formatDurationHMS(durationSeconds)}
                  </div>
                  <div
                    style={{
                      fontSize: '0.78rem',
                      fontWeight: 700,
                      color: '#f1f5f9',
                      fontVariantNumeric: 'tabular-nums',
                      whiteSpace: 'nowrap',
                      marginTop: '3px',
                      fontFamily: "'JetBrains Mono', ui-monospace, monospace",
                      display: 'flex',
                      alignItems: 'baseline',
                      gap: '5px',
                    }}
                  >
                    <span>
                      +${callWholeCents}
                      <span style={{ opacity: 0.62 }}>{callThirdDigit}</span>
                    </span>
                    <span
                      style={{
                        fontSize: '0.68rem',
                        color: isSurgeActive ? '#fbbf24' : '#94a3b8',
                        fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif",
                      }}
                    >
                      {activeCallType}
                      {isSurgeActive ? '⚡' : ''}
                    </span>
                  </div>
                </div>

                <div
                  style={{
                    textAlign: 'right',
                    flexShrink: 0,
                    paddingLeft: '6px',
                    borderLeft: '1px solid rgba(148, 163, 184, 0.14)',
                  }}
                >
                  <div
                    style={{
                      fontFamily: "'JetBrains Mono', ui-monospace, monospace",
                      fontSize: '0.98rem',
                      fontWeight: 800,
                      color: '#4ade80',
                      lineHeight: 1.08,
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    ${todayWholeCents}
                  </div>
                  <div
                    style={{
                      fontSize: '0.7rem',
                      fontWeight: 600,
                      color: isDailyGoalHit ? '#4ade80' : '#38bdf8',
                      marginTop: '3px',
                      whiteSpace: 'nowrap',
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {isDailyGoalHit ? t.buddyShiftHit : `${compactRemainingLabel} ${t.buddyLeftShort}`}
                  </div>
                </div>
              </>
            ) : (
              <>
                <div style={{ minWidth: 0 }}>
                  <div
                    style={{
                      fontFamily: "'JetBrains Mono', ui-monospace, monospace",
                      fontSize: '1.5rem',
                      fontWeight: 800,
                      color: accentColor,
                      lineHeight: 1.04,
                      letterSpacing: '-0.03em',
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    ${todayWholeCents}
                  </div>
                  <div
                    style={{
                      fontSize: '0.73rem',
                      fontWeight: 600,
                      color: verifyingCall || showIdleRollbackPrompt
                        ? '#fbbf24'
                        : isShiftPaused
                          ? '#fde68a'
                          : isShiftOnline && waitingSeconds >= 10
                            ? '#38bdf8'
                            : '#cbd5e1',
                      fontVariantNumeric: 'tabular-nums',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      marginTop: '3px',
                    }}
                  >
                    {verifyingCall
                      ? `${t.buddyVerifying} (${Math.floor(verifyingCall.elapsedSec)}s)...`
                      : showIdleRollbackPrompt
                        ? `${idleMins}m · ${t.buddyBreakPrompt}`
                        : isShiftOnline && waitingSeconds >= 10
                          ? `${t.buddyWaiting} ${formatDurationCompact(waitingSeconds)}${callsCountToday > 0 ? ` · ${callsCountToday}` : ''}`
                          : isShiftPaused
                            ? `${t.buddyPaused} · ${formatDurationCompact(totalSecondsToday)}`
                            : callsCountToday > 0
                              ? `${formatDurationCompact(totalSecondsToday)} · ${callsCountToday} ${t.buddyCalls}`
                              : `${formatDurationCompact(totalSecondsToday)} ${t.buddyWorked}`}
                  </div>
                </div>

                <div
                  style={{
                    textAlign: 'right',
                    flexShrink: 0,
                    paddingLeft: '8px',
                    borderLeft: '1px solid rgba(148, 163, 184, 0.14)',
                  }}
                >
                  <div
                    style={{
                      fontFamily: "'JetBrains Mono', ui-monospace, monospace",
                      fontSize: '1rem',
                      fontWeight: 800,
                      color: isDailyGoalHit ? '#4ade80' : '#f8fafc',
                      lineHeight: 1.08,
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {isDailyGoalHit ? t.buddyDone : compactRemainingLabel}
                  </div>
                  <div
                    style={{
                      fontSize: '0.67rem',
                      fontWeight: 600,
                      color: isDailyGoalHit ? '#4ade80' : '#94a3b8',
                      marginTop: '3px',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {isDailyGoalHit ? t.buddyShiftHit : t.buddyTalkLeft}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={onToggleExpand}
          style={{
            width: 26,
            height: 26,
            borderRadius: '7px',
            border: showIdleRollbackPrompt
              ? '1px solid rgba(251, 191, 36, 0.55)'
              : '1px solid rgba(148, 163, 184, 0.22)',
            background: showIdleRollbackPrompt
              ? 'rgba(245, 158, 11, 0.18)'
              : 'rgba(255, 255, 255, 0.06)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: showIdleRollbackPrompt ? '#fbbf24' : '#cbd5e1',
            cursor: 'pointer',
            flexShrink: 0,
          }}
          title={expanded ? 'Collapse' : 'Show shift stats, break erase & controls'}
          aria-label={expanded ? 'Collapse floating buddy' : 'Expand floating buddy'}
        >
          {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </button>
      </div>

      {/* Minimal-view Daily Shift Progress Bar (bar only — always visible) */}
      {!expanded && (
        <div
          style={{
            marginTop: '7px',
            height: 5,
            width: '100%',
            background: 'rgba(255, 255, 255, 0.09)',
            borderRadius: 999,
            overflow: 'hidden',
          }}
          title={`Today's shift: ${todayPct.toFixed(0)}%`}
        >
          <div
            style={{
              height: '100%',
              width: `${todayPct}%`,
              background: isSurgeActive || showIdleRollbackPrompt
                ? 'linear-gradient(90deg, #f59e0b, #fbbf24)'
                : 'linear-gradient(90deg, #16a34a, #4ade80)',
              borderRadius: 999,
              transition: 'width 0.3s ease',
            }}
          />
        </div>
      )}

      {/* Expanded Drawer (Deduplicated: Progress + 3-Stat Strip + Goal + Break Erase + Full Controls) */}
      {expanded && (
        <div
          style={{
            marginTop: '9px',
            paddingTop: '9px',
            borderTop: '1px solid rgba(148, 163, 184, 0.14)',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
          }}
        >
          <div
            style={{
              background: 'rgba(255, 255, 255, 0.035)',
              border: '1px solid rgba(148, 163, 184, 0.12)',
              borderRadius: '8px',
              padding: '8px 10px',
            }}
          >
            {/* Shift Target Progress + Remaining $ (no duplicate Today $ total) */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'baseline',
                marginBottom: '6px',
                gap: '6px',
                fontSize: '0.73rem',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              <span style={{ color: '#cbd5e1', fontWeight: 600 }}>
                {formatDurationCompact(totalSecondsToday)} / {dailyTargetLabel || `${dailyTargetHours}h`} ({todayPct.toFixed(0)}%)
              </span>
              <span
                className="font-mono"
                style={{
                  fontSize: '0.75rem',
                  color: isDailyGoalHit ? '#4ade80' : '#38bdf8',
                  fontWeight: 700,
                  flexShrink: 0,
                }}
              >
                {isDailyGoalHit
                  ? t.buddyShiftHit
                  : `$${remainingTodayDollars.toFixed(2)} ${t.buddyLeftShort}`}
              </span>
            </div>

            <div
              style={{
                position: 'relative',
                height: 6,
                background: 'rgba(255, 255, 255, 0.08)',
                borderRadius: 999,
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  position: 'relative',
                  height: '100%',
                  width: `${todayPct}%`,
                  background: isSurgeActive
                    ? 'linear-gradient(90deg, #f59e0b, #fbbf24)'
                    : 'linear-gradient(90deg, #16a34a, #4ade80)',
                  transition: 'width 0.3s ease',
                }}
              />
            </div>

            {!isDailyGoalHit && isCallActive && (
              <div
                className="font-mono"
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: '0.68rem',
                  color: '#94a3b8',
                  marginTop: '5px',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                <span>{isSurgeActive ? '⚡ Surge' : activeCallType}</span>
                <span style={{ color: '#f8fafc', fontWeight: 600 }}>
                  {formatDurationHMS(safeRemainingSec)} {t.buddyLeftShort}
                </span>
              </div>
            )}

            {/* Clean 3-Stat KPI Strip: Online Shift | Real $/h | Util % */}
            <div
              className="font-mono"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '5px 8px',
                fontSize: '0.69rem',
                color: '#94a3b8',
                marginTop: '7px',
                paddingTop: '6px',
                borderTop: '1px solid rgba(148, 163, 184, 0.1)',
              }}
            >
              <span>
                {isShiftPaused ? (
                  <strong style={{ color: '#fbbf24' }}>
                    {t.buddyPaused} {formatDurationCompact(onlineShiftSeconds)}
                  </strong>
                ) : onlineShiftSeconds >= 60 ? (
                  <>
                    {t.buddyOnline}:{' '}
                    <strong style={{ color: '#e2e8f0' }}>
                      {formatDurationCompact(onlineShiftSeconds)}
                    </strong>
                  </>
                ) : (
                  <span>
                    {callsCountToday} {t.buddyCalls}
                  </span>
                )}
              </span>

              {realPerHr !== null && (
                <span>
                  {t.buddyRealHr}:{' '}
                  <strong style={{ color: '#4ade80' }}>${realPerHr.toFixed(2)}/h</strong>
                </span>
              )}

              {utilPct !== null && (
                <span>
                  {t.buddyUtil}:{' '}
                  <strong style={{ color: '#38bdf8' }}>{utilPct}%</strong>
                </span>
              )}

              {todaySurgeBonusDollars >= 0.01 && (
                <span style={{ color: '#fbbf24', fontWeight: 700 }}>
                  ⚡+${todaySurgeBonusDollars.toFixed(2)}
                </span>
              )}
            </div>

            {activeGoalLabel && (
              <div
                style={{
                  fontSize: '0.71rem',
                  color: '#cbd5e1',
                  marginTop: '6px',
                  paddingTop: '6px',
                  borderTop: '1px solid rgba(148, 163, 184, 0.1)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '5px',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                <Target size={11} color="#4ade80" style={{ flexShrink: 0 }} />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {activeGoalLabel}
                </span>
              </div>
            )}
          </div>

          {/* 1-Click Stepped-Away / 15m Break Erase Bar (visible when Online & idle >= 2m) */}
          {canShowIdleErase && (
            <div
              className="font-mono"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '5px',
                padding: '6px 8px',
                borderRadius: '8px',
                background: showIdleRollbackPrompt
                  ? 'rgba(245, 158, 11, 0.16)'
                  : 'rgba(245, 158, 11, 0.08)',
                border: showIdleRollbackPrompt
                  ? '1px solid rgba(251, 191, 36, 0.5)'
                  : '1px solid rgba(251, 191, 36, 0.28)',
                fontSize: '0.68rem',
                color: '#fde68a',
                flexWrap: 'wrap',
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontWeight: 700 }}>
                <Coffee size={11} color="#fbbf24" />
                {t.eraseIdlePrefix} {idleMins}m:
              </span>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                <button
                  type="button"
                  onClick={() => onTrimIdleKeepOnline(waitingSeconds)}
                  style={{
                    border: '1px solid rgba(74, 222, 128, 0.45)',
                    background: 'rgba(34, 197, 94, 0.18)',
                    color: '#86efac',
                    borderRadius: '6px',
                    padding: '3px 7px',
                    fontSize: '0.67rem',
                    fontWeight: 700,
                    fontFamily: 'inherit',
                    cursor: 'pointer',
                  }}
                >
                  {t.backNow}
                </button>
                <button
                  type="button"
                  onClick={() => onTrimIdleAndPause(waitingSeconds)}
                  style={{
                    border: '1px solid rgba(251, 191, 36, 0.48)',
                    background: 'rgba(245, 158, 11, 0.2)',
                    color: '#fde68a',
                    borderRadius: '6px',
                    padding: '3px 7px',
                    fontSize: '0.67rem',
                    fontWeight: 700,
                    fontFamily: 'inherit',
                    cursor: 'pointer',
                  }}
                >
                  {t.pauseShort}
                </button>
                {showIdleRollbackPrompt && onSnoozeIdlePrompt && (
                  <button
                    type="button"
                    onClick={onSnoozeIdlePrompt}
                    style={{
                      border: '1px solid rgba(148, 163, 184, 0.3)',
                      background: 'rgba(255, 255, 255, 0.06)',
                      color: '#cbd5e1',
                      borderRadius: '6px',
                      padding: '3px 6px',
                      fontSize: '0.66rem',
                      fontWeight: 600,
                      fontFamily: 'inherit',
                      cursor: 'pointer',
                    }}
                    title="Keep as waiting in slow queue (snooze 30m)"
                  >
                    ×
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Action Buttons Row */}
          <div style={{ display: 'flex', gap: '6px' }}>
            {isCallActive ? (
              <>
                <button
                  type="button"
                  onClick={onStopCall}
                  style={{
                    flex: 1,
                    border: 'none',
                    borderRadius: '8px',
                    padding: '8px 8px',
                    background: '#ef4444',
                    color: '#fff',
                    fontWeight: 700,
                    fontSize: '0.72rem',
                    fontFamily: 'inherit',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 5,
                  }}
                >
                  <PhoneOff size={12} /> {t.buddyEndCall}
                </button>
                {onSwitchCallType && (
                  <button
                    type="button"
                    onClick={() => onSwitchCallType(activeCallType === 'OPI' ? 'VRI' : 'OPI')}
                    style={{
                      border: `1px solid ${activeCallType === 'VRI' ? '#a78bfa' : 'rgba(74, 222, 128, 0.45)'}`,
                      borderRadius: '8px',
                      padding: '8px 9px',
                      background:
                        activeCallType === 'VRI'
                          ? 'rgba(167, 139, 250, 0.18)'
                          : 'rgba(34, 197, 94, 0.14)',
                      color: '#f8fafc',
                      fontWeight: 700,
                      fontSize: '0.7rem',
                      fontFamily: 'inherit',
                      cursor: 'pointer',
                    }}
                    title="Toggle OPI / VRI"
                  >
                    {activeCallType === 'VRI' ? 'VRI' : 'OPI'}
                  </button>
                )}
                {onDiscardCall && (
                  <button
                    type="button"
                    onClick={onDiscardCall}
                    style={{
                      border: '1px solid rgba(239, 68, 68, 0.4)',
                      borderRadius: '8px',
                      padding: '8px 8px',
                      background: 'rgba(239, 68, 68, 0.12)',
                      color: '#fca5a5',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                    title="Discard accidental / ghost call without logging"
                    aria-label="Discard active call"
                  >
                    <XCircle size={13} />
                  </button>
                )}
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => onStartManual('OPI')}
                  style={{
                    flex: 1,
                    border: 'none',
                    borderRadius: '8px',
                    padding: '8px 8px',
                    background: '#16a34a',
                    color: '#fff',
                    fontWeight: 700,
                    fontSize: '0.71rem',
                    fontFamily: 'inherit',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 4,
                  }}
                >
                  <Phone size={12} /> {t.buddyStartCall}
                </button>
                {onToggleShiftOnline && (
                  <button
                    type="button"
                    onClick={onToggleShiftOnline}
                    style={{
                      border: isShiftOnline
                        ? '1px solid rgba(245, 158, 11, 0.48)'
                        : '1px solid rgba(74, 222, 128, 0.42)',
                      borderRadius: '8px',
                      padding: '8px 9px',
                      background: isShiftOnline
                        ? 'rgba(245, 158, 11, 0.14)'
                        : 'rgba(34, 197, 94, 0.12)',
                      color: isShiftOnline ? '#fde68a' : '#86efac',
                      fontWeight: 700,
                      fontSize: '0.7rem',
                      fontFamily: 'inherit',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 4,
                    }}
                    title={isShiftOnline ? 'Pause online shift timer' : 'Start or resume online shift timer'}
                  >
                    {isShiftOnline ? <Pause size={11} /> : <Play size={11} />}
                    {isShiftOnline
                      ? t.buddyPause
                      : isShiftPaused
                        ? t.buddyResume
                        : t.buddyStartShift}
                  </button>
                )}
              </>
            )}

            <button
              type="button"
              onClick={onFocusMainApp}
              style={{
                border: '1px solid rgba(148, 163, 184, 0.24)',
                borderRadius: '8px',
                padding: '8px 9px',
                background: 'rgba(255, 255, 255, 0.06)',
                color: '#e2e8f0',
                fontWeight: 600,
                fontSize: '0.71rem',
                fontFamily: 'inherit',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 4,
              }}
            >
              <ExternalLink size={12} /> APP
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function FloatingBuddyRenderer({
  buddy,
  lang = 'en',
  totalEarnedToday,
  totalSecondsToday,
  callsCountToday = 0,
  todaySurgeBonusDollars = 0,
  onlineShiftSeconds = 0,
  isShiftOnline = false,
  waitingSeconds = 0,
  showIdleRollbackPrompt = false,
  dailyGoalDollars = 52.8,
  dailyTargetHours = 8,
  dailyTargetLabel = '8h',
  remainingTodaySeconds = 0,
  remainingTodayLabel = '',
  activeGoalLabel = '',
  isCallActive,
  activeCallType,
  isSurgeActive = false,
  durationSeconds,
  currentSessionEarnings,
  verifyingCall,
  onStartManual,
  onSwitchCallType,
  onStopCall,
  onDiscardCall,
  onToggleShiftOnline,
  onTrimIdleKeepOnline,
  onTrimIdleAndPause,
  onSnoozeIdlePrompt,
}) {
  const focusMain = () => window.focus();

  const sharedProps = {
    lang,
    expanded: buddy.expanded,
    onToggleExpand: buddy.toggleExpand,
    totalEarnedToday,
    totalSecondsToday,
    callsCountToday,
    todaySurgeBonusDollars,
    onlineShiftSeconds,
    isShiftOnline,
    waitingSeconds,
    showIdleRollbackPrompt,
    dailyGoalDollars,
    dailyTargetHours,
    dailyTargetLabel,
    remainingTodaySeconds,
    remainingTodayLabel,
    activeGoalLabel,
    isCallActive,
    activeCallType,
    isSurgeActive,
    durationSeconds,
    currentSessionEarnings,
    verifyingCall,
    onStartManual,
    onSwitchCallType,
    onStopCall,
    onDiscardCall,
    onToggleShiftOnline,
    onTrimIdleKeepOnline,
    onTrimIdleAndPause,
    onSnoozeIdlePrompt,
  };

  if (buddy.pipWindow) {
    return createPortal(
      <BuddyCardContent {...sharedProps} onFocusMainApp={focusMain} />,
      buddy.pipWindow.document.body
    );
  }

  if (buddy.inPageFallbackOpen) {
    return (
      <div
        style={{
          position: 'fixed',
          bottom: 20,
          right: 20,
          width: buddy.expanded ? 348 : 330,
          borderRadius: 14,
          overflow: 'hidden',
          boxShadow: '0 18px 42px rgba(0, 0, 0, 0.72)',
          border: '1px solid rgba(148, 163, 184, 0.24)',
          zIndex: 950,
          transition: 'width 0.2s ease',
        }}
      >
        <BuddyCardContent
          {...sharedProps}
          onFocusMainApp={() => buddy.setInPageFallbackOpen(false)}
        />
      </div>
    );
  }

  return null;
}
