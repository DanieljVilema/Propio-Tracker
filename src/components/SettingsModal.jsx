import React, { useState } from 'react';
import { X, Sliders, RotateCcw } from 'lucide-react';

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
  const [roundUpMinutes, setRoundUpMinutes] = useState(settings.roundUpMinutes !== false);
  const [confirmReset, setConfirmReset] = useState(false);

  const handleSave = (e) => {
    e.preventDefault();
    const parsedOpi = Math.max(0.01, parseFloat(opiRate) || 0.11);
    const parsedVri = Math.max(0.01, parseFloat(vriRate) || parsedOpi);
    const parsedSurge = Math.max(0.01, parseFloat(surgeRate) || parsedOpi);
    const parsedShiftHrs = Math.min(16, Math.max(1, parseFloat(shiftTargetHours) || 8));

    onUpdateSettings({
      opiRate: parsedOpi,
      vriRate: parsedVri,
      surgeRate: parsedSurge,
      shiftTargetHours: parsedShiftHrs,
      roundUpMinutes,
    });

    onClose();
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content card" style={{ maxWidth: '440px' }} onClick={(e) => e.stopPropagation()}>
        <div className="flex-between" style={{ marginBottom: '1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Sliders size={17} color="#34d399" />
            <h3 style={{ margin: 0, fontSize: '1.06rem' }}>Pay Rates &amp; Shift</h3>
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
              Fallback daily target when Auto-Fit pace isn&apos;t active.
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

          {/* Group 3: Billing Rounding */}
          <div style={{ paddingTop: '0.85rem', borderTop: '1px solid var(--border-subtle)' }}>
            <label
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: '0.55rem',
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={roundUpMinutes}
                onChange={(e) => setRoundUpMinutes(e.target.checked)}
                style={{ marginTop: '0.2rem' }}
              />
              <div>
                <div style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                  Round up finished calls to whole minute
                </div>
                <div style={{ fontSize: '0.71rem', color: 'var(--text-muted)', lineHeight: 1.4, marginTop: '0.12rem' }}>
                  Matches portal billing (e.g., 4m 18s bills as 5m). Live calls still tick per second.
                </div>
              </div>
            </label>
          </div>

          <div className="flex-between" style={{ paddingTop: '0.45rem', borderTop: '1px solid var(--border-subtle)', gap: '0.75rem' }}>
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
