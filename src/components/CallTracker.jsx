import React, { useMemo } from 'react';
import { Phone, PhoneOff, Target, Sparkles, CheckCircle } from 'lucide-react';

export function CallTracker({
    isCallActive,
    onToggle,
    currentEarnings,
    durationSeconds,
    ratePerMinute,
    goals = [],
    totalEarnings = 0
}) {
    const formatTime = (totalSeconds) => {
        const hours = Math.floor(totalSeconds / 3600);
        const minutes = Math.floor((totalSeconds % 3600) / 60);
        const seconds = Math.floor(totalSeconds % 60);
        return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
    };

    const seconds = Math.floor(durationSeconds % 60);

    // Cálculo de la meta activa que se está alimentando en tiempo real
    const targetGoalInfo = useMemo(() => {
        if (!goals || goals.length === 0) return null;

        const baselineEarnings = Math.max(0, totalEarnings - currentEarnings);

        let accumulatedNeeded = 0;
        for (let i = 0; i < goals.length; i++) {
            const goal = goals[i];
            const goalStart = accumulatedNeeded;
            const goalEnd = accumulatedNeeded + goal.cost;
            accumulatedNeeded = goalEnd;

            const baselineProgress = Math.max(0, Math.min(goal.cost, baselineEarnings - goalStart));
            const wasCompletedBefore = baselineProgress >= goal.cost;

            const currentProgress = Math.max(0, Math.min(goal.cost, totalEarnings - goalStart));
            const isCompletedNow = currentProgress >= goal.cost;

            if (!wasCompletedBefore) {
                const justCovered = isCompletedNow && isCallActive;
                const remaining = Math.max(0, goal.cost - currentProgress);
                const percent = Math.min(100, (currentProgress / goal.cost) * 100);

                return {
                    goal,
                    currentProgress,
                    remaining,
                    percent,
                    justCovered,
                    allCompleted: false
                };
            }
        }

        return { allCompleted: true };
    }, [goals, totalEarnings, currentEarnings, isCallActive]);

    return (
        <div className="card" style={{ textAlign: 'center', position: 'relative', overflow: 'hidden' }}>
            {isCallActive && (
                <div className="animate-pulse-glow" style={{
                    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
                    borderRadius: 'var(--radius)', pointerEvents: 'none', border: '2px solid var(--color-primary)'
                }} />
            )}

            <div style={{ textAlign: 'right', marginBottom: '1rem' }}>
                <div style={{ fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
                    Rate: <span style={{ color: 'white' }}>${ratePerMinute}/min</span>
                </div>
            </div>

            <div style={{ position: 'relative', padding: '1.5rem 0', marginBottom: '1.5rem' }}>
                {/* Clock Animation */}
                <div style={{
                    position: 'absolute',
                    top: '50%',
                    left: '50%',
                    transform: 'translate(-50%, -50%)',
                    pointerEvents: 'none',
                    zIndex: 0,
                    opacity: 0.5
                }}>
                    <MinuteProgress seconds={seconds} />
                </div>

                <div style={{ position: 'relative', zIndex: 1 }}>
                    <div style={{ fontSize: '4rem', fontWeight: '700', fontFamily: 'monospace', lineHeight: 1 }}>
                        {formatTime(durationSeconds)}
                    </div>
                    <div style={{ fontSize: '2.5rem', fontWeight: '600', color: 'var(--color-primary)', marginTop: '0.5rem' }}>
                        ${currentEarnings.toFixed(2)}
                    </div>
                    <div style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>Current Call Earnings</div>
                </div>
            </div>

            {/* Radar de Próxima Meta */}
            {targetGoalInfo && (
                <div style={{ marginBottom: '1.5rem' }}>
                    {targetGoalInfo.allCompleted ? (
                        <div className="radar-badge-completed">
                            <Sparkles size={15} /> ¡Todas tus metas de hoy alcanzadas!
                        </div>
                    ) : targetGoalInfo.justCovered ? (
                        <div className="radar-badge-just-covered">
                            <CheckCircle size={16} /> ¡Meta "{targetGoalInfo.goal.name}" cubierta con esta llamada! 🎉
                        </div>
                    ) : (
                        <div className="call-goal-radar">
                            <div className="flex-between" style={{ fontSize: '0.85rem', marginBottom: '0.4rem' }}>
                                <span style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontWeight: '600' }}>
                                    <Target size={14} color="var(--color-primary)" />
                                    <span>Alimentando: <strong>{targetGoalInfo.goal.name}</strong></span>
                                </span>
                                <span style={{ color: 'var(--color-primary)', fontWeight: '600' }}>
                                    Faltan ${targetGoalInfo.remaining.toFixed(2)}
                                </span>
                            </div>
                            <div className="radar-progress-track">
                                <div
                                    className="radar-progress-fill"
                                    style={{ width: `${targetGoalInfo.percent}%` }}
                                />
                            </div>
                            <div className="flex-between" style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginTop: '0.3rem' }}>
                                <span>${targetGoalInfo.currentProgress.toFixed(2)} / ${targetGoalInfo.goal.cost.toFixed(2)}</span>
                                <span>{targetGoalInfo.percent.toFixed(0)}%</span>
                            </div>
                        </div>
                    )}
                </div>
            )}

            <button
                onClick={onToggle}
                className={isCallActive ? 'btn btn-danger' : 'btn btn-primary'}
                style={{
                    width: '100%',
                    padding: '1.5rem',
                    fontSize: '1.2rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '1rem'
                }}
            >
                {isCallActive ? (
                    <>
                        <PhoneOff size={24} /> Stop Call
                    </>
                ) : (
                    <>
                        <Phone size={24} /> Start Call
                    </>
                )}
            </button>
        </div>
    );
}

const MinuteProgress = ({ seconds }) => {
    const radius = 130;
    const stroke = 4;
    const normalizedRadius = radius - stroke * 2;
    const circumference = normalizedRadius * 2 * Math.PI;
    const strokeDashoffset = circumference - (seconds / 60) * circumference;

    return (
        <svg
            height={radius * 2}
            width={radius * 2}
            style={{ transform: 'rotate(-90deg)', overflow: 'visible' }}
        >
            <circle
                stroke="rgba(255,255,255,0.05)"
                strokeWidth={stroke}
                fill="transparent"
                r={normalizedRadius}
                cx={radius}
                cy={radius}
            />
            <circle
                stroke="var(--color-primary)"
                strokeWidth={stroke}
                strokeDasharray={circumference + ' ' + circumference}
                style={{ strokeDashoffset, transition: 'stroke-dashoffset 0.1s linear' }}
                strokeLinecap="round"
                fill="transparent"
                r={normalizedRadius}
                cx={radius}
                cy={radius}
                filter="drop-shadow(0 0 6px var(--color-primary))"
            />
        </svg>
    );
};
