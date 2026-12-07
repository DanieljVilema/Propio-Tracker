import React, { useEffect, useRef, useState } from 'react';
import {
  Trash2,
  Check,
  Plus,
  Pencil,
  X,
  GripVertical,
  Receipt,
  PiggyBank,
  ShoppingBag,
  Gift,
  Flag,
} from 'lucide-react';

const GOAL_CATEGORIES = [
  { id: 'bills', label: 'Bills', icon: Receipt, color: '#94a3b8', bg: 'rgba(148, 163, 184, 0.14)' },
  { id: 'savings', label: 'Savings', icon: PiggyBank, color: '#4ade80', bg: 'rgba(34, 197, 94, 0.14)' },
  { id: 'personal', label: 'Personal', icon: ShoppingBag, color: '#38bdf8', bg: 'rgba(56, 189, 248, 0.14)' },
  { id: 'reward', label: 'Reward', icon: Gift, color: '#fbbf24', bg: 'rgba(245, 158, 11, 0.14)' },
];

function getCategoryMeta(catId) {
  return GOAL_CATEGORIES.find((c) => c.id === catId) || GOAL_CATEGORIES[2];
}

function GoalItemRow({
  goal,
  index,
  canDrag,
  isDragging,
  isDragOver,
  isActiveGoal,
  isCallActive,
  onEditGoal,
  onDeleteGoal,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
}) {
  const barTrackRef = useRef(null);
  const prevAmountRef = useRef(goal.earnedAmount);
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState(goal.name);
  const [editCost, setEditCost] = useState(String(goal.cost));
  const [editCat, setEditCat] = useState(goal.category || 'personal');
  const cat = getCategoryMeta(goal.category);
  const CatIcon = cat.icon;

  const startEdit = () => {
    setEditName(goal.name);
    setEditCost(String(goal.cost));
    setEditCat(goal.category || 'personal');
    setEditing(true);
  };

  const commitEdit = (e) => {
    e.preventDefault();
    const parsedCost = parseFloat(editCost);
    if (!editName.trim() || isNaN(parsedCost) || parsedCost <= 0) return;
    onEditGoal?.(goal.id, { name: editName.trim(), cost: parsedCost, category: editCat });
    setEditing(false);
  };

  useEffect(() => {
    const prev = prevAmountRef.current;
    const current = goal.earnedAmount;
    if (current > prev && Math.floor(current) > Math.floor(prev) && barTrackRef.current) {
      barTrackRef.current.animate(
        [
          { transform: 'scaleY(1)', filter: 'brightness(1)' },
          { transform: 'scaleY(1.35)', filter: 'brightness(1.45)', offset: 0.4 },
          { transform: 'scaleY(1)', filter: 'brightness(1)' },
        ],
        { duration: 340, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' }
      );
    }
    prevAmountRef.current = current;
  }, [goal.earnedAmount]);

  const showWithToday = !goal.isFunded && (goal.withTodayPct || 0) > goal.earnedPct + 0.2;
  const showProjected =
    !goal.isFunded && goal.projectedPct > Math.max(goal.earnedPct, goal.withTodayPct || 0) + 0.2;
  const earnedDisplay =
    goal.isFunded || goal.earnedAmount === 0
      ? `$${goal.earnedAmount.toFixed(0)}`
      : `$${goal.earnedAmount.toFixed(2)}`;

  if (editing) {
    return (
      <form
        onSubmit={commitEdit}
        className="goal-row"
        style={{
          padding: '0.65rem 0.75rem',
          borderRadius: '10px',
          background: 'rgba(15, 23, 42, 0.7)',
          border: '1px solid rgba(56, 189, 248, 0.3)',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.5rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
          {GOAL_CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setEditCat(c.id)}
              className={`preset-chip ${editCat === c.id ? 'active' : ''}`}
            >
              {c.label}
            </button>
          ))}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
          <input
            type="text"
            value={editName}
            onChange={(e) => setEditName(e.target.value)}
            className="input"
            style={{ flex: 1, minWidth: '140px', padding: '0.34rem 0.55rem', fontSize: '0.84rem' }}
            placeholder="Goal name"
            required
          />
          <input
            type="number"
            step="1"
            min="1"
            value={editCost}
            onChange={(e) => setEditCost(e.target.value)}
            className="input font-mono"
            style={{ width: '96px', padding: '0.34rem 0.55rem', fontSize: '0.84rem' }}
            placeholder="$"
            required
          />
          <button type="submit" className="btn btn-primary" style={{ padding: '0.35rem 0.7rem', fontSize: '0.78rem' }}>
            <Check size={13} /> Save
          </button>
          <button
            type="button"
            onClick={() => setEditing(false)}
            className="ghost-action"
            style={{ padding: '0.32rem' }}
            aria-label="Cancel edit"
          >
            <X size={14} />
          </button>
        </div>
      </form>
    );
  }

  return (
    <div
      className="goal-row"
      draggable={canDrag && !editing}
      onDragStart={(e) => canDrag && onDragStart?.(index, e)}
      onDragOver={(e) => canDrag && onDragOver?.(index, e)}
      onDrop={(e) => canDrag && onDrop?.(index, e)}
      onDragEnd={onDragEnd}
      style={{
        opacity: isDragging ? 0.45 : 1,
        borderTop: isDragOver ? '2px solid #38bdf8' : '2px solid transparent',
        paddingTop: isDragOver ? '0.35rem' : undefined,
        transition: 'opacity 0.15s ease, border-color 0.12s ease',
      }}
    >
      <div className="flex-between" style={{ marginBottom: '0.45rem', gap: '0.65rem', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.48rem', minWidth: 0, flexWrap: 'wrap' }}>
          {canDrag && (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                color: 'var(--text-muted)',
                cursor: 'grab',
                marginRight: '-0.1rem',
              }}
              title="Drag to reorder funding priority"
              aria-hidden="true"
            >
              <GripVertical size={14} />
            </span>
          )}
          <span
            className="category-badge"
            style={{ background: cat.bg, color: cat.color }}
            title={`Category: ${cat.label}`}
          >
            <CatIcon size={11} />
            {cat.label}
          </span>

          <span
            style={{
              fontWeight: 600,
              fontSize: '0.92rem',
              color: goal.isFunded ? 'var(--text-secondary)' : '#f8fafc',
            }}
          >
            {goal.name}
          </span>

          {goal.isFunded ? (
            <span className="goal-badge funded">
              <Check size={11} /> Covered
            </span>
          ) : goal.finishesToday ? (
            <span className="goal-badge today">Finishes today</span>
          ) : goal.willUnlock && goal.unlockLabel ? (
            <span className="goal-badge projected">Covered {goal.unlockLabel}</span>
          ) : goal.shortfallFromPlan > 0 ? (
            <span className="goal-badge muted">${goal.shortfallFromPlan.toFixed(0)} short</span>
          ) : null}

          {goal.todayFundedAmount >= 0.01 && (
            <span
              className="font-mono"
              style={{
                fontSize: '0.7rem',
                fontWeight: 600,
                color: 'var(--color-primary-bright)',
              }}
            >
              +${goal.todayFundedAmount.toFixed(2)} today
            </span>
          )}

          {isActiveGoal && isCallActive && !goal.isFunded && (
            <span className="goal-badge live">Funding live</span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexShrink: 0 }}>
          <span className="font-mono" style={{ fontSize: '0.84rem', color: 'var(--text-muted)', marginRight: '0.1rem' }}>
            <strong style={{ color: goal.isFunded ? 'var(--color-primary-bright)' : 'var(--text-primary)' }}>
              {earnedDisplay}
            </strong>{' '}
            / ${goal.cost.toFixed(0)}
          </span>

          {onEditGoal && (
            <button
              type="button"
              onClick={startEdit}
              className="goal-delete-btn"
              aria-label={`Edit goal ${goal.name}`}
              title="Edit goal name or amount"
            >
              <Pencil size={12} />
            </button>
          )}

          <button
            type="button"
            onClick={() => onDeleteGoal(goal.id)}
            className="goal-delete-btn"
            aria-label={`Remove goal ${goal.name}`}
            title="Remove item"
          >
            <Trash2 size={13} />
          </button>
        </div>
      </div>

      <div
        ref={barTrackRef}
        style={{
          position: 'relative',
          height: '7px',
          backgroundColor: 'var(--bg-track, #1e2736)',
          borderRadius: '999px',
          overflow: 'hidden',
        }}
      >
        {showProjected && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              width: `${goal.projectedPct}%`,
              background: 'rgba(148, 163, 184, 0.34)',
              borderRadius: '999px',
              transition: 'width 0.3s ease',
            }}
          />
        )}
        {showWithToday && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              width: `${goal.withTodayPct}%`,
              background: 'rgba(56, 189, 248, 0.65)',
              borderRadius: '999px',
              transition: 'width 0.3s ease',
            }}
          />
        )}
        <div
          className={isActiveGoal && isCallActive && !goal.isFunded ? 'progress-bar-active' : ''}
          style={{
            position: 'relative',
            height: '100%',
            width: `${goal.earnedPct}%`,
            background: goal.isFunded
              ? '#22c55e'
              : 'linear-gradient(90deg, #16a34a, #4ade80)',
            borderRadius: '999px',
            transition: 'width 0.35s ease-out',
          }}
        />
      </div>
    </div>
  );
}

export function GoalList({
  goalMilestones = [],
  paycheckGoal = 600,
  totalAllocatedGoals = 0,
  activeGoalId = null,
  isCallActive = false,
  onAddGoal,
  onEditGoal,
  onReorderGoal,
  onDeleteGoal,
  onSyncMainGoal,
}) {
  const [name, setName] = useState('');
  const [cost, setCost] = useState('');
  const [category, setCategory] = useState('bills');
  const [showAddForm, setShowAddForm] = useState(false);
  const [dragIdx, setDragIdx] = useState(null);
  const [overIdx, setOverIdx] = useState(null);

  const handleDragStart = (idx, e) => {
    setDragIdx(idx);
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', String(idx));
    }
  };

  const handleDragOver = (idx, e) => {
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
    if (overIdx !== idx) setOverIdx(idx);
  };

  const handleDrop = (idx, e) => {
    e.preventDefault();
    if (dragIdx !== null && dragIdx !== idx) {
      onReorderGoal?.(dragIdx, idx);
    }
    setDragIdx(null);
    setOverIdx(null);
  };

  const handleDragEnd = () => {
    setDragIdx(null);
    setOverIdx(null);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const parsedCost = parseFloat(cost);
    if (!name.trim() || isNaN(parsedCost) || parsedCost <= 0) return;
    onAddGoal({ name: name.trim(), cost: parsedCost, category });
    setName('');
    setCost('');
    setShowAddForm(false);
  };

  const isFormVisible = showAddForm || goalMilestones.length === 0;
  const unallocated = Math.max(0, paycheckGoal - totalAllocatedGoals);
  const exceedsMain = totalAllocatedGoals > paycheckGoal + 1;

  return (
    <section className="card">
      <div className="flex-between" style={{ marginBottom: '1.1rem', gap: '0.65rem', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
          <Flag size={14} color="#38bdf8" />
          <span className="section-label" style={{ color: 'var(--text-primary)' }}>
            What Your ${Math.round(paycheckGoal)} Pays For
          </span>
          {goalMilestones.length > 0 && (
            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
              {exceedsMain
                ? `$${Math.round(totalAllocatedGoals)} listed`
                : unallocated > 0
                ? `$${Math.round(totalAllocatedGoals)} assigned · $${Math.round(unallocated)} free`
                : '100% assigned'}
            </span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          {exceedsMain && onSyncMainGoal && (
            <button
              type="button"
              onClick={() => onSyncMainGoal(Math.round(totalAllocatedGoals))}
              className="editable-tag"
              style={{ color: '#38bdf8', borderColor: 'rgba(56, 189, 248, 0.35)' }}
            >
              Set main goal to ${Math.round(totalAllocatedGoals)}
            </button>
          )}

          {goalMilestones.length > 0 && (
            <button
              type="button"
              onClick={() => setShowAddForm((s) => !s)}
              className="btn btn-ghost"
              style={{
                padding: '0.32rem 0.7rem',
                fontSize: '0.78rem',
                color: 'var(--text-primary)',
                borderColor: 'rgba(148, 163, 184, 0.28)',
              }}
            >
              <Plus size={13} /> {showAddForm ? 'Close' : 'Add Goal'}
            </button>
          )}
        </div>
      </div>

      {goalMilestones.length > 0 && (
        <p style={{ margin: '-0.55rem 0 0.95rem', fontSize: '0.76rem', color: 'var(--text-muted)' }}>
          Goals fill automatically from top to bottom
          {goalMilestones.length > 1 && onReorderGoal ? ' — drag rows to reprioritize.' : '.'}
        </p>
      )}

      {goalMilestones.length > 0 ? (
        <>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
            {goalMilestones.map((goal, idx) => (
              <GoalItemRow
                key={goal.id}
                goal={goal}
                index={idx}
                canDrag={Boolean(onReorderGoal && goalMilestones.length > 1)}
                isDragging={dragIdx === idx}
                isDragOver={overIdx === idx && dragIdx !== null && dragIdx !== idx}
                isActiveGoal={goal.id === activeGoalId}
                isCallActive={isCallActive}
                onEditGoal={onEditGoal}
                onDeleteGoal={onDeleteGoal}
                onDragStart={handleDragStart}
                onDragOver={handleDragOver}
                onDrop={handleDrop}
                onDragEnd={handleDragEnd}
              />
            ))}
          </div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.85rem',
              flexWrap: 'wrap',
              marginTop: '0.95rem',
              paddingTop: '0.7rem',
              borderTop: '1px solid var(--border-subtle)',
              fontSize: '0.72rem',
              color: 'var(--text-muted)',
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
              <span style={{ width: 8, height: 8, borderRadius: '999px', background: '#22c55e' }} />
              Earned
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
              <span style={{ width: 8, height: 8, borderRadius: '999px', background: '#38bdf8' }} />
              Rest of today
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
              <span style={{ width: 8, height: 8, borderRadius: '999px', background: '#94a3b8' }} />
              Future days
            </span>
          </div>
        </>
      ) : (
        <p style={{ margin: '0 0 0.85rem', fontSize: '0.84rem', color: 'var(--text-muted)' }}>
          Break your ${Math.round(paycheckGoal)} target into concrete items (Bills, Savings, Personal, or a Reward) so you see exactly what your shifts are paying for.
        </p>
      )}

      {isFormVisible && (
        <form
          onSubmit={handleSubmit}
          style={{
            marginTop: goalMilestones.length > 0 ? '1.1rem' : 0,
            paddingTop: goalMilestones.length > 0 ? '0.95rem' : 0,
            borderTop: goalMilestones.length > 0 ? '1px solid var(--border-subtle)' : 'none',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.65rem',
          }}
        >
          {/* Simple Goal Type Selector */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginRight: '0.2rem' }}>
              Type:
            </span>
            {GOAL_CATEGORIES.map((c) => {
              const Icon = c.icon;
              const selected = category === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCategory(c.id)}
                  className="category-pick-btn"
                  style={{
                    background: selected ? c.bg : 'transparent',
                    borderColor: selected ? c.color : 'var(--border-subtle)',
                    color: selected ? c.color : 'var(--text-muted)',
                  }}
                >
                  <Icon size={12} /> {c.label}
                </button>
              );
            })}
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 110px auto',
              gap: '0.5rem',
              alignItems: 'center',
            }}
          >
            <input
              id="goal-name-input"
              name="goalName"
              type="text"
              className="input"
              placeholder="e.g. Rent & Internet, Emergency Savings, Headset..."
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <input
              id="goal-cost-input"
              name="goalCost"
              type="number"
              step="1"
              min="1"
              className="input font-mono"
              placeholder="$ Amount"
              value={cost}
              onChange={(e) => setCost(e.target.value)}
            />
            <button type="submit" className="btn btn-primary" style={{ padding: '0.58rem 0.9rem' }}>
              <Plus size={15} /> Add
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
