import React from 'react';
import { Check, Zap, Crown } from 'lucide-react';

const LEVEL_CONFIG = [
  { level: 1, name: 'Despegue', range: '0h - 2h', startMin: 0, endMin: 120 },
  { level: 2, name: 'En Marcha', range: '2h - 4h', startMin: 120, endMin: 240 },
  { level: 3, name: 'Rendimiento', range: '4h - 6h', startMin: 240, endMin: 360 },
  { level: 4, name: 'Misión Cumplida', range: '6h - 8h', startMin: 360, endMin: 480 },
];

export function DayLevelProgress({ totalSecondsToday }) {
  const totalMinutes = (totalSecondsToday || 0) / 60;
  const isOverdrive = totalMinutes >= 480;

  // Cálculo modular de nivel y minutos en nivel
  const currentLevelIndex = isOverdrive ? 5 : Math.min(Math.floor(totalMinutes / 120) + 1, 4);
  const mActual = isOverdrive
    ? 120 + (totalMinutes - 480)
    : totalMinutes % 120;

  const xpPercent = isOverdrive
    ? 100
    : Math.min((mActual / 120) * 100, 100);

  // Formateador de tiempo secundario "1h 44m"
  const formatSecondaryTime = (seconds) => {
    const hrs = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    if (hrs === 0) return `${mins}m`;
    return `${hrs}h ${mins}m`;
  };

  const currentLevelData = isOverdrive
    ? { level: 5, name: 'Modo Overdrive', range: '> 8h' }
    : LEVEL_CONFIG[currentLevelIndex - 1];

  const minsRemainingInLevel = isOverdrive
    ? 0
    : Math.max(0, 120 - Math.floor(mActual));

  return (
    <div className="day-level-progress-container">
      {/* Header del Nivel */}
      <div className="flex-between" style={{ marginBottom: '0.6rem', alignItems: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          {isOverdrive ? (
            <span className="level-badge overdrive">
              <Crown size={14} /> Overdrive
            </span>
          ) : (
            <span className="level-badge">
              Nivel {currentLevelData.level}
            </span>
          )}
          <span style={{ fontWeight: '700', fontSize: '1rem', color: 'var(--text-primary)' }}>
            {currentLevelData.name}
          </span>
          <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
            ({currentLevelData.range})
          </span>
        </div>

        <div style={{ fontSize: '0.8rem', fontWeight: '600', color: 'var(--color-primary)' }}>
          {isOverdrive ? (
            <span>+{(totalMinutes - 480).toFixed(0)} min extra</span>
          ) : (
            <span>Faltan {minsRemainingInLevel} min para Nivel {Math.min(currentLevelIndex + 1, 4)}</span>
          )}
        </div>
      </div>

      {/* Barra de XP del Nivel */}
      <div className="xp-bar-wrapper">
        <div
          className="xp-bar-fill"
          style={{ width: `${xpPercent}%` }}
        />
      </div>

      <div className="flex-between" style={{ marginTop: '0.35rem', marginBottom: '0.75rem', fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
        <span>XP: {xpPercent.toFixed(1)}%</span>
        <span>
          {isOverdrive
            ? `${Math.floor(mActual)} min en nivel`
            : `${Math.floor(mActual)} / 120 min`}
        </span>
      </div>

      {/* 4 Bloques Discretos estilo Apple */}
      <div className="level-blocks-grid">
        {LEVEL_CONFIG.map((cfg) => {
          const isCompleted = isOverdrive || cfg.level < currentLevelIndex;
          const isActive = !isOverdrive && cfg.level === currentLevelIndex;
          const isLocked = !isOverdrive && cfg.level > currentLevelIndex;

          return (
            <div
              key={cfg.level}
              className={`level-block ${isCompleted ? 'completed' : ''} ${isActive ? 'active' : ''} ${isLocked ? 'locked' : ''}`}
            >
              <div className="level-block-header">
                <span className="level-block-num">B{cfg.level}</span>
                {isCompleted && <Check size={13} className="level-block-icon done" />}
                {isActive && <Zap size={13} className="level-block-icon active" />}
              </div>
              <div className="level-block-title">{cfg.name}</div>
              <div className="level-block-sub">{cfg.range}</div>
            </div>
          );
        })}

        {/* Indicador de Overdrive si aplica */}
        {isOverdrive && (
          <div className="level-block overdrive completed">
            <div className="level-block-header">
              <span className="level-block-num">VIP</span>
              <Crown size={13} className="level-block-icon done" />
            </div>
            <div className="level-block-title">Overdrive</div>
            <div className="level-block-sub">+8 Horas</div>
          </div>
        )}
      </div>

      {/* Tiempo total secundario y discreto */}
      <div className="secondary-time-row">
        <span>Tiempo acumulado del día: <strong>{formatSecondaryTime(totalSecondsToday || 0)}</strong></span>
      </div>
    </div>
  );
}
