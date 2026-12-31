import React from 'react';
import type { CampaignStoryState } from '@dungeon/shared';

interface ChronicleDrawerProps {
  originStory?: string | null;
  storyState?: CampaignStoryState | null;
  onClose: () => void;
}

export const ChronicleDrawer: React.FC<ChronicleDrawerProps> = ({
  originStory,
  storyState,
  onClose,
}) => {
  const nem = storyState?.nemesis;
  const pct = nem
    ? Math.min(100, Math.round((nem.trailProgress / Math.max(1, nem.trailThreshold)) * 100))
    : 0;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(6, 4, 12, 0.86)',
        zIndex: 60,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 14,
      }}
      onClick={onClose}
    >
      <div
        className="card"
        style={{
          width: '100%',
          maxWidth: 440,
          maxHeight: '86vh',
          overflowY: 'auto',
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
          borderColor: 'var(--gold)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 style={{ margin: 0, color: 'var(--gold)' }}>Party Chronicle</h3>
          <button type="button" style={{ padding: '4px 10px' }} onClick={onClose}>
            Close
          </button>
        </div>

        {nem && (
          <div className="item-detail-card" style={{ borderColor: nem.trailProgress >= nem.trailThreshold ? 'var(--gold)' : 'var(--accent)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
              <strong style={{ color: 'var(--gold)' }}>
                {nem.name} {nem.title}
              </strong>
              <span className={`badge ${nem.trailProgress >= nem.trailThreshold ? 'gold' : 'danger'}`}>
                {nem.trailProgress >= nem.trailThreshold
                  ? 'SHOWDOWN READY'
                  : `Trail ${nem.trailProgress}/${nem.trailThreshold}`}
              </span>
            </div>
            <div className="small muted" style={{ marginTop: 4 }}>{nem.scheme}</div>
            <div className="bar hp" style={{ marginTop: 6, height: 6 }}>
              <span style={{ width: `${pct}%`, background: 'var(--gold)' }} />
            </div>
            {nem.lastReaction && (
              <div className="small" style={{ marginTop: 6, color: '#ffb3ba' }}>
                &ldquo;{nem.lastReaction}&rdquo;
              </div>
            )}
          </div>
        )}

        {originStory && (
          <div>
            <div className="badge gold" style={{ marginBottom: 4 }}>PERMANENT ORIGIN</div>
            <p className="small" style={{ margin: 0, lineHeight: 1.45 }}>{originStory}</p>
          </div>
        )}

        {storyState && storyState.activeClues.length > 0 && (
          <div>
            <div className="badge" style={{ marginBottom: 6 }}>ACTIVE CLUES ({storyState.activeClues.length})</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              {[...storyState.activeClues].reverse().map((clue) => (
                <div key={clue.id} className="item-detail-card small">
                  {clue.text}
                </div>
              ))}
            </div>
          </div>
        )}

        {storyState && storyState.decisions.length > 0 && (
          <div>
            <div className="badge" style={{ marginBottom: 6 }}>MORAL DECISIONS</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              {[...storyState.decisions].reverse().map((dec) => (
                <div key={dec.id} className="item-detail-card small">
                  <strong>{dec.title}:</strong> {dec.chosenLabel}
                  <div className="muted">{dec.consequence}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {storyState && storyState.chronicle.length > 0 && (
          <div>
            <div className="badge" style={{ marginBottom: 6 }}>CHRONICLE</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              {[...storyState.chronicle].reverse().map((entry) => (
                <div key={entry.id} className="item-detail-card small">
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                    <strong>{entry.title}</strong>
                    <span className="muted" style={{ textTransform: 'uppercase', fontSize: '0.68rem' }}>
                      {entry.kind}
                    </span>
                  </div>
                  <div className="muted">{entry.summary}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {!originStory && (!storyState || storyState.chronicle.length === 0) && (
          <p className="small muted" style={{ margin: 0 }}>
            Your party&rsquo;s story has just begun. Choices, clues, and victories will appear here.
          </p>
        )}
      </div>
    </div>
  );
};
