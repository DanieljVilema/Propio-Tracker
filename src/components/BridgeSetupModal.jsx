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
  const [copiedEdgeUrl, setCopiedEdgeUrl] = useState(false);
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

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content card" onClick={(e) => e.stopPropagation()}>
        <div className="flex-between" style={{ marginBottom: '0.85rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
            <Cpu size={20} color="#38bdf8" />
            <h3 style={{ margin: 0, fontSize: '1.15rem' }}>Hands-Free Call Detection</h3>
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

        {/* Live Status Banner */}
        <div
          style={{
            padding: '0.75rem 0.9rem',
            borderRadius: '10px',
            marginBottom: '1rem',
            background: bridgeConnected ? 'rgba(16, 185, 129, 0.12)' : 'rgba(56, 189, 248, 0.08)',
            border: bridgeConnected
              ? '1px solid rgba(16, 185, 129, 0.35)'
              : '1px solid rgba(56, 189, 248, 0.25)',
            fontSize: '0.84rem',
            lineHeight: 1.45,
          }}
        >
          {bridgeConnected ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
              <div className="flex-between" style={{ gap: '0.75rem', flexWrap: 'wrap' }}>
                <div style={{ color: isAutoArmed ? '#34d399' : '#fbbf24', fontWeight: 600 }}>
                  {!isAutoArmed
                    ? '⏸️ Auto-Tracking Paused — Calls will not auto-start'
                    : isExtConnected
                      ? `✅ Edge Auto-Sensor Connected (${bridgeInfo?.version || 'v1.0.3'})`
                      : `✅ Windows Local Bridge Connected (${bridgeInfo?.version || 'v2.0'})`}
                </div>
                {onToggleAutoArmed && (
                  <button
                    type="button"
                    onClick={onToggleAutoArmed}
                    className="btn btn-ghost"
                    style={{ padding: '0.32rem 0.68rem', fontSize: '0.77rem' }}
                  >
                    {isAutoArmed ? 'Pause Auto' : 'Resume Auto'}
                  </button>
                )}
              </div>
              {isExtConnected && isAutoArmed && (
                <div style={{ fontSize: '0.77rem', color: watchedTabsCount > 0 ? '#86efac' : '#fde68a' }}>
                  {watchedTabsCount > 0
                    ? `Watching ${watchedTabsCount} open interpreter portal ${watchedTabsCount === 1 ? 'tab' : 'tabs'} — ready for your next OPI or VRI call.`
                    : 'Next step: open (or press F5 to refresh) your interpreter portal tab once so calls connect automatically.'}
                </div>
              )}
            </div>
          ) : (
            <div style={{ color: 'var(--text-secondary)' }}>
              <strong style={{ color: '#38bdf8' }}>30-second setup:</strong> Add the free{' '}
              <strong style={{ color: 'var(--text-primary)' }}>Microsoft Edge Extension</strong>{' '}
              below so OPI &amp; VRI calls start and stop automatically while staying immune to silent holds &amp; mute.
            </div>
          )}
        </div>

        {/* PRIMARY: Microsoft Edge Auto-Sensor */}
        <div
          style={{
            padding: '0.95rem 1.05rem',
            borderRadius: '12px',
            background: 'var(--bg-well)',
            border: '1px solid rgba(56, 189, 248, 0.28)',
            marginBottom: '0.95rem',
          }}
        >
          <div className="flex-between" style={{ marginBottom: '0.6rem', gap: '0.5rem', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <Puzzle size={16} color="#4ade80" />
              <span style={{ fontSize: '0.9rem', fontWeight: 700, color: '#f8fafc' }}>
                Microsoft Edge Auto-Sensor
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
              $0 · SURVIVES HOLDS &amp; MUTE
            </span>
          </div>

          <ul
            style={{
              margin: '0 0 0.85rem',
              paddingLeft: '1.15rem',
              fontSize: '0.79rem',
              color: 'var(--text-secondary)',
              lineHeight: 1.6,
            }}
          >
            <li>
              <strong style={{ color: '#f8fafc' }}>Syncs to your portal call timer:</strong>{' '}
              Auto-starts when a call connects, aligns to the exact second, and stops cleanly on hangup.
            </li>
            <li>
              <strong style={{ color: '#f8fafc' }}>Safe on silent holds &amp; mute:</strong>{' '}
              Sitting on a 15-minute silent hold or muting inside your portal never cuts your call off.
            </li>
            <li>
              <strong style={{ color: '#f8fafc' }}>UI-proof &amp; isolated:</strong> Never scrapes
              portal HTML and ignores YouTube/WhatsApp in other tabs.
            </li>
          </ul>

          {edgeStoreUrl ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
              {!bridgeConnected && clickedInstall ? (
                <div
                  style={{
                    padding: '0.75rem 0.85rem',
                    borderRadius: '10px',
                    background: 'rgba(34, 197, 94, 0.08)',
                    border: '1px solid rgba(74, 222, 128, 0.35)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.55rem',
                  }}
                >
                  <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#86efac' }}>
                    Almost done — refresh to activate!
                  </div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                    After clicking <strong>Get → Add extension</strong> on the Edge Store, click below to refresh this page (and press <strong>F5</strong> on your portal tab once). You can also click the <strong>Extensions (🧩)</strong> icon in Edge&apos;s top-right toolbar to pin the live <strong>OPI/VRI</strong> badge.
                  </div>
                  <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      onClick={() => window.location.reload()}
                      className="btn btn-primary"
                      style={{ flex: 1, fontSize: '0.82rem' }}
                    >
                      <RefreshCw size={14} /> Refresh &amp; Connect Now
                    </button>
                    <a
                      href={edgeStoreUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="btn btn-ghost"
                      style={{ textDecoration: 'none', fontSize: '0.76rem' }}
                    >
                      <ExternalLink size={13} /> Store
                    </a>
                  </div>
                </div>
              ) : (
                <>
                  {!bridgeConnected && (
                    <ol
                      style={{
                        margin: 0,
                        paddingLeft: '1.15rem',
                        fontSize: '0.76rem',
                        color: 'var(--text-secondary)',
                        lineHeight: 1.55,
                      }}
                    >
                      <li>Click the button below and choose <strong style={{ color: '#f8fafc' }}>Get → Add extension</strong>.</li>
                      <li>Come back here and refresh this page (and your portal tab once) — it auto-connects immediately.</li>
                      <li>Optional: click the <strong style={{ color: '#f8fafc' }}>Extensions (🧩)</strong> icon in Edge&apos;s top-right bar to pin the sensor badge.</li>
                    </ol>
                  )}

                  <a
                    href={edgeStoreUrl}
                    target="_blank"
                    rel="noreferrer"
                    onClick={() => setClickedInstall(true)}
                    className="btn btn-primary"
                    style={{ width: '100%', textDecoration: 'none', fontSize: '0.85rem' }}
                  >
                    <ExternalLink size={15} /> {bridgeConnected ? 'View on Microsoft Edge Add-ons' : 'Install Free on Microsoft Edge Add-ons'}
                  </a>
                </>
              )}

              <details style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                <summary style={{ cursor: 'pointer', listStyle: 'none', textAlign: 'center' }}>
                  Need manual install? Download unpacked .zip ▾
                </summary>
                <div style={{ marginTop: '0.45rem', textAlign: 'center' }}>
                  <a
                    href="/propio-edge-extension.zip"
                    download="interpreter-auto-call-sensor.zip"
                    className="ghost-action"
                    style={{ justifyContent: 'center', fontSize: '0.75rem' }}
                  >
                    <Download size={13} /> Download latest .zip (v1.0.3)
                  </a>
                </div>
              </details>
            </div>
          ) : (
            <>
              <a
                href="/propio-edge-extension.zip"
                download="propio-edge-extension.zip"
                className="btn btn-primary"
                style={{ width: '100%', textDecoration: 'none', fontSize: '0.84rem', marginBottom: '0.65rem' }}
              >
                <Download size={16} /> Download Edge Extension (.zip)
              </a>

              <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', lineHeight: 1.55 }}>
                Unzip once, open{' '}
                <button
                  type="button"
                  onClick={() => copyText('edge://extensions', setCopiedEdgeUrl)}
                  className="font-mono"
                  style={{
                    background: 'rgba(255,255,255,0.06)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: '5px',
                    padding: '0.06rem 0.4rem',
                    color: '#38bdf8',
                    fontSize: '0.73rem',
                    cursor: 'pointer',
                  }}
                >
                  {copiedEdgeUrl ? 'Copied!' : 'edge://extensions'}
                </button>
                , turn on <strong style={{ color: '#e2e8f0' }}>Developer mode</strong>, and click{' '}
                <strong style={{ color: '#e2e8f0' }}>Load unpacked</strong>. (Or publish free to the
                Microsoft Edge Store for 1-click installs.)
              </div>
            </>
          )}

          <div
            style={{
              marginTop: '0.75rem',
              paddingTop: '0.7rem',
              borderTop: '1px solid var(--border-subtle)',
              display: 'flex',
              gap: '0.5rem',
              alignItems: 'flex-start',
              fontSize: '0.74rem',
              color: 'var(--text-muted)',
              lineHeight: 1.45,
            }}
          >
            <ShieldCheck size={15} color="#4ade80" style={{ flexShrink: 0, marginTop: '1px' }} />
            <span>
              Zero audio or video is ever recorded, and Interpreter Tracker never asks for your mic.
            </span>
          </div>
        </div>

        {/* SECONDARY: Collapsible Windows PowerShell Bridge */}
        <details
          style={{
            borderRadius: '10px',
            border: '1px solid var(--border-subtle)',
            padding: '0.65rem 0.85rem',
            background: 'rgba(255, 255, 255, 0.02)',
          }}
        >
          <summary
            style={{
              cursor: 'pointer',
              fontSize: '0.78rem',
              fontWeight: 600,
              color: 'var(--text-secondary)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              listStyle: 'none',
            }}
          >
            <span>Alternative: Windows PowerShell Bridge (No Extension)</span>
            <ChevronDown size={14} style={{ color: 'var(--text-muted)' }} />
          </summary>

          <div style={{ marginTop: '0.75rem', display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
            <div className="flex-between" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                Localhost listener (<code className="font-mono">127.0.0.1:47832</code>):
              </span>
              <button
                type="button"
                onClick={() => onToggleLocalWinBridge?.(!localWinBridgeEnabled)}
                className={`preset-chip ${localWinBridgeEnabled ? 'active' : ''}`}
              >
                {localWinBridgeEnabled ? 'Polling Enabled' : 'Enable Polling'}
              </button>
            </div>

            <div className="code-box">{oneLiner}</div>

            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => {
                  onToggleLocalWinBridge?.(true);
                  copyText(oneLiner, setCopiedPs);
                }}
                className="btn btn-ghost"
                style={{ flex: 1, fontSize: '0.77rem', color: '#f8fafc' }}
              >
                {copiedPs ? <Check size={14} /> : <Copy size={14} />}
                {copiedPs ? 'Copied & Polling Enabled' : 'Copy PowerShell Command'}
              </button>
              <a
                href="/Start-PropioAutoBridge.ps1"
                download="Start-PropioAutoBridge.ps1"
                onClick={() => onToggleLocalWinBridge?.(true)}
                className="btn btn-ghost"
                style={{ textDecoration: 'none', fontSize: '0.77rem' }}
              >
                <Download size={14} /> .ps1
              </a>
            </div>
          </div>
        </details>
      </div>
    </div>
  );
}
