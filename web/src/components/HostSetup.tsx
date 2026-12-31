import React, { useState } from 'react';
import {
  DIFFICULTY_LIST,
  PARTY_BONDS,
  type Difficulty,
  type PartyBondId,
  type PausedSessionSummary,
  type SavedPartySummary,
  type SessionDurationMinutes,
} from '@dungeon/shared';

interface HostSetupProps {
  roomCode: string;
  savedParties?: SavedPartySummary[];
  pausedSessions?: PausedSessionSummary[];
  onConfigure: (cfg: {
    difficulty: Difficulty;
    durationMinutes: SessionDurationMinutes;
    partyName: string;
    partyBond?: PartyBondId;
    partyHook?: string;
  }) => void;
  onResumeSession?: (opts: { sessionId?: string; partyId?: string }) => void;
}

const DURATION_OPTIONS: Array<{ value: SessionDurationMinutes; label: string; sub: string }> = [
  { value: 30, label: '30m Blitz', sub: '3–4 rooms' },
  { value: 60, label: '1h Delve', sub: '5–6 rooms' },
  { value: 120, label: '2h Crawl', sub: '8–10 rooms' },
  { value: 240, label: '4h Epic', sub: '12–15 rooms' },
  { value: 0, label: 'Multiday', sub: 'Pause & save anytime' },
];

export const HostSetup: React.FC<HostSetupProps> = ({
  roomCode,
  savedParties = [],
  pausedSessions = [],
  onConfigure,
  onResumeSession,
}) => {
  const [partyName, setPartyName] = useState('Crypt Delvers');
  const [durationMinutes, setDurationMinutes] = useState<SessionDurationMinutes>(30);
  const [difficulty, setDifficulty] = useState<Difficulty>('normal');
  const [partyBond, setPartyBond] = useState<PartyBondId>('ai_surprise');
  const [partyHook, setPartyHook] = useState('');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {(pausedSessions.length > 0 || savedParties.length > 0) && onResumeSession && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8, borderColor: 'var(--gold)' }}>
          <div className="badge gold">RESUME SAVED CAMPAIGN</div>
          {pausedSessions.map((s) => (
            <div
              key={s.sessionId}
              className="item-detail-card"
              style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}
            >
              <div>
                <div className="small"><strong>{s.partyName}</strong></div>
                <div className="small muted">
                  Paused: {s.dungeonTitle ?? s.pausedFromStatus} • {s.difficulty.toUpperCase()}
                </div>
              </div>
              <button
                className="gold"
                style={{ padding: '6px 10px', fontSize: '0.8rem' }}
                onClick={() => onResumeSession({ sessionId: s.sessionId })}
              >
                Resume
              </button>
            </div>
          ))}
          {savedParties.map((p) => (
            <div
              key={p.partyId}
              className="item-detail-card"
              style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}
            >
              <div>
                <div className="small"><strong>{p.name}</strong> (Tier {p.tier})</div>
                <div className="small muted">
                  Avg Lv {p.averageLevel} • {p.memberCount} heroes • {p.completedDungeons} cleared
                </div>
              </div>
              <button
                className="primary"
                style={{ padding: '6px 10px', fontSize: '0.8rem' }}
                onClick={() => onResumeSession({ partyId: p.partyId })}
              >
                Visit Town
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div>
          <div className="badge gold">HOST CONTROLLER • {roomCode}</div>
          <h2 style={{ margin: '8px 0 4px' }}>Configure New Delve</h2>
          <p className="muted small" style={{ margin: 0 }}>
            Set session length and difficulty before friends join on the TV QR code.
          </p>
        </div>

        <label>
          <span className="small muted">Party Name</span>
          <input value={partyName} onChange={(e) => setPartyName(e.target.value)} maxLength={28} />
        </label>

        <div>
          <span className="small muted">Session Length</span>
          <div className="action-grid-2" style={{ marginTop: 6 }}>
            {DURATION_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                className={durationMinutes === opt.value ? 'primary' : ''}
                onClick={() => setDurationMinutes(opt.value)}
                style={{ textAlign: 'left' }}
              >
                <div style={{ fontWeight: 700 }}>{opt.label}</div>
                <div className="small muted">{opt.sub}</div>
              </button>
            ))}
          </div>
        </div>

        <div>
          <span className="small muted">Difficulty</span>
          <div className="action-grid-2" style={{ marginTop: 6 }}>
            {DIFFICULTY_LIST.map((cfg) => (
              <button
                key={cfg.id}
                className={difficulty === cfg.id ? 'primary' : ''}
                onClick={() => setDifficulty(cfg.id)}
                style={{ textAlign: 'left' }}
              >
                <div style={{ fontWeight: 700 }}>{cfg.label}</div>
                <div className="small muted">{Math.round(cfg.ambushChance * 100)}% rest ambush</div>
              </button>
            ))}
          </div>
        </div>

        <div>
          <span className="small muted">Party Bond / Premise</span>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
            {PARTY_BONDS.map((b) => (
              <button
                key={b.id}
                type="button"
                className={partyBond === b.id ? 'primary' : ''}
                onClick={() => setPartyBond(b.id)}
                title={b.tagline}
                style={{ padding: '6px 10px', fontSize: '0.8rem' }}
              >
                {b.label}
              </button>
            ))}
          </div>
          <input
            style={{ marginTop: 6 }}
            placeholder="Optional shared premise (1 line)..."
            value={partyHook}
            onChange={(e) => setPartyHook(e.target.value)}
            maxLength={160}
          />
        </div>

        <button
          className="gold"
          onClick={() =>
            onConfigure({
              difficulty,
              durationMinutes,
              partyName,
              partyBond,
              partyHook: partyHook.trim() || undefined,
            })
          }
        >
          Open Lobby on TV
        </button>
      </div>
    </div>
  );
};
