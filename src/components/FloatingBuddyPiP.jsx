import React from 'react';
import { createPortal } from 'react-dom';
import {
  ExternalLink,
  ChevronDown,
  ChevronUp,
  Phone,
  PhoneOff,
  Wallet,
  Video,
  Mic,
  TrendingUp,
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
  activePeriodEarned,
  projectedPaycheck,
  goalHitLabel,
  paycheckGoal,
  dailyGoalDollars,
  cycleLabel,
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

  const paycheckPct =
    paycheckGoal > 0 ? Math.min(100, (activePeriodEarned / paycheckGoal) * 100) : 100;
  const projectedPct =
    paycheckGoal > 0 && projectedPaycheck != null
      ? Math.min(100, (projectedPaycheck / paycheckGoal) * 100)
      : paycheckPct;

  const remainingTodayDollars = Math.max(0, (dailyGoalDollars || 0) - totalEarnedToday);
  const roundedDelta =
    projectedPaycheck != null ? Math.round(projectedPaycheck - paycheckGoal) : null;

  // Format live money with 3rd fractional cent digit while call is ticking
  const fixed3 = Math.max(0, totalEarnedToday).toFixed(3);
  const wholeAndCents = fixed3.slice(0, -1);
  const thirdDigit = fixed3.slice(-1);

  return (
    <div
      style={{
        fontFamily: "'Plus Jakarta Sans', system-ui, -apple-system, sans-serif",
        color: '#f8fafc',
        background: '#0e121a',
        padding: '10px 12px',
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        userSelect: 'none',
      }}
    >
      {/* Compact Header Row */}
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
          title={expanded ? 'Click to collapse' : 'Click to view paycheck projection'}
        >
          <CallStatusBadge
            isCallActive={isCallActive}
            activeCallType={activeCallType}
            isSurgeActive={isSurgeActive}
            verifyingCall={verifyingCall}
          />

          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontFamily: "'JetBrains Mono', ui-monospace, monospace",
                fontSize: '1.28rem',
                fontWeight: 800,
                color: accentColor,
                lineHeight: 1.08,
                letterSpacing: '-0.03em',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              ${wholeAndCents}
              {isCallActive && (
                <span style={{ fontSize: '0.72em', opacity: 0.62 }}>{thirdDigit}</span>
              )}
            </div>

            <div
              style={{
                fontSize: '0.7rem',
                color: isCallActive
                  ? '#e2e8f0'
                  : verifyingCall
                    ? '#fbbf24'
                    : '#94a3b8',
                fontVariantNumeric: 'tabular-nums',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                marginTop: '2px',
              }}
            >
              {isCallActive
                ? `${activeCallType}${isSurgeActive ? '⚡' : ''} · ${formatDurationHMS(
                    durationSeconds
                  )} (+$${currentSessionEarnings.toFixed(2)})`
                : verifyingCall
                  ? `Verifying (${Math.floor(verifyingCall.elapsedSec)}s)...`
                  : `Today · ${formatDurationCompact(totalSecondsToday)} · Proj $${
                      projectedPaycheck != null ? Math.round(projectedPaycheck) : '—'
                    }`}
            </div>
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
          title={expanded ? 'Collapse' : 'Expand paycheck details'}
          aria-label={expanded ? 'Collapse floating buddy' : 'Expand floating buddy'}
        >
          {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </button>
      </div>

      {/* Expanded Telemetry */}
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
                  gap: '4px',
                  letterSpacing: '0.06em',
                }}
              >
                <TrendingUp size={10} /> PROJ PAYCHECK
              </div>
              <div
                style={{
                  fontSize: '0.96rem',
                  fontWeight: 800,
                  color: '#f8fafc',
                  marginTop: '2px',
                  fontVariantNumeric: 'tabular-nums',
                  display: 'flex',
                  alignItems: 'baseline',
                  gap: '5px',
                  flexWrap: 'wrap',
                }}
              >
                <span className="font-mono">
                  ${projectedPaycheck != null ? Math.round(projectedPaycheck) : '—'}
                </span>
                {roundedDelta !== null && (
                  <span
                    style={{
                      fontSize: '0.64rem',
                      fontWeight: 600,
                      color: roundedDelta >= 0 ? '#4ade80' : '#fbbf24',
                    }}
                  >
                    {roundedDelta === 0
                      ? 'On target'
                      : roundedDelta > 0
                        ? `+$${roundedDelta} over`
                        : `$${Math.abs(roundedDelta)} short`}
                  </span>
                )}
              </div>
            </div>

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
                  letterSpacing: '0.06em',
                }}
              >
                TODAY LEFT
              </div>
              <div
                className="font-mono"
                style={{
                  fontSize: '0.96rem',
                  fontWeight: 800,
                  color: remainingTodayDollars <= 0 ? '#4ade80' : '#f8fafc',
                  marginTop: '2px',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {remainingTodayDollars <= 0
                  ? 'Goal hit'
                  : `$${remainingTodayDollars.toFixed(2)}`}
              </div>
            </div>
          </div>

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
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontWeight: 600 }}>
                <Wallet size={11} color={accentColor} />
                {cycleLabel}: ${activePeriodEarned.toFixed(0)} / ${paycheckGoal.toFixed(0)}
              </span>
              <span style={{ color: '#4ade80', fontWeight: 700 }}>{paycheckPct.toFixed(0)}%</span>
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
                  position: 'absolute',
                  inset: 0,
                  width: `${projectedPct}%`,
                  background: 'rgba(56, 189, 248, 0.3)',
                  transition: 'width 0.3s ease',
                }}
              />
              <div
                style={{
                  position: 'relative',
                  height: '100%',
                  width: `${paycheckPct}%`,
                  background: 'linear-gradient(90deg, #10b981, #38bdf8)',
                  transition: 'width 0.3s ease',
                }}
              />
            </div>

            {goalHitLabel && (
              <div
                style={{
                  fontSize: '0.62rem',
                  color: '#94a3b8',
                  marginTop: '4px',
                }}
              >
                {goalHitLabel}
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
  activePeriodEarned = 0,
  projectedPaycheck = null,
  goalHitLabel = '',
  paycheckGoal = 500,
  dailyGoalDollars = 52.8,
  cycleLabel = '14d Paycheck',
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
    activePeriodEarned,
    projectedPaycheck,
    goalHitLabel,
    paycheckGoal,
    dailyGoalDollars,
    cycleLabel,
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
