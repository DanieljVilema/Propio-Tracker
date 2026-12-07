import React, { useState, useRef } from 'react';
import {
  X,
  Cloud,
  CloudCheck,
  CheckCircle2,
  Pencil,
  Check,
  RefreshCw,
  Download,
  Upload,
  LogIn,
  LogOut,
  RotateCcw,
  Calendar,
  Clock,
  DollarSign,
  ShieldCheck,
} from 'lucide-react';

const FREQUENCY_OPTIONS = [
  {
    id: 'realtime',
    label: 'Instant',
    desc: 'Backs up automatically right after every call, goal, or setting change.',
  },
  {
    id: 'daily',
    label: 'Daily',
    desc: 'Automatically backs up once every 24 hours while the app is open.',
  },
  {
    id: 'weekly',
    label: 'Weekly',
    desc: 'Automatically backs up once every 7 days while the app is open.',
  },
  {
    id: 'manual',
    label: 'Never (Manual)',
    desc: 'Only backs up to the cloud when you press "Back up now".',
  },
];

function formatBackupTime(ms) {
  if (!ms) return 'Not backed up yet';
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 45) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  const d = new Date(ms);
  const now = new Date();
  const isSameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  const timeStr = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (isSameDay) return `Today at ${timeStr}`;
  const dateStr = d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
  return `${dateStr} at ${timeStr}`;
}

function formatTotalHours(totalSeconds) {
  const safe = Math.max(0, Math.round(totalSeconds || 0));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  if (hrs === 0) return `${mins}m`;
  if (mins === 0) return `${hrs}h`;
  return `${hrs}h ${mins}m`;
}

export function AccountProfileModal({
  user,
  alias,
  stats,
  backupFrequency,
  lastBackupAtMs,
  cloudBackupMeta,
  isBackingUp,
  authError,
  onSignInGoogle,
  onSignOut,
  onSaveAlias,
  onChangeBackupFrequency,
  onBackupNow,
  onRestoreFromCloud,
  onDownloadLocalBackup,
  onImportLocalBackup,
  onClearOldHistory,
  onClose,
}) {
  const [editingAlias, setEditingAlias] = useState(false);
  const [aliasInput, setAliasInput] = useState(alias || '');
  const [savingAlias, setSavingAlias] = useState(false);
  const [confirmRestore, setConfirmRestore] = useState(false);
  const [confirmClearOld, setConfirmClearOld] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [feedback, setFeedback] = useState(null); // { type: 'ok' | 'err', text: string }
  const fileInputRef = useRef(null);

  const activeFreqObj =
    FREQUENCY_OPTIONS.find((f) => f.id === backupFrequency) || FREQUENCY_OPTIONS[0];

  const handleAliasSubmit = async (e) => {
    e.preventDefault();
    setSavingAlias(true);
    try {
      await onSaveAlias(aliasInput);
      setEditingAlias(false);
      setFeedback({ type: 'ok', text: 'Display alias updated.' });
    } catch {
      setFeedback({ type: 'err', text: 'Could not update alias right now.' });
    } finally {
      setSavingAlias(false);
    }
  };

  const handleManualBackup = async () => {
    setFeedback(null);
    const ok = await onBackupNow();
    if (ok) {
      setFeedback({ type: 'ok', text: 'Cloud backup saved!' });
    } else {
      setFeedback({ type: 'err', text: 'Backup failed — check your connection and try again.' });
    }
  };

  const handleConfirmRestore = async () => {
    setRestoring(true);
    setFeedback(null);
    try {
      const ok = await onRestoreFromCloud();
      if (ok) {
        setConfirmRestore(false);
        setFeedback({ type: 'ok', text: 'Data restored from your cloud backup!' });
      } else {
        setFeedback({ type: 'err', text: 'No cloud backup found to restore.' });
      }
    } finally {
      setRestoring(false);
    }
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const ok = onImportLocalBackup(parsed);
      if (ok) {
        setFeedback({ type: 'ok', text: 'Local backup file restored!' });
      } else {
        setFeedback({ type: 'err', text: 'That file is not a valid Interpreter Tracker backup.' });
      }
    } catch {
      setFeedback({ type: 'err', text: 'Could not read that backup file.' });
    }
  };

  const handleSignInClick = async () => {
    setSigningIn(true);
    try {
      await onSignInGoogle();
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-content card"
        style={{ maxWidth: '465px', padding: '1.05rem 1.25rem' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex-between" style={{ marginBottom: '0.75rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Cloud size={18} color="#38bdf8" />
            <h3 style={{ margin: 0, fontSize: '1.05rem' }}>
              {user ? 'Profile & Cloud Backup' : 'Cloud Backup & Account'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="btn-ghost"
            style={{ border: 'none', borderRadius: '8px', padding: '0.32rem' }}
            aria-label="Close account modal"
          >
            <X size={17} />
          </button>
        </div>

        {/* Inline feedback banner */}
        {(feedback || authError) && (
          <div
            style={{
              padding: '0.6rem 0.8rem',
              borderRadius: '9px',
              marginBottom: '0.9rem',
              fontSize: '0.79rem',
              background:
                feedback?.type === 'ok'
                  ? 'rgba(34, 197, 94, 0.12)'
                  : 'rgba(239, 68, 68, 0.12)',
              border:
                feedback?.type === 'ok'
                  ? '1px solid rgba(34, 197, 94, 0.35)'
                  : '1px solid rgba(239, 68, 68, 0.35)',
              color: feedback?.type === 'ok' ? '#86efac' : '#fca5a5',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '0.5rem',
            }}
          >
            <span>{feedback?.text || authError}</span>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              style={{
                background: 'none',
                border: 'none',
                color: 'inherit',
                cursor: 'pointer',
                padding: 0,
              }}
            >
              ✕
            </button>
          </div>
        )}

        {/* Hidden local JSON file input */}
        <input
          ref={fileInputRef}
          type="file"
          accept="application/json,.json"
          style={{ display: 'none' }}
          onChange={handleFileChange}
        />

        {!user ? (
          /* ================= SIGNED-OUT ONBOARDING VIEW ================= */
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.95rem' }}>
            <div
              style={{
                padding: '1rem',
                borderRadius: '12px',
                background: 'rgba(56, 189, 248, 0.06)',
                border: '1px solid rgba(56, 189, 248, 0.22)',
              }}
            >
              <div
                style={{
                  fontWeight: 700,
                  fontSize: '0.95rem',
                  color: 'var(--text-primary)',
                  marginBottom: '0.55rem',
                }}
              >
                Keep your history safe anywhere
              </div>
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.45rem',
                  fontSize: '0.8rem',
                  color: 'var(--text-secondary)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                  <CheckCircle2 size={14} color="#4ade80" style={{ flexShrink: 0 }} />
                  <span>Backs up calls, goals, pay rates &amp; cycle balance to your Google account</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                  <CheckCircle2 size={14} color="#4ade80" style={{ flexShrink: 0 }} />
                  <span>Restore on another PC or after clearing browser data</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                  <CheckCircle2 size={14} color="#4ade80" style={{ flexShrink: 0 }} />
                  <span>Choose Instant, Daily, Weekly, or Manual cloud backup</span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleSignInClick}
              disabled={signingIn}
              className="btn btn-primary"
              style={{ width: '100%', padding: '0.72rem 1rem', fontSize: '0.88rem' }}
            >
              <LogIn size={16} />
              {signingIn ? 'Opening Google Sign-In…' : 'Continue with Google'}
            </button>

            <div
              style={{
                padding: '0.68rem 0.85rem',
                borderRadius: '10px',
                background: 'var(--bg-well)',
                border: '1px solid var(--border-subtle)',
                fontSize: '0.75rem',
                color: 'var(--text-muted)',
                lineHeight: 1.45,
                display: 'flex',
                gap: '0.5rem',
                alignItems: 'flex-start',
              }}
            >
              <ShieldCheck size={15} color="#4ade80" style={{ flexShrink: 0, marginTop: '2px' }} />
              <span>
                Even without signing in, your data is saved locally on this PC and stays safe when you
                restart or turn off your computer.
              </span>
            </div>

            {/* Offline JSON backup option */}
            <div
              style={{
                paddingTop: '0.75rem',
                borderTop: '1px solid var(--border-subtle)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '0.5rem',
                flexWrap: 'wrap',
              }}
            >
              <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                Prefer a local file backup?
              </span>
              <div style={{ display: 'flex', gap: '0.4rem' }}>
                <button
                  type="button"
                  onClick={onDownloadLocalBackup}
                  className="ghost-action"
                  style={{ fontSize: '0.73rem', padding: '0.3rem 0.6rem' }}
                >
                  <Download size={12} /> Download .json
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="ghost-action"
                  style={{ fontSize: '0.73rem', padding: '0.3rem 0.6rem' }}
                >
                  <Upload size={12} /> Restore .json
                </button>
              </div>
            </div>
          </div>
        ) : (
          /* ================= SIGNED-IN PROFILE & BACKUP VIEW ================= */
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.72rem' }}>
            {/* 1. Profile Identity + Editable Alias */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.75rem',
                padding: '0.68rem 0.82rem',
                borderRadius: '11px',
                background: 'var(--bg-well)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <div
                className="avatar-circle"
                style={{
                  width: 40,
                  height: 40,
                  backgroundColor: '#22c55e',
                  fontSize: '0.98rem',
                  flexShrink: 0,
                }}
              >
                {user.photoURL ? (
                  <img src={user.photoURL} alt="" referrerPolicy="no-referrer" />
                ) : (
                  (alias || user.displayName || 'U')[0].toUpperCase()
                )}
              </div>

              <div style={{ flex: 1, minWidth: 0 }}>
                {editingAlias ? (
                  <form
                    onSubmit={handleAliasSubmit}
                    style={{ display: 'flex', gap: '0.35rem', alignItems: 'center' }}
                  >
                    <input
                      type="text"
                      className="input"
                      value={aliasInput}
                      maxLength={32}
                      placeholder="Your display alias"
                      autoFocus
                      onChange={(e) => setAliasInput(e.target.value)}
                      style={{ padding: '0.32rem 0.55rem', fontSize: '0.84rem', flex: 1 }}
                    />
                    <button
                      type="submit"
                      disabled={savingAlias}
                      className="btn btn-primary"
                      style={{ padding: '0.35rem 0.6rem', fontSize: '0.76rem' }}
                    >
                      <Check size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAliasInput(alias || '');
                        setEditingAlias(false);
                      }}
                      className="ghost-action"
                      style={{ padding: '0.32rem 0.5rem', fontSize: '0.76rem' }}
                    >
                      <X size={13} />
                    </button>
                  </form>
                ) : (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                    <span
                      style={{
                        fontWeight: 700,
                        fontSize: '0.96rem',
                        color: 'var(--text-primary)',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {alias || user.displayName || 'Interpreter'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setAliasInput(alias || user.displayName || '');
                        setEditingAlias(true);
                      }}
                      className="ghost-action"
                      style={{ padding: '0.18rem 0.42rem', fontSize: '0.68rem' }}
                      title="Edit your display alias"
                    >
                      <Pencil size={11} /> Alias
                    </button>
                  </div>
                )}
                <div
                  style={{
                    fontSize: '0.74rem',
                    color: 'var(--text-muted)',
                    marginTop: '0.15rem',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {user.email}
                </div>
              </div>
            </div>

            {/* 2. Account Lifetime Stats */}
            <div>
              <div className="flex-between" style={{ marginBottom: '0.38rem' }}>
                <div className="section-label">Your Tracked Summary</div>
                {stats.daysWorked > 1 && onClearOldHistory && !confirmClearOld && (
                  <button
                    type="button"
                    onClick={() => setConfirmClearOld(true)}
                    style={{
                      background: 'none',
                      border: 'none',
                      padding: 0,
                      fontSize: '0.7rem',
                      color: 'var(--text-muted)',
                      cursor: 'pointer',
                      textDecoration: 'underline',
                      fontFamily: 'inherit',
                    }}
                  >
                    Clear old days
                  </button>
                )}
              </div>

              {confirmClearOld && (
                <div
                  style={{
                    padding: '0.55rem 0.72rem',
                    borderRadius: '9px',
                    background: 'rgba(245, 158, 11, 0.1)',
                    border: '1px solid rgba(245, 158, 11, 0.35)',
                    fontSize: '0.73rem',
                    color: '#fde68a',
                    marginBottom: '0.45rem',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '0.5rem',
                    flexWrap: 'wrap',
                  }}
                >
                  <span>Remove past days? Keeps today&apos;s calls, goals &amp; balance.</span>
                  <div style={{ display: 'flex', gap: '0.35rem' }}>
                    <button
                      type="button"
                      onClick={() => {
                        onClearOldHistory();
                        setConfirmClearOld(false);
                        setFeedback({ type: 'ok', text: 'Old days cleared (today kept safe).' });
                      }}
                      className="btn btn-primary"
                      style={{
                        padding: '0.24rem 0.55rem',
                        fontSize: '0.7rem',
                        background: '#f59e0b',
                        color: '#0b0e14',
                      }}
                    >
                      Clear
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClearOld(false)}
                      className="ghost-action"
                      style={{ padding: '0.22rem 0.5rem', fontSize: '0.7rem' }}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                  gap: '0.48rem',
                }}
              >
                <div
                  style={{
                    padding: '0.52rem 0.65rem',
                    borderRadius: '10px',
                    background: 'var(--bg-well)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.3rem',
                      fontSize: '0.67rem',
                      color: 'var(--text-muted)',
                      marginBottom: '0.15rem',
                    }}
                  >
                    <Calendar size={11} color="#38bdf8" /> Days Worked
                  </div>
                  <div className="font-mono" style={{ fontSize: '0.98rem', fontWeight: 700 }}>
                    {stats.daysWorked}
                  </div>
                </div>

                <div
                  style={{
                    padding: '0.52rem 0.65rem',
                    borderRadius: '10px',
                    background: 'var(--bg-well)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.3rem',
                      fontSize: '0.67rem',
                      color: 'var(--text-muted)',
                      marginBottom: '0.15rem',
                    }}
                  >
                    <Clock size={11} color="#a78bfa" /> Total Talk Time
                  </div>
                  <div className="font-mono" style={{ fontSize: '0.98rem', fontWeight: 700 }}>
                    {formatTotalHours(stats.totalSeconds)}
                  </div>
                </div>

                <div
                  style={{
                    padding: '0.52rem 0.65rem',
                    borderRadius: '10px',
                    background: 'var(--bg-well)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.3rem',
                      fontSize: '0.67rem',
                      color: 'var(--text-muted)',
                      marginBottom: '0.15rem',
                    }}
                  >
                    <DollarSign size={11} color="#4ade80" /> Total Logged
                  </div>
                  <div
                    className="font-mono"
                    style={{ fontSize: '0.98rem', fontWeight: 700, color: '#4ade80' }}
                  >
                    ${stats.totalEarnings.toFixed(2)}
                  </div>
                </div>
              </div>
            </div>

            {/* 3. WhatsApp-style Cloud Backup */}
            <div
              style={{
                padding: '0.75rem 0.88rem',
                borderRadius: '11px',
                background: 'var(--bg-well)',
                border: '1px solid var(--border-subtle)',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.58rem',
              }}
            >
              <div className="flex-between" style={{ gap: '0.5rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                  <CloudCheck size={16} color={lastBackupAtMs ? '#4ade80' : '#94a3b8'} />
                  <span style={{ fontWeight: 700, fontSize: '0.86rem' }}>Google Cloud Backup</span>
                </div>
                <span
                  style={{
                    fontSize: '0.7rem',
                    fontWeight: 600,
                    padding: '0.16rem 0.5rem',
                    borderRadius: '999px',
                    background: lastBackupAtMs
                      ? 'rgba(34, 197, 94, 0.14)'
                      : 'rgba(148, 163, 184, 0.14)',
                    color: lastBackupAtMs ? '#86efac' : '#cbd5e1',
                  }}
                >
                  {isBackingUp ? 'Syncing…' : lastBackupAtMs ? 'Protected ✓' : 'Not backed up'}
                </span>
              </div>

              <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                <div>
                  Last backup:{' '}
                  <strong style={{ color: 'var(--text-primary)' }}>
                    {formatBackupTime(lastBackupAtMs)}
                  </strong>
                </div>
                <div style={{ fontSize: '0.71rem', color: 'var(--text-muted)', marginTop: '0.15rem' }}>
                  Includes calls (30d), goals, pay rates, cycle dates &amp; balance.
                </div>
              </div>

              {/* Frequency selector */}
              <div>
                <div
                  style={{
                    fontSize: '0.7rem',
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.07em',
                    color: 'var(--text-muted)',
                    marginBottom: '0.4rem',
                  }}
                >
                  Auto-Backup Schedule
                </div>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
                    gap: '0.32rem',
                  }}
                >
                  {FREQUENCY_OPTIONS.map((opt) => {
                    const active = backupFrequency === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onChangeBackupFrequency(opt.id)}
                        style={{
                          padding: '0.38rem 0.25rem',
                          borderRadius: '8px',
                          fontSize: '0.72rem',
                          fontWeight: 600,
                          fontFamily: 'inherit',
                          cursor: 'pointer',
                          border: active
                            ? '1px solid rgba(56, 189, 248, 0.65)'
                            : '1px solid var(--border-subtle)',
                          background: active
                            ? 'rgba(56, 189, 248, 0.16)'
                            : 'rgba(255, 255, 255, 0.03)',
                          color: active ? '#e0f2fe' : 'var(--text-secondary)',
                          transition: 'all 0.12s ease',
                        }}
                      >
                        {opt.id === 'manual' ? 'Manual' : opt.label}
                      </button>
                    );
                  })}
                </div>
                <div style={{ fontSize: '0.71rem', color: 'var(--text-muted)', marginTop: '0.35rem' }}>
                  {activeFreqObj.desc}
                </div>
              </div>

              {/* Backup Now + Restore actions */}
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={handleManualBackup}
                  disabled={isBackingUp}
                  className="btn btn-primary"
                  style={{ flex: 1, minWidth: '140px', padding: '0.52rem 0.85rem', fontSize: '0.8rem' }}
                >
                  <RefreshCw size={14} className={isBackingUp ? 'spin' : ''} />
                  {isBackingUp ? 'Backing up…' : 'Back up now'}
                </button>

                {cloudBackupMeta && !confirmRestore && (
                  <button
                    type="button"
                    onClick={() => setConfirmRestore(true)}
                    className="ghost-action"
                    style={{ padding: '0.5rem 0.78rem', fontSize: '0.78rem' }}
                    title="Load your last saved cloud backup onto this PC"
                  >
                    <RotateCcw size={13} /> Restore Cloud
                  </button>
                )}
              </div>

              {confirmRestore && cloudBackupMeta && (
                <div
                  style={{
                    padding: '0.68rem 0.78rem',
                    borderRadius: '9px',
                    background: 'rgba(245, 158, 11, 0.1)',
                    border: '1px solid rgba(245, 158, 11, 0.35)',
                    fontSize: '0.76rem',
                    color: '#fde68a',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.5rem',
                  }}
                >
                  <span>
                    Replace this PC&apos;s data with cloud backup from{' '}
                    <strong>{formatBackupTime(cloudBackupMeta.savedAtMs)}</strong> (
                    {cloudBackupMeta.daysCount}d · {cloudBackupMeta.goalsCount} goals)?
                  </span>
                  <div style={{ display: 'flex', gap: '0.45rem' }}>
                    <button
                      type="button"
                      disabled={restoring}
                      onClick={handleConfirmRestore}
                      className="btn btn-primary"
                      style={{
                        padding: '0.35rem 0.75rem',
                        fontSize: '0.75rem',
                        background: '#f59e0b',
                        color: '#0b0e14',
                      }}
                    >
                      {restoring ? 'Restoring…' : 'Yes, Restore'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmRestore(false)}
                      className="ghost-action"
                      style={{ padding: '0.35rem 0.65rem', fontSize: '0.75rem' }}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* 4. Local File Backup + Explicit Sign Out */}
            <div
              style={{
                paddingTop: '0.75rem',
                borderTop: '1px solid var(--border-subtle)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '0.5rem',
                flexWrap: 'wrap',
              }}
            >
              <div style={{ display: 'flex', gap: '0.4rem' }}>
                <button
                  type="button"
                  onClick={onDownloadLocalBackup}
                  className="ghost-action"
                  style={{ fontSize: '0.73rem', padding: '0.32rem 0.6rem' }}
                  title="Download a local .json backup copy to your computer"
                >
                  <Download size={12} /> Export .json
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="ghost-action"
                  style={{ fontSize: '0.73rem', padding: '0.32rem 0.6rem' }}
                  title="Restore data from a saved .json backup file"
                >
                  <Upload size={12} /> Import .json
                </button>
              </div>

              <button
                type="button"
                onClick={async () => {
                  await onSignOut();
                  onClose();
                }}
                className="ghost-action"
                style={{
                  fontSize: '0.75rem',
                  padding: '0.34rem 0.68rem',
                  color: '#fca5a5',
                  borderColor: 'rgba(239, 68, 68, 0.32)',
                }}
              >
                <LogOut size={13} /> Sign out
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
