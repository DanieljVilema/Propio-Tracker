import React, { useState, useMemo } from 'react';
import {
  X,
  Copy,
  Check,
  Download,
  Cpu,
  ShieldCheck,
  Puzzle,
  ExternalLink,
  RefreshCw,
  AlertTriangle,
  FolderOpen,
} from 'lucide-react';

function detectBrowserInfo() {
  if (typeof navigator === 'undefined') {
    return { isEdge: true, isChromium: true, name: 'Microsoft Edge' };
  }
  const ua = navigator.userAgent || '';
  const isEdge = /Edg\//i.test(ua);
  const isOpera = /OPR\//i.test(ua);
  const isFirefox = /Firefox\//i.test(ua);
  const isBrave = Boolean(navigator.brave);
  const isChrome = /Chrome\//i.test(ua) && !isEdge && !isOpera && !isBrave;
  const isSafari = /Safari\//i.test(ua) && !/Chrome\//i.test(ua) && !isEdge;
  const isChromium = isEdge || isChrome || isBrave || isOpera;

  let name = 'this browser';
  if (isEdge) name = 'Microsoft Edge';
  else if (isBrave) name = 'Brave';
  else if (isOpera) name = 'Opera';
  else if (isChrome) name = 'Google Chrome';
  else if (isFirefox) name = 'Firefox';
  else if (isSafari) name = 'Safari';

  return { isEdge, isChromium, name };
}

export function BridgeSetupModal({
  bridgeConnected,
  bridgeInfo,
  isAutoArmed = true,
  onToggleAutoArmed,
  onClose,
}) {
  const browser = useMemo(() => detectBrowserInfo(), []);
  const [clickedInstall, setClickedInstall] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedExtPage, setCopiedExtPage] = useState(false);

  const edgeStoreUrl =
    import.meta.env.VITE_EDGE_STORE_URL ||
    'https://microsoftedge.microsoft.com/addons/detail/ggocobahbhodlbehbgaknimbkhbajoce';
  const isExtConnected = bridgeConnected && bridgeInfo?.source === 'extension';
  const watchedTabsCount = Number(bridgeInfo?.watchedTabsCount || 0);
  const extensionsPageUrl = browser.isEdge ? 'edge://extensions' : 'chrome://extensions';

  const copyText = async (txt, setFlag) => {
    try {
      await navigator.clipboard.writeText(txt);
      setFlag(true);
      setTimeout(() => setFlag(false), 2200);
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
      <div
        className="modal-content card"
        style={{ maxWidth: '485px', padding: '1.15rem 1.3rem' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex-between" style={{ marginBottom: '0.85rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
            <Cpu size={19} color="#38bdf8" />
            <h3 style={{ margin: 0, fontSize: '1.08rem' }}>Hands-Free Auto-Sensor</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="btn-ghost"
            style={{ border: 'none', borderRadius: '8px', padding: '0.32rem', cursor: 'pointer' }}
            aria-label="Close auto-detection modal"
          >
            <X size={18} />
          </button>
        </div>

        {/* Non-Edge Browser Verification Banner */}
        {!browser.isEdge && !bridgeConnected && (
          <div
            style={{
              padding: '0.78rem 0.9rem',
              borderRadius: '10px',
              marginBottom: '0.85rem',
              background: 'rgba(245, 158, 11, 0.1)',
              border: '1px solid rgba(245, 158, 11, 0.38)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.5rem',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.45rem',
                fontSize: '0.82rem',
                fontWeight: 700,
                color: '#fbbf24',
              }}
            >
              <AlertTriangle size={15} style={{ flexShrink: 0 }} />
              <span>You&apos;re using {browser.name} — Microsoft Edge is recommended</span>
            </div>
            <p
              style={{
                margin: 0,
                fontSize: '0.75rem',
                color: '#fde68a',
                lineHeight: 1.48,
              }}
            >
              {browser.isChromium
                ? 'The 1-click Store install only works inside Microsoft Edge. Open this link in Edge for the fastest setup — or follow the 4-step Manual .zip guide below (works in Chrome & Brave too).'
                : 'The Auto-Sensor extension requires Microsoft Edge (or Chrome/Brave). Copy this link and open it in Microsoft Edge to use hands-free call tracking.'}
            </p>
            <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => copyText(window.location.origin, setCopiedUrl)}
                className="ghost-action"
                style={{
                  fontSize: '0.74rem',
                  padding: '0.32rem 0.65rem',
                  borderColor: 'rgba(251, 191, 36, 0.45)',
                  color: '#fef3c7',
                }}
              >
                {copiedUrl ? <Check size={13} color="#4ade80" /> : <Copy size={13} />}
                {copiedUrl ? 'Link Copied! Paste in Edge' : 'Copy Tracker Link for Edge'}
              </button>
            </div>
          </div>
        )}

        {/* Live Status Banner (when already connected) */}
        {bridgeConnected && (
          <div
            style={{
              padding: '0.72rem 0.88rem',
              borderRadius: '10px',
              marginBottom: '0.85rem',
              background: 'rgba(16, 185, 129, 0.12)',
              border: '1px solid rgba(16, 185, 129, 0.35)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.42rem',
            }}
          >
            <div className="flex-between" style={{ gap: '0.75rem', flexWrap: 'wrap' }}>
              <div
                style={{
                  color: isAutoArmed ? '#34d399' : '#fbbf24',
                  fontWeight: 700,
                  fontSize: '0.83rem',
                }}
              >
                {!isAutoArmed
                  ? '⏸ Auto-Tracking Paused'
                  : isExtConnected
                    ? `✓ Sensor Connected (${bridgeInfo?.version || 'v1.0.3'})`
                    : '✓ Sensor Connected'}
              </div>
              {onToggleAutoArmed && (
                <button
                  type="button"
                  onClick={onToggleAutoArmed}
                  className="btn btn-ghost"
                  style={{ padding: '0.28rem 0.62rem', fontSize: '0.75rem' }}
                >
                  {isAutoArmed ? 'Pause Auto' : 'Resume Auto'}
                </button>
              )}
            </div>
            {isExtConnected && isAutoArmed && (
              <div
                style={{
                  fontSize: '0.75rem',
                  color: watchedTabsCount > 0 ? '#86efac' : '#fde68a',
                }}
              >
                {watchedTabsCount > 0
                  ? `✓ Portal tab detected (${watchedTabsCount}) — ready for your next call.`
                  : 'Portal tab not detected yet — open or press F5 on your portal tab once.'}
              </div>
            )}
          </div>
        )}

        {/* PRIMARY: Visual 3-Step Edge Store Install Card */}
        <div
          style={{
            padding: '0.9rem 1rem',
            borderRadius: '12px',
            background: 'var(--bg-well)',
            border: '1px solid rgba(56, 189, 248, 0.28)',
            marginBottom: '0.8rem',
          }}
        >
          <div
            className="flex-between"
            style={{ marginBottom: '0.7rem', gap: '0.5rem', flexWrap: 'wrap' }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <Puzzle size={16} color="#4ade80" />
              <span style={{ fontSize: '0.88rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                Microsoft Edge Extension
              </span>
            </div>
            <span
              className="font-mono"
              style={{
                fontSize: '0.65rem',
                fontWeight: 700,
                padding: '0.16rem 0.48rem',
                borderRadius: '999px',
                background: browser.isEdge
                  ? 'rgba(34, 197, 94, 0.14)'
                  : 'rgba(148, 163, 184, 0.14)',
                color: browser.isEdge ? '#4ade80' : '#cbd5e1',
                border: browser.isEdge
                  ? '1px solid rgba(74, 222, 128, 0.3)'
                  : '1px solid var(--border-subtle)',
              }}
            >
              {browser.isEdge ? '✓ EDGE DETECTED · FREE' : 'EDGE ADD-ONS · FREE'}
            </span>
          </div>

          {/* Crisp 3-step visual strip */}
          {!bridgeConnected && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, 1fr)',
                gap: '0.42rem',
                marginBottom: '0.8rem',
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
                    padding: '0.46rem 0.5rem',
                    borderRadius: '8px',
                    background: step.done ? 'rgba(34, 197, 94, 0.1)' : 'rgba(255, 255, 255, 0.03)',
                    border: step.done
                      ? '1px solid rgba(74, 222, 128, 0.35)'
                      : '1px solid var(--border-subtle)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.38rem',
                    fontSize: '0.72rem',
                    fontWeight: 600,
                    color: step.done ? '#86efac' : '#e2e8f0',
                  }}
                >
                  <span
                    className="font-mono"
                    style={{
                      width: 17,
                      height: 17,
                      borderRadius: '999px',
                      background: step.done ? '#22c55e' : 'rgba(56, 189, 248, 0.16)',
                      color: step.done ? '#06120a' : '#38bdf8',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '0.67rem',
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
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              <button
                type="button"
                onClick={handleRefreshAfterInstall}
                className="btn btn-primary"
                style={{ width: '100%', fontSize: '0.84rem' }}
              >
                <RefreshCw size={15} /> Step 2: Refresh &amp; Connect Now
              </button>
              <div
                className="flex-between"
                style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}
              >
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
            <a
              href={edgeStoreUrl}
              target="_blank"
              rel="noreferrer"
              onClick={() => setClickedInstall(true)}
              className="btn btn-primary"
              style={{ width: '100%', textDecoration: 'none', fontSize: '0.84rem' }}
            >
              <ExternalLink size={15} />{' '}
              {bridgeConnected
                ? 'View on Microsoft Edge Add-ons'
                : 'Step 1: Install Free in Edge Store'}
            </a>
          )}

          <div
            style={{
              marginTop: '0.7rem',
              paddingTop: '0.6rem',
              borderTop: '1px solid var(--border-subtle)',
              display: 'flex',
              gap: '0.45rem',
              alignItems: 'center',
              fontSize: '0.72rem',
              color: 'var(--text-muted)',
            }}
          >
            <ShieldCheck size={14} color="#4ade80" style={{ flexShrink: 0 }} />
            <span>Zero audio/video recorded · safe on silent holds &amp; software mute.</span>
          </div>
        </div>

        {/* SECONDARY: Clean 4-Step Visual Manual .ZIP Tutorial (also works in Chrome/Brave) */}
        <details
          open={!browser.isEdge && browser.isChromium && !bridgeConnected}
          style={{
            borderRadius: '10px',
            border: '1px solid var(--border-subtle)',
            padding: '0.62rem 0.85rem',
            background: 'rgba(255, 255, 255, 0.02)',
          }}
        >
          <summary
            style={{
              cursor: 'pointer',
              fontSize: '0.76rem',
              fontWeight: 600,
              color: 'var(--text-secondary)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.4rem',
              listStyle: 'none',
            }}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <FolderOpen size={13} color="#38bdf8" />
              Manual Install Tutorial (.zip — Edge, Chrome &amp; Brave)
            </span>
            <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>▾</span>
          </summary>

          <div
            style={{
              marginTop: '0.7rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.52rem',
              fontSize: '0.75rem',
              color: 'var(--text-secondary)',
            }}
          >
            {/* Step 1 */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
              <span>
                <strong style={{ color: '#38bdf8' }}>1.</strong> Download &amp; unzip the folder (<em>Right-click → Extract All</em>):
              </span>
              <a
                href="/propio-edge-extension.zip"
                download="interpreter-auto-call-sensor.zip"
                className="ghost-action"
                style={{ fontSize: '0.72rem', padding: '0.28rem 0.6rem', textDecoration: 'none' }}
              >
                <Download size={12} /> Download .zip (v1.0.3)
              </a>
            </div>

            {/* Step 2 */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
              <span>
                <strong style={{ color: '#38bdf8' }}>2.</strong> Paste this into a new tab&apos;s address bar:
              </span>
              <button
                type="button"
                onClick={() => copyText(extensionsPageUrl, setCopiedExtPage)}
                className="ghost-action font-mono"
                style={{ fontSize: '0.7rem', padding: '0.24rem 0.55rem' }}
                title="Copy extensions page URL"
              >
                {copiedExtPage ? <Check size={12} color="#4ade80" /> : <Copy size={12} />}
                {copiedExtPage ? 'Copied!' : extensionsPageUrl}
              </button>
            </div>

            {/* Step 3 */}
            <div>
              <strong style={{ color: '#38bdf8' }}>3.</strong> Turn on{' '}
              <strong style={{ color: 'var(--text-primary)' }}>Developer mode</strong> (toggle switch on that page).
            </div>

            {/* Step 4 */}
            <div>
              <strong style={{ color: '#38bdf8' }}>4.</strong> Click{' '}
              <strong style={{ color: 'var(--text-primary)' }}>Load unpacked</strong>, select the unzipped folder, then press{' '}
              <strong style={{ color: 'var(--text-primary)' }}>F5</strong> here and on your portal tab.
            </div>
          </div>
        </details>
      </div>
    </div>
  );
}
