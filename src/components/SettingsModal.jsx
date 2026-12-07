import React, { useState } from 'react';
import { X, Sliders, RotateCcw, ChevronDown } from 'lucide-react';

export function SettingsModal({
  settings,
  onUpdateSettings,
  onResetToday,
  onClose,
}) {
  const [opiRate, setOpiRate] = useState(String(settings.opiRate ?? 0.11));
  const [vriRate, setVriRate] = useState(String(settings.vriRate ?? 0.11));
  const [surgeRate, setSurgeRate] = useState(String(settings.surgeRate ?? 0.14));
  const [shiftTargetHours, setShiftTargetHours] = useState(String(settings.shiftTargetHours ?? 8));
  const [minCallSeconds, setMinCallSeconds] = useState(String(settings.minCallSeconds ?? 10));
  const [browserFilter, setBrowserFilter] = useState(settings.browserFilter || 'any');
  const [confirmReset, setConfirmReset] = useState(false);

  const handleSave = (e) => {
    e.preventDefault();
    const parsedOpi = Math.max(0.01, parseFloat(opiRate) || 0.11);
    const parsedVri = Math.max(0.01, parseFloat(vriRate) || parsedOpi);
    const parsedSurge = Math.max(0.01, parseFloat(surgeRate) || parsedOpi);
    const parsedShiftHrs = Math.min(16, Math.max(1, parseFloat(shiftTargetHours) || 8));
    const parsedMin = Math.min(60, Math.max(3, parseInt(minCallSeconds, 10) || 10));

    onUpdateSettings({
      opiRate: parsedOpi,
      vriRate: parsedVri,
      surgeRate: parsedSurge,
      shiftTargetHours: parsedShiftHrs,
      minCallSeconds: parsedMin,
      browserFilter,
    });

    onClose();
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content card" onClick={(e) => e.stopPropagation()}>
        <div className="flex-between" style={{ marginBottom: '1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Sliders size={17} color="#34d399" />
            <h3 style={{ margin: 0, fontSize: '1.08rem' }}>Rates &amp; Settings</h3>
          </div>
          <button
            onClick={onClose}
            className="btn-ghost"
            style={{ border: 'none', borderRadius: '8px', padding: '0.35rem', cursor: 'pointer' }}
            aria-label="Close settings"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {/* Group 1: Pay Rates */}
          <div>
            <div className="section-label" style={{ marginBottom: '0.5rem' }}>
              Pay Rates
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.6rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '0.3rem' }}>
                  OPI ($/min)
                </label>
                <input
                  type="number"
                  step="0.001"
                  min="0.01"
                  className="input font-mono"
                  value={opiRate}
                  onChange={(e) => setOpiRate(e.target.value)}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '0.3rem' }}>
                  VRI ($/min)
                </label>
                <input
                  type="number"
                  step="0.001"
                  min="0.01"
                  className="input font-mono"
                  value={vriRate}
                  onChange={(e) => setVriRate(e.target.value)}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.75rem', color: '#fbbf24', marginBottom: '0.3rem' }}>
                  Default Surge ($/min)
                </label>
                <input
                  type="number"
                  step="0.001"
                  min="0.01"
                  className="input font-mono"
                  value={surgeRate}
                  onChange={(e) => setSurgeRate(e.target.value)}
                />
              </div>
            </div>
          </div>

          {/* Group 2: Default Shift Hours */}
          <div style={{ paddingTop: '0.85rem', borderTop: '1px solid var(--border-subtle)' }}>
            <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '0.2rem' }}>
              Default Daily Shift Length (hours)
            </label>
            <p style={{ margin: '0 0 0.45rem', fontSize: '0.72rem', color: 'var(--text-muted)', lineHeight: 1.4 }}>
              Used when Pace Planner isn&apos;t set to Auto-Fit. To edit your <strong>Paycheck Goal</strong> or <strong>Portal Balance</strong>, click them directly in Section 02.
            </p>
            <input
              type="number"
              step="0.5"
              min="1"
              max="16"
              className="input font-mono"
              style={{ maxWidth: '140px' }}
              value={shiftTargetHours}
              onChange={(e) => setShiftTargetHours(e.target.value)}
            />
          </div>

          {/* Group 3: Collapsed Legacy Local-Bridge Options */}
          <details
            style={{
              borderRadius: '10px',
              border: '1px solid var(--border-subtle)',
              padding: '0.55rem 0.75rem',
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
                gap: '0.35rem',
                listStyle: 'none',
              }}
            >
              <ChevronDown size={13} /> Advanced (Local Windows Bridge only)
            </summary>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.65rem', marginTop: '0.65rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.73rem', color: 'var(--text-secondary)', marginBottom: '0.3rem' }}>
                  Min Call Threshold (sec)
                </label>
                <input
                  type="number"
                  min="3"
                  max="60"
                  className="input font-mono"
                  value={minCallSeconds}
                  onChange={(e) => setMinCallSeconds(e.target.value)}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.73rem', color: 'var(--text-secondary)', marginBottom: '0.3rem' }}>
                  Auto-Track Browser
                </label>
                <select
                  className="input"
                  value={browserFilter}
                  onChange={(e) => setBrowserFilter(e.target.value)}
                >
                  <option value="any">Any Browser</option>
                  <option value="chrome">Chrome Only</option>
                  <option value="msedge">Edge Only</option>
                  <option value="brave">Brave Only</option>
                  <option value="firefox">Firefox Only</option>
                </select>
              </div>
            </div>
          </details>

          <div className="flex-between" style={{ paddingTop: '0.25rem', gap: '0.75rem' }}>
            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="btn btn-ghost"
                style={{ color: '#f87171', fontSize: '0.8rem' }}
              >
                <RotateCcw size={14} /> Reset Today
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  onResetToday();
                  onClose();
                }}
                className="btn btn-danger"
                style={{ fontSize: '0.8rem' }}
              >
                Confirm Clear Today
              </button>
            )}

            <button type="submit" className="btn btn-primary" style={{ flex: 1 }}>
              Save Settings
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
