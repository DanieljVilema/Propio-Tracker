import React, { useState } from 'react';
import {
  X,
  HelpCircle,
  Compass,
  MessageSquarePlus,
  BookOpen,
  PlugZap,
  Target,
  PictureInPicture2,
  CloudCheck,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  CheckCircle2,
  Send,
  Bug,
  Lightbulb,
} from 'lucide-react';

const TOUR_STEPS = [
  {
    id: 'sensor',
    badge: 'Step 1 of 4',
    title: 'Hands-Free Auto-Sensor',
    icon: PlugZap,
    accent: '#4ade80',
    body: 'Install the free Edge extension once, then press F5 on your interpreter portal tab. After that, every OPI and VRI call starts and stops automatically — even during silent holds.',
    tip: 'If the sensor ever says waiting, just switch to your portal tab and refresh once (F5).',
    actionLabel: 'Open Auto-Sensor Setup',
    actionType: 'sensor',
  },
  {
    id: 'paycheck',
    badge: 'Step 2 of 4',
    title: 'Paycheck Goal & Portal Balance',
    icon: Target,
    accent: '#38bdf8',
    body: 'Set your 14-day or Monthly goal in Section 02. Anytime your tracker is slightly behind your portal, click "Update Balance" and type your real portal total — Auto-Fit instantly recalculates how many hours/day you need.',
    tip: 'Your "Left For Today\'s Shift" countdown updates live with every second you interpret.',
  },
  {
    id: 'buddy',
    badge: 'Step 3 of 4',
    title: 'Floating Mini-Timer & Surge Windows',
    icon: PictureInPicture2,
    accent: '#fbbf24',
    body: 'Open the Floating Mini-Timer from Section 01 to keep a tiny always-on-top HUD over your portal. On-call it shows your live timer + call earnings; idle it shows today\'s total + shift time left.',
    tip: 'Got a surge email? Click "Surge Window", pick CST/EST or Local time, and calls starting inside the window automatically bill at the boosted rate.',
  },
  {
    id: 'backup',
    badge: 'Step 4 of 4',
    title: 'Personal Goals & Cloud Backup',
    icon: CloudCheck,
    accent: '#a78bfa',
    body: 'Add bills or savings targets in Section 03 and drag them to prioritize what your paycheck funds first. Turn on Google Cloud Backup in your profile to keep your history safe across computers.',
    tip: 'Choose Instant, Daily, Weekly, or Manual cloud backup anytime from your profile button.',
    actionLabel: 'Open Cloud Backup',
    actionType: 'account',
  },
];

const FAQ_ITEMS = [
  {
    q: "My Auto-Sensor is installed, why didn't a call start automatically?",
    a: 'Switch to your interpreter portal tab and press F5 once so the extension attaches to the page. Also verify the Auto-Sensor switch in Section 01 is Armed (green).',
  },
  {
    q: 'Why does my portal show base pay instead of Surge right away?',
    a: 'Most interpreter portals display base per-minute pay in live job history and add surge bonuses later on your pay statement. The tracker previews your real surge total live so you know what you actually earned.',
  },
  {
    q: 'Will I lose my data if my computer turns off or restarts?',
    a: 'No. Every finished call, goal, pay rate, and balance is written directly to your browser disk and survives restarts. Sign in to Cloud Backup if you also want protection when clearing browser history or switching PCs.',
  },
  {
    q: 'Where do I edit my OPI/VRI pay rates or Reset Today?',
    a: 'Click "Edit Rate" in Section 01 (Today\'s Shift) to update your OPI, VRI, Default Surge rates, default shift hours, or clear today\'s log.',
  },
];

export function HelpModal({
  user,
  alias,
  onOpenAutoSetup,
  onOpenAccount,
  onSubmitFeedback,
  onClose,
}) {
  const [activeTab, setActiveTab] = useState('tour'); // 'tour' | 'faq' | 'feedback'
  const [tourIndex, setTourIndex] = useState(0);
  const [openFaqIdx, setOpenFaqIdx] = useState(0);

  // Feedback form state
  const [category, setCategory] = useState('bug');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [sentSuccess, setSentSuccess] = useState(false);
  const [submitError, setSubmitError] = useState(null);

  const currentStep = TOUR_STEPS[tourIndex];
  const StepIcon = currentStep.icon;

  const handleSendFeedback = async (e) => {
    e.preventDefault();
    if (!message.trim()) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      await onSubmitFeedback({ category, message });
      setSentSuccess(true);
      setMessage('');
    } catch (err) {
      setSubmitError(err?.message || 'Could not send feedback right now. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-content card"
        style={{ maxWidth: '490px', padding: '1.15rem 1.3rem' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex-between" style={{ marginBottom: '0.85rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <HelpCircle size={18} color="#38bdf8" />
            <h3 style={{ margin: 0, fontSize: '1.04rem' }}>Help, Tour &amp; Feedback</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="btn-ghost"
            style={{ border: 'none', borderRadius: '8px', padding: '0.32rem' }}
            aria-label="Close help"
          >
            <X size={17} />
          </button>
        </div>

        {/* 3-Tab Switcher */}
        <div
          className="help-tab-bar"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
            gap: '0.3rem',
            padding: '0.25rem',
            borderRadius: '10px',
            background: 'var(--bg-well)',
            border: '1px solid var(--border-subtle)',
            marginBottom: '0.95rem',
          }}
        >
          {[
            { id: 'tour', label: 'Quick Tour', icon: <Compass size={13} /> },
            { id: 'faq', label: 'FAQ', icon: <BookOpen size={13} /> },
            { id: 'feedback', label: 'Report / Idea', icon: <MessageSquarePlus size={13} /> },
          ].map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  if (tab.id === 'feedback') setSentSuccess(false);
                }}
                className={`window-tab ${isActive ? 'active' : ''}`}
                style={{ padding: '0.42rem 0.5rem', fontSize: '0.76rem' }}
              >
                {tab.icon}
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* ================= TAB 1: GUIDED TOUR ================= */}
        {activeTab === 'tour' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            <div
              style={{
                padding: '1rem',
                borderRadius: '12px',
                background: 'var(--bg-well)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <div className="flex-between" style={{ marginBottom: '0.55rem' }}>
                <span
                  style={{
                    fontSize: '0.68rem',
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.08em',
                    color: currentStep.accent,
                  }}
                >
                  {currentStep.badge}
                </span>
                <div style={{ display: 'flex', gap: '0.28rem' }}>
                  {TOUR_STEPS.map((s, idx) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setTourIndex(idx)}
                      aria-label={`Go to step ${idx + 1}`}
                      style={{
                        width: idx === tourIndex ? '18px' : '7px',
                        height: '7px',
                        borderRadius: '999px',
                        border: 'none',
                        padding: 0,
                        cursor: 'pointer',
                        background:
                          idx === tourIndex ? currentStep.accent : 'var(--border-strong)',
                        transition: 'all 0.16s ease',
                      }}
                    />
                  ))}
                </div>
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  marginBottom: '0.45rem',
                }}
              >
                <StepIcon size={18} color={currentStep.accent} />
                <div style={{ fontWeight: 700, fontSize: '0.96rem', color: 'var(--text-primary)' }}>
                  {currentStep.title}
                </div>
              </div>

              <p
                style={{
                  margin: '0 0 0.7rem',
                  fontSize: '0.81rem',
                  color: 'var(--text-secondary)',
                  lineHeight: 1.55,
                }}
              >
                {currentStep.body}
              </p>

              <div
                style={{
                  padding: '0.58rem 0.72rem',
                  borderRadius: '8px',
                  background: 'rgba(56, 189, 248, 0.08)',
                  border: '1px solid rgba(56, 189, 248, 0.22)',
                  fontSize: '0.75rem',
                  color: 'var(--text-secondary)',
                  lineHeight: 1.45,
                }}
              >
                <strong>Tip:</strong> {currentStep.tip}
              </div>

              {currentStep.actionLabel && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    if (currentStep.actionType === 'sensor') onOpenAutoSetup?.();
                    if (currentStep.actionType === 'account') onOpenAccount?.();
                  }}
                  className="ghost-action"
                  style={{ marginTop: '0.7rem', fontSize: '0.76rem', padding: '0.4rem 0.75rem' }}
                >
                  {currentStep.actionLabel} →
                </button>
              )}
            </div>

            <div className="flex-between" style={{ gap: '0.5rem' }}>
              <button
                type="button"
                disabled={tourIndex === 0}
                onClick={() => setTourIndex((i) => Math.max(0, i - 1))}
                className="ghost-action"
                style={{
                  opacity: tourIndex === 0 ? 0.45 : 1,
                  cursor: tourIndex === 0 ? 'default' : 'pointer',
                }}
              >
                <ChevronLeft size={14} /> Back
              </button>

              {tourIndex < TOUR_STEPS.length - 1 ? (
                <button
                  type="button"
                  onClick={() => setTourIndex((i) => Math.min(TOUR_STEPS.length - 1, i + 1))}
                  className="btn btn-primary"
                  style={{ padding: '0.48rem 1rem', fontSize: '0.8rem' }}
                >
                  Next <ChevronRight size={14} />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onClose}
                  className="btn btn-primary"
                  style={{ padding: '0.48rem 1rem', fontSize: '0.8rem' }}
                >
                  Got it ✓
                </button>
              )}
            </div>
          </div>
        )}

        {/* ================= TAB 2: QUICK FAQ ================= */}
        {activeTab === 'faq' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.48rem' }}>
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaqIdx === idx;
              return (
                <div
                  key={item.q}
                  style={{
                    borderRadius: '10px',
                    background: 'var(--bg-well)',
                    border: '1px solid var(--border-subtle)',
                    overflow: 'hidden',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => setOpenFaqIdx(isOpen ? -1 : idx)}
                    style={{
                      width: '100%',
                      background: 'none',
                      border: 'none',
                      padding: '0.68rem 0.85rem',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '0.6rem',
                      textAlign: 'left',
                      color: 'var(--text-primary)',
                      fontSize: '0.8rem',
                      fontWeight: 600,
                      fontFamily: 'inherit',
                      cursor: 'pointer',
                    }}
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      size={14}
                      style={{
                        flexShrink: 0,
                        transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                        transition: 'transform 0.15s ease',
                        color: 'var(--text-muted)',
                      }}
                    />
                  </button>
                  {isOpen && (
                    <div
                      style={{
                        padding: '0 0.85rem 0.72rem',
                        fontSize: '0.77rem',
                        color: 'var(--text-secondary)',
                        lineHeight: 1.5,
                      }}
                    >
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* ================= TAB 3: BUG REPORT / FEEDBACK ================= */}
        {activeTab === 'feedback' && (
          <div>
            {sentSuccess ? (
              <div
                style={{
                  padding: '1.15rem 1rem',
                  borderRadius: '12px',
                  background: 'rgba(34, 197, 94, 0.1)',
                  border: '1px solid rgba(34, 197, 94, 0.35)',
                  textAlign: 'center',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '0.5rem',
                }}
              >
                <CheckCircle2 size={26} color="#4ade80" />
                <div style={{ fontWeight: 700, fontSize: '0.94rem', color: 'var(--text-primary)' }}>
                  Feedback sent — thank you!
                </div>
                <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                  Your message was saved straight to the developer inbox.
                </p>
                <button
                  type="button"
                  onClick={() => setSentSuccess(false)}
                  className="ghost-action"
                  style={{ marginTop: '0.35rem', fontSize: '0.75rem' }}
                >
                  Send another message
                </button>
              </div>
            ) : (
              <form
                onSubmit={handleSendFeedback}
                style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}
              >
                <div>
                  <div className="section-label" style={{ marginBottom: '0.4rem' }}>
                    What is this about?
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.4rem' }}>
                    {[
                      { id: 'bug', label: 'Bug Report', icon: <Bug size={13} /> },
                      { id: 'idea', label: 'Feature Idea', icon: <Lightbulb size={13} /> },
                      { id: 'question', label: 'Question', icon: <HelpCircle size={13} /> },
                    ].map((cat) => {
                      const active = category === cat.id;
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => setCategory(cat.id)}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '0.35rem',
                            padding: '0.46rem 0.4rem',
                            borderRadius: '8px',
                            fontSize: '0.74rem',
                            fontWeight: 600,
                            fontFamily: 'inherit',
                            cursor: 'pointer',
                            border: active
                              ? '1px solid rgba(56, 189, 248, 0.65)'
                              : '1px solid var(--border-subtle)',
                            background: active
                              ? 'rgba(56, 189, 248, 0.14)'
                              : 'var(--bg-well)',
                            color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                          }}
                        >
                          {cat.icon} {cat.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label
                    style={{
                      display: 'block',
                      fontSize: '0.75rem',
                      color: 'var(--text-secondary)',
                      marginBottom: '0.35rem',
                    }}
                  >
                    Message
                  </label>
                  <textarea
                    className="input"
                    rows={4}
                    maxLength={1200}
                    required
                    placeholder={
                      category === 'bug'
                        ? 'Tell me what happened (e.g., timer issue, portal button, rate calculation)...'
                        : category === 'idea'
                          ? 'What would make your shifts easier?'
                          : 'Ask anything about the tracker...'
                    }
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    style={{ resize: 'vertical', minHeight: '92px', lineHeight: 1.45 }}
                  />
                </div>

                {submitError && (
                  <div style={{ fontSize: '0.76rem', color: '#f87171' }}>{submitError}</div>
                )}

                <div className="flex-between" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                    Sending as{' '}
                    <strong>{alias || user?.displayName || user?.email || 'Anonymous'}</strong>
                  </span>
                  <button
                    type="submit"
                    disabled={submitting || !message.trim()}
                    className="btn btn-primary"
                    style={{ padding: '0.5rem 1rem', fontSize: '0.8rem' }}
                  >
                    <Send size={13} />
                    {submitting ? 'Sending…' : 'Send Feedback'}
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
