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
  Clock,
  DollarSign,
} from 'lucide-react';
import { formatDurationHMS, formatDurationCompact } from '../utils/dateUtils';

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
  expanded,
  onToggleExpand,
  totalEarnedToday,
  totalSecondsToday,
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

  const countdownDisplay = isDailyGoalHit
    ? 'Done'
    : isCallActive
      ? formatDurationHMS(safeRemainingSec)
      : remainingTodayLabel || formatDurationCompact(safeRemainingSec);

  return (
    <div
      style={{
        fontFamily: "'Plus Jakarta Sans', system-ui, -apple-system, sans-serif",
        color: '#f8fafc',
        background: '#0e121a',
        padding: '10px 12px 9px',
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        userSelect: 'none',
      }}
    >
      {/* Compact Header Row (Minimal View) */}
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
          title={expanded ? 'Click to collapse' : 'Click to view today shift details'}
        >
          <CallStatusBadge
            isCallActive={isCallActive}
            activeCallType={activeCallType}
            isSurgeActive={isSurgeActive}
            verifyingCall={verifyingCall}
          />

          <div style={{ minWidth: 0, flex: 1 }}>
            {isCallActive ? (
              <>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'baseline',
                    gap: '6px',
                    lineHeight: 1.08,
                  }}
                >
                  <span
                    style={{
                      fontFamily: "'JetBrains Mono', ui-monospace, monospace",
                      fontSize: '1.22rem',
                      fontWeight: 800,
                      color: accentColor,
                      letterSpacing: '-0.03em',
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {formatDurationHMS(durationSeconds)}
                  </span>
                  <span
                    style={{
                      fontSize: '0.66rem',
                      fontWeight: 700,
                      color: '#cbd5e1',
                      letterSpacing: '0.02em',
                    }}
                  >
                    {activeCallType}
                    {isSurgeActive ? '⚡' : ''}
                  </span>
                </div>

                <div
                  style={{
                    fontSize: '0.7rem',
                    color: '#e2e8f0',
                    fontVariantNumeric: 'tabular-nums',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    marginTop: '2px',
                    fontFamily: "'JetBrains Mono', ui-monospace, monospace",
                  }}
                >
                  +${callWholeCents}
                  <span style={{ opacity: 0.6 }}>{callThirdDigit}</span>
                  <span style={{ color: '#94a3b8' }}>
                    {isDailyGoalHit ? ' · Shift hit' : ` · ${countdownDisplay} left`}
                  </span>
                </div>
              </>
            ) : (
              <>
                <div
                  style={{
                    fontFamily: "'JetBrains Mono', ui-monospace, monospace",
                    fontSize: '1.24rem',
                    fontWeight: 800,
                    color: accentColor,
                    lineHeight: 1.08,
                    letterSpacing: '-0.03em',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  ${todayWholeCents}
                </div>

                <div
                  style={{
                    fontSize: '0.7rem',
                    color: verifyingCall ? '#fbbf24' : '#94a3b8',
                    fontVariantNumeric: 'tabular-nums',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    marginTop: '2px',
                  }}
                >
                  {verifyingCall
                    ? `Verifying (${Math.floor(verifyingCall.elapsedSec)}s)...`
                    : isDailyGoalHit
                      ? `Today · ${formatDurationCompact(totalSecondsToday)} · Goal hit`
                      : `${formatDurationCompact(totalSecondsToday)} · ${countdownDisplay} left`}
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
            border: '1px solid rgba(148, 163, 184, 0.16)',
            background: 'rgba(255, 255, 255, 0.05)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#cbd5e1',
            cursor: 'pointer',
            flexShrink: 0,
          }}
          title={expanded ? 'Collapse' : 'Expand today details'}
          aria-label={expanded ? 'Collapse floating buddy' : 'Expand floating buddy'}
        >
          {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </button>
      </div>

      {/* Minimal-view Daily Shift Progress Bar (bar only — always visible) */}
      {!expanded && (
        <div
          style={{
            marginTop: '8px',
            height: 4,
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

      {/* Expanded Today Telemetry (Today Earned + Live Countdown Left + Daily Progress Bar) */}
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
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '7px' }}>
            {/* Earned Today */}
            <div
              style={{
                background: 'rgba(255, 255, 255, 0.04)',
                border: '1px solid rgba(148, 163, 184, 0.12)',
                borderRadius: '8px',
                padding: '7px 9px',
              }}
            >
              <div
                style={{
                  fontSize: '0.58rem',
                  color: '#94a3b8',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '3px',
                  letterSpacing: '0.06em',
                }}
              >
                <DollarSign size={10} /> TODAY EARNED
              </div>
              <div
                className="font-mono"
                style={{
                  fontSize: '0.96rem',
                  fontWeight: 800,
                  color: '#4ade80',
                  marginTop: '2px',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                ${todayWholeCents}
                {isCallActive && (
                  <span style={{ fontSize: '0.72em', opacity: 0.62 }}>{todayThirdDigit}</span>
                )}
              </div>
              <div
                style={{
                  fontSize: '0.62rem',
                  color: '#94a3b8',
                  marginTop: '2px',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {formatDurationCompact(totalSecondsToday)} worked
              </div>
            </div>

            {/* Today Left (Live Countdown + Remaining $) */}
            <div
              style={{
                background: 'rgba(255, 255, 255, 0.04)',
                border: '1px solid rgba(148, 163, 184, 0.12)',
                borderRadius: '8px',
                padding: '7px 9px',
              }}
            >
              <div
                style={{
                  fontSize: '0.58rem',
                  color: '#94a3b8',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '3px',
                  letterSpacing: '0.06em',
                }}
              >
                <Clock size={10} /> TODAY LEFT
              </div>
              <div
                className="font-mono"
                style={{
                  fontSize: '0.96rem',
                  fontWeight: 800,
                  color: isDailyGoalHit ? '#4ade80' : '#f8fafc',
                  marginTop: '2px',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {isDailyGoalHit ? 'Goal hit' : countdownDisplay}
              </div>
              <div
                className="font-mono"
                style={{
                  fontSize: '0.62rem',
                  color: isDailyGoalHit ? '#4ade80' : '#94a3b8',
                  marginTop: '2px',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {isDailyGoalHit ? 'Shift complete' : `$${remainingTodayDollars.toFixed(2)} left`}
              </div>
            </div>
          </div>

          {/* Today's Shift Progress Bar */}
          <div
            style={{
              background: 'rgba(255, 255, 255, 0.03)',
              border: '1px solid rgba(148, 163, 184, 0.12)',
              borderRadius: '8px',
              padding: '7px 9px',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: '0.67rem',
                marginBottom: '5px',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              <span style={{ fontWeight: 600, color: '#e2e8f0' }}>
                Today&apos;s Shift · {formatDurationCompact(totalSecondsToday)} / {dailyTargetLabel || `${dailyTargetHours}h`}
              </span>
              <span style={{ color: '#4ade80', fontWeight: 700 }}>{todayPct.toFixed(0)}%</span>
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

            {activeGoalLabel && (
              <div
                style={{
                  fontSize: '0.62rem',
                  color: '#94a3b8',
                  marginTop: '4px',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {activeGoalLabel}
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
                  <PhoneOff size={12} /> END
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
                border: '1px solid rgba(148, 163, 184, 0.2)',
                borderRadius: '8px',
                padding: '8px 10px',
                background: 'rgba(255, 255, 255, 0.05)',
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
  totalEarnedToday,
  totalSecondsToday,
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
    expanded: buddy.expanded,
    onToggleExpand: buddy.toggleExpand,
    totalEarnedToday,
    totalSecondsToday,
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
