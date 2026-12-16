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
} from 'lucide-react';
import { formatDurationHMS, formatDurationCompact } from '../utils/dateUtils';
import { getStrings } from '../utils/i18n';

function CallStatusBadge({ isCallActive, activeCallType, isSurgeActive, verifyingCall }) {
  const bg = isCallActive
    ? isSurgeActive
      ? 'linear-gradient(135deg, #f59e0b, #d97706)'
      : activeCallType === 'VRI'
        ? 'linear-gradient(135deg, #8b5cf6, #6d28d9)'
        : 'linear-gradient(135deg, #10b981, #059669)'
    : verifyingCall
      ? 'linear-gradient(135deg, #f59e0b, #d97706)'
      : '#1a2130';

  return (
    <div
      style={{
        width: 38,
        height: 38,
        borderRadius: '11px',
        background: bg,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
        border: isCallActive
          ? '1px solid rgba(255, 255, 255, 0.18)'
          : '1px solid rgba(148, 163, 184, 0.22)',
      }}
    >
      {isCallActive ? (
        activeCallType === 'VRI' ? <Video size={17} color="#fff" /> : <Mic size={17} color="#fff" />
      ) : verifyingCall ? (
        <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '0.72rem', fontWeight: 700, color: '#fff' }}>
          ...
        </span>
      ) : (
        <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '0.82rem', fontWeight: 700, color: '#4ade80' }}>
          $
        </span>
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
  onFocusMainApp,
}) {
  const t = getStrings(lang);
  const accentColor = isCallActive
    ? isSurgeActive
      ? '#fbbf24'
      : activeCallType === 'VRI'
        ? '#a78bfa'
        : '#4ade80'
    : verifyingCall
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
  const todayThirdDigit = todayFixed3.slice(-1);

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
          title={expanded ? 'Click to collapse' : 'Click for today total, shift breakdown & controls'}
        >
          <CallStatusBadge
            isCallActive={isCallActive}
            activeCallType={activeCallType}
            isSurgeActive={isSurgeActive}
            verifyingCall={verifyingCall}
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
                      fontSize: '1.44rem',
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
                    {isDailyGoalHit ? 'Shift hit ✓' : `${compactRemainingLabel} left`}
                  </div>
                </div>
              </>
            ) : (
              <>
                <div style={{ minWidth: 0 }}>
                  <div
                    style={{
                      fontFamily: "'JetBrains Mono', ui-monospace, monospace",
                      fontSize: '1.52rem',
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
                      fontSize: '0.74rem',
                      fontWeight: 600,
                      color: verifyingCall
                        ? '#fbbf24'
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
                      ? `Verifying (${Math.floor(verifyingCall.elapsedSec)}s)...`
                      : isShiftOnline && waitingSeconds >= 10
                        ? `${t.buddyWaiting} ${formatDurationCompact(waitingSeconds)}${callsCountToday > 0 ? ` · ${callsCountToday}` : ''}`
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
                      fontSize: '1.02rem',
                      fontWeight: 800,
                      color: isDailyGoalHit ? '#4ade80' : '#f8fafc',
                      lineHeight: 1.08,
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {isDailyGoalHit ? 'Done ✓' : compactRemainingLabel}
                  </div>
                  <div
                    style={{
                      fontSize: '0.68rem',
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
            border: '1px solid rgba(148, 163, 184, 0.22)',
            background: 'rgba(255, 255, 255, 0.06)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#cbd5e1',
            cursor: 'pointer',
            flexShrink: 0,
          }}
          title={expanded ? 'Collapse' : 'Show today total, shift breakdown & controls'}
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
              background: isSurgeActive
                ? 'linear-gradient(90deg, #f59e0b, #fbbf24)'
                : 'linear-gradient(90deg, #16a34a, #4ade80)',
              borderRadius: 999,
              transition: 'width 0.3s ease',
            }}
          />
        </div>
      )}

      {/* Expanded Drawer: Today's Total + Exact Shift Progress & $ Left + Active Goal + Controls */}
      {expanded && (
        <div
          style={{
            marginTop: '10px',
            paddingTop: '10px',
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
            {/* Today's Running Total + Remaining $ */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'baseline',
                marginBottom: '6px',
                gap: '6px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'baseline', gap: '6px' }}>
                <span style={{ fontSize: '0.7rem', color: '#94a3b8', letterSpacing: '0.05em', fontWeight: 700 }}>
                  TODAY
                </span>
                <span
                  className="font-mono"
                  style={{ fontSize: '1.12rem', fontWeight: 800, color: '#4ade80', fontVariantNumeric: 'tabular-nums' }}
                >
                  ${todayWholeCents}
                  {isCallActive && (
                    <span style={{ fontSize: '0.72em', opacity: 0.62 }}>{todayThirdDigit}</span>
                  )}
                </span>
                {isSurgeActive && (
                  <span style={{ fontSize: '0.7rem', fontWeight: 700, color: '#fbbf24' }}>
                    ⚡ Surge
                  </span>
                )}
              </div>

              <span
                className="font-mono"
                style={{
                  fontSize: '0.78rem',
                  color: isDailyGoalHit ? '#4ade80' : '#38bdf8',
                  fontWeight: 700,
                  flexShrink: 0,
                }}
              >
                {isDailyGoalHit ? 'Goal hit ✓' : `$${remainingTodayDollars.toFixed(2)} left`}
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

            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: '0.72rem',
                color: '#cbd5e1',
                marginTop: '6px',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              <span>
                {formatDurationCompact(totalSecondsToday)} / {dailyTargetLabel || `${dailyTargetHours}h`} ({todayPct.toFixed(0)}%)
              </span>
              {!isDailyGoalHit && isCallActive && (
                <span className="font-mono" style={{ color: '#f8fafc', fontWeight: 600 }}>
                  {formatDurationHMS(safeRemainingSec)} left
                </span>
              )}
            </div>

            {(realPerHr !== null || todaySurgeBonusDollars >= 0.01 || callsCountToday > 0) && (
              <div
                className="font-mono"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '6px 10px',
                  fontSize: '0.69rem',
                  color: '#94a3b8',
                  marginTop: '6px',
                  paddingTop: '5px',
                  borderTop: '1px solid rgba(148, 163, 184, 0.1)',
                }}
              >
                {realPerHr !== null && (
                  <span>
                    {t.buddyRealHr}: <strong style={{ color: '#4ade80' }}>${realPerHr.toFixed(2)}/h</strong>
                  </span>
                )}
                {utilPct !== null && (
                  <span>
                    {t.buddyUtil}: <strong style={{ color: '#38bdf8' }}>{utilPct}%</strong>
                  </span>
                )}
                {callsCountToday > 0 && (
                  <span>
                    {callsCountToday} {t.buddyCalls}
                  </span>
                )}
                {todaySurgeBonusDollars >= 0.01 && (
                  <span style={{ color: '#fbbf24', fontWeight: 600 }}>
                    ⚡ +${todaySurgeBonusDollars.toFixed(2)}
                  </span>
                )}
              </div>
            )}

            {activeGoalLabel && (
              <div
                style={{
                  fontSize: '0.72rem',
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
                  <PhoneOff size={12} /> END CALL
                </button>
                {onSwitchCallType && (
                  <button
                    type="button"
                    onClick={() => onSwitchCallType(activeCallType === 'OPI' ? 'VRI' : 'OPI')}
                    style={{
                      border: `1px solid ${activeCallType === 'VRI' ? '#a78bfa' : 'rgba(74, 222, 128, 0.45)'}`,
                      borderRadius: '8px',
                      padding: '8px 10px',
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
              </>
            ) : (
              <button
                type="button"
                onClick={() => onStartManual('OPI')}
                style={{
                  flex: 1,
                  border: 'none',
                  borderRadius: '8px',
                  padding: '8px 10px',
                  background: '#16a34a',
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
                <Phone size={12} /> START CALL
              </button>
            )}

            <button
              type="button"
              onClick={onFocusMainApp}
              style={{
                border: '1px solid rgba(148, 163, 184, 0.24)',
                borderRadius: '8px',
                padding: '8px 10px',
                background: 'rgba(255, 255, 255, 0.06)',
                color: '#e2e8f0',
                fontWeight: 600,
                fontSize: '0.72rem',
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
          width: buddy.expanded ? 336 : 324,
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
