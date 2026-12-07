import React, { useState } from 'react';
import {
  X,
  Copy,
  Check,
  Download,
  Cpu,
  ShieldCheck,
  Puzzle,
  ChevronDown,
  ExternalLink,
  RefreshCw,
} from 'lucide-react';

export function BridgeSetupModal({
  bridgeConnected,
  bridgeInfo,
  isAutoArmed = true,
  localWinBridgeEnabled = false,
  onToggleLocalWinBridge,
  onToggleAutoArmed,
  onClose,
}) {
  const [copiedPs, setCopiedPs] = useState(false);
  const [clickedInstall, setClickedInstall] = useState(false);

  const edgeStoreUrl =
    import.meta.env.VITE_EDGE_STORE_URL ||
    'https://microsoftedge.microsoft.com/addons/detail/ggocobahbhodlbehbgaknimbkhbajoce';
  const isExtConnected = bridgeConnected && bridgeInfo?.source === 'extension';
  const watchedTabsCount = Number(bridgeInfo?.watchedTabsCount || 0);
  const scriptUrl = `${window.location.origin}/Start-PropioAutoBridge.ps1`;
  const oneLiner = `powershell -NoProfile -ExecutionPolicy Bypass -Command "irm '${scriptUrl}' | iex"`;

  const copyText = async (txt, setFlag) => {
    try {
      await navigator.clipboard.writeText(txt);
      setFlag(true);
      setTimeout(() => setFlag(false), 2500);
    } catch {
      // Fallback ignored
    }
  };

  const handleRefreshAfterInstall = () => {
    try {
      sessionStorage.setItem('propio_post_install_check', '1');
    } catch {
      // Ignore storage errors
    }
    window.location.reload();
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content card" onClick={(e) => e.stopPropagation()}>
        <div className="flex-between" style={{ marginBottom: '0.85rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
            <Cpu size={20} color="#38bdf8" />
            <h3 style={{ margin: 0, fontSize: '1.12rem' }}>Hands-Free Auto-Sensor</h3>
          </div>
          <button
            onClick={onClose}
            className="btn-ghost"
            style={{ border: 'none', borderRadius: '8px', padding: '0.35rem', cursor: 'pointer' }}
            aria-label="Close auto-detection modal"
          >
            <X size={18} />
          </button>
        </div>

        {/* Live Status Banner (when already connected) */}
        {bridgeConnected && (
          <div
            style={{
              padding: '0.75rem 0.9rem',
              borderRadius: '10px',
              marginBottom: '0.95rem',
              background: 'rgba(16, 185, 129, 0.12)',
              border: '1px solid rgba(16, 185, 129, 0.35)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.45rem',
            }}
          >
            <div className="flex-between" style={{ gap: '0.75rem', flexWrap: 'wrap' }}>
              <div style={{ color: isAutoArmed ? '#34d399' : '#fbbf24', fontWeight: 700, fontSize: '0.84rem' }}>
                {!isAutoArmed
                  ? '⏸ Auto-Tracking Paused'
                  : isExtConnected
                    ? `✓ Connected (${bridgeInfo?.version || 'v1.0.3'})`
                    : `✓ Windows Bridge Connected`}
              </div>
              {onToggleAutoArmed && (
                <button
                  type="button"
                  onClick={onToggleAutoArmed}
                  className="btn btn-ghost"
                  style={{ padding: '0.3rem 0.65rem', fontSize: '0.76rem' }}
                >
                  {isAutoArmed ? 'Pause Auto' : 'Resume Auto'}
                </button>
              )}
            </div>
            {isExtConnected && isAutoArmed && (
              <div style={{ fontSize: '0.76rem', color: watchedTabsCount > 0 ? '#86efac' : '#fde68a' }}>
                {watchedTabsCount > 0
                  ? `✓ Portal tab detected (${watchedTabsCount}) — ready for your next call.`
                  : 'Portal tab not detected yet — open or press F5 on your portal tab once.'}
              </div>
            )}
          </div>
        )}

        {/* PRIMARY: Compact Visual 3-Step Edge Extension Card */}
        <div
          style={{
            padding: '0.95rem 1.05rem',
            borderRadius: '12px',
            background: 'var(--bg-well)',
            border: '1px solid rgba(56, 189, 248, 0.28)',
            marginBottom: '0.9rem',
          }}
        >
          <div className="flex-between" style={{ marginBottom: '0.75rem', gap: '0.5rem', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <Puzzle size={16} color="#4ade80" />
              <span style={{ fontSize: '0.9rem', fontWeight: 700, color: '#f8fafc' }}>
                Microsoft Edge Extension
              </span>
            </div>
            <span
              className="font-mono"
              style={{
                fontSize: '0.67rem',
                fontWeight: 700,
                padding: '0.16rem 0.5rem',
                borderRadius: '999px',
                background: 'rgba(34, 197, 94, 0.14)',
                color: '#4ade80',
                border: '1px solid rgba(74, 222, 128, 0.3)',
              }}
            >
              FREE · SAFE ON HOLDS &amp; MUTE
            </span>
          </div>

          {/* Crisp 3-step visual strip (zero text walls) */}
          {!bridgeConnected && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, 1fr)',
                gap: '0.45rem',
                marginBottom: '0.85rem',
              }}
            >
              {[
                { n: '1', label: 'Install in Edge', done: clickedInstall },
                { n: '2', label: 'Refresh tracker', done: false },
                { n: '3', label: 'Refresh portal', done: false },
              ].map((step) => (
                <div
                  key={step.n}
                  style={{
                    padding: '0.5rem 0.55rem',
                    borderRadius: '8px',
                    background: step.done ? 'rgba(34, 197, 94, 0.1)' : 'rgba(255, 255, 255, 0.03)',
                    border: step.done
                      ? '1px solid rgba(74, 222, 128, 0.35)'
                      : '1px solid var(--border-subtle)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    fontSize: '0.73rem',
                    fontWeight: 600,
                    color: step.done ? '#86efac' : '#e2e8f0',
                  }}
                >
                  <span
                    className="font-mono"
                    style={{
                      width: 18,
                      height: 18,
                      borderRadius: '999px',
                      background: step.done ? '#22c55e' : 'rgba(56, 189, 248, 0.16)',
                      color: step.done ? '#06120a' : '#38bdf8',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '0.68rem',
                      fontWeight: 800,
                      flexShrink: 0,
                    }}
                  >
                    {step.done ? '✓' : step.n}
                  </span>
                  <span>{step.label}</span>
                </div>
              ))}
            </div>
          )}

          {!bridgeConnected && clickedInstall ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
              <button
                type="button"
                onClick={handleRefreshAfterInstall}
                className="btn btn-primary"
                style={{ width: '100%', fontSize: '0.85rem' }}
              >
                <RefreshCw size={15} /> Step 2: Refresh &amp; Connect Now
              </button>
              <div className="flex-between" style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
                <span>Tip: pin the sensor via Edge&apos;s 🧩 toolbar icon</span>
                <a
                  href={edgeStoreUrl}
                  target="_blank"
                  rel="noreferrer"
                  style={{ color: '#38bdf8', textDecoration: 'none', fontWeight: 600 }}
                >
                  Re-open Store
                </a>
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
              <a
                href={edgeStoreUrl}
                target="_blank"
                rel="noreferrer"
                onClick={() => setClickedInstall(true)}
                className="btn btn-primary"
                style={{ width: '100%', textDecoration: 'none', fontSize: '0.85rem' }}
              >
                <ExternalLink size={15} />{' '}
                {bridgeConnected ? 'View on Microsoft Edge Add-ons' : 'Step 1: Install Free in Edge Store'}
              </a>

              <details style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
                <summary style={{ cursor: 'pointer', listStyle: 'none', textAlign: 'center' }}>
                  Manual install (.zip) ▾
                </summary>
                <div style={{ marginTop: '0.45rem', textAlign: 'center' }}>
                  <a
                    href="/propio-edge-extension.zip"
                    download="interpreter-auto-call-sensor.zip"
                    className="ghost-action"
                    style={{ justifyContent: 'center', fontSize: '0.75rem' }}
                  >
                    <Download size={13} /> Download unpacked .zip (v1.0.3)
                  </a>
                </div>
              </details>
            </div>
          )}

          <div
            style={{
              marginTop: '0.75rem',
              paddingTop: '0.65rem',
              borderTop: '1px solid var(--border-subtle)',
              display: 'flex',
              gap: '0.45rem',
              alignItems: 'center',
              fontSize: '0.73rem',
              color: 'var(--text-muted)',
            }}
          >
            <ShieldCheck size={14} color="#4ade80" style={{ flexShrink: 0 }} />
            <span>Zero audio/video recorded · syncs automatically to your portal timer.</span>
          </div>
        </div>

        {/* SECONDARY: Collapsible Windows PowerShell Bridge */}
        <details
          style={{
            borderRadius: '10px',
            border: '1px solid var(--border-subtle)',
            padding: '0.6rem 0.85rem',
            background: 'rgba(255, 255, 255, 0.02)',
          }}
        >
          <summary
            style={{
              cursor: 'pointer',
              fontSize: '0.76rem',
              fontWeight: 600,
              color: 'var(--text-muted)',
              display: 'flex',
              alignItems: 'center',
              gap: '0.4rem',
              listStyle: 'none',
            }}
          >
            <ChevronDown size={13} /> Alternative: Windows Local Bridge (PowerShell)
          </summary>

          <div style={{ marginTop: '0.65rem', fontSize: '0.76rem', color: 'var(--text-muted)' }}>
            {onToggleLocalWinBridge && (
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  marginBottom: '0.6rem',
                  color: '#cbd5e1',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={localWinBridgeEnabled}
                  onChange={(e) => onToggleLocalWinBridge(e.target.checked)}
                />
                <span>Enable local Windows bridge polling (127.0.0.1:47832)</span>
              </label>
            )}

            <div style={{ display: 'flex', gap: '0.45rem', alignItems: 'center' }}>
              <code
                className="font-mono"
                style={{
                  flex: 1,
                  fontSize: '0.68rem',
                  padding: '0.45rem 0.55rem',
                  borderRadius: '7px',
                  background: '#090d14',
                  border: '1px solid var(--border-subtle)',
                  color: '#38bdf8',
                  overflowX: 'auto',
                  whiteSpace: 'nowrap',
                }}
              >
                {oneLiner}
              </code>
              <button
                type="button"
                onClick={() => copyText(oneLiner, setCopiedPs)}
                className="btn btn-ghost"
                style={{ padding: '0.4rem 0.6rem', fontSize: '0.72rem', flexShrink: 0 }}
              >
                {copiedPs ? <Check size={13} color="#4ade80" /> : <Copy size={13} />}
              </button>
            </div>
          </div>
        </details>
      </div>
    </div>
  );
}
