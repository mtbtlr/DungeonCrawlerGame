import React, { useMemo, useState } from 'react';
import {
  CLASS_DEFS,
  CLASS_LIST,
  HERO_TRAITS,
  RACE_DEFS,
  RACE_LIST,
  type ClassId,
  type HeroTraitId,
  type RaceId,
} from '@dungeon/shared';
import {
  getDefaultPortraitForClass,
  PRESET_PORTRAITS,
} from '../data/portraits.js';

interface CharacterCreatorProps {
  initialName?: string;
  initialRace?: RaceId;
  initialClass?: ClassId;
  initialPortrait?: string;
  initialLoreTrait?: HeroTraitId;
  initialLoreHook?: string;
  isSaved: boolean;
  isReady: boolean;
  onSave: (data: {
    name: string;
    raceId: RaceId;
    classId: ClassId;
    portraitDataUrl?: string;
    loreTrait?: HeroTraitId;
    loreHook?: string;
  }) => void;
  onToggleReady: (ready: boolean) => void;
}

export const CharacterCreator: React.FC<CharacterCreatorProps> = ({
  initialName = '',
  initialRace = 'human',
  initialClass = 'fighter',
  initialPortrait,
  initialLoreTrait,
  initialLoreHook = '',
  isSaved,
  isReady,
  onSave,
  onToggleReady,
}) => {
  const [name, setName] = useState(initialName);
  const [raceId, setRaceId] = useState<RaceId>(initialRace);
  const [classId, setClassId] = useState<ClassId>(initialClass);
  const [loreTrait, setLoreTrait] = useState<HeroTraitId>(initialLoreTrait ?? 'oathbound');
  const [loreHook, setLoreHook] = useState(initialLoreHook);
  const [portraitDataUrl, setPortraitDataUrl] = useState<string>(
    initialPortrait ?? getDefaultPortraitForClass(initialClass),
  );
  const [hasManualPortrait, setHasManualPortrait] = useState<boolean>(
    Boolean(initialPortrait),
  );

  const selectedRace = RACE_DEFS[raceId];
  const selectedClass = CLASS_DEFS[classId];

  // Show the selected class's matching portraits first, while keeping all portraits selectable!
  const orderedPortraits = useMemo(() => {
    const matching = PRESET_PORTRAITS.filter((p) => p.classId === classId);
    const others = PRESET_PORTRAITS.filter((p) => p.classId !== classId);
    return [...matching, ...others];
  }, [classId]);

  const handleSelectClass = (nextClassId: ClassId) => {
    setClassId(nextClassId);
    if (!hasManualPortrait) {
      setPortraitDataUrl(getDefaultPortraitForClass(nextClassId));
    }
  };

  return (
    <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
        <div>
          <h2 style={{ margin: 0 }}>Create Your Hero</h2>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Duplicate classes welcome — every hero knows First Aid Rune (1 MP).
          </p>
        </div>
        <img
          src={portraitDataUrl}
          alt="Hero portrait"
          width={72}
          height={72}
          className="portrait-frame"
        />
      </div>

      <label>
        <span className="small muted">Hero Name</span>
        <input
          placeholder="e.g., Aria, Bram, Lyra"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={20}
        />
      </label>

      <div>
        <span className="small muted">Race</span>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
          {RACE_LIST.map((r) => (
            <button
              key={r.id}
              className={raceId === r.id ? 'primary' : ''}
              onClick={() => setRaceId(r.id)}
              style={{ padding: '7px 11px', fontSize: '0.86rem' }}
            >
              {r.name}
            </button>
          ))}
        </div>
        <div className="small muted" style={{ marginTop: 6 }}>
          <strong style={{ color: 'var(--text)' }}>{selectedRace.passiveName}:</strong>{' '}
          {selectedRace.passiveDescription}
        </div>
      </div>

      <div>
        <span className="small muted">Class (7 Balanced Choices)</span>
        <div className="action-grid-2" style={{ marginTop: 6 }}>
          {CLASS_LIST.map((c) => (
            <button
              key={c.id}
              className={classId === c.id ? 'primary' : ''}
              onClick={() => handleSelectClass(c.id)}
              style={{ textAlign: 'left', padding: '8px 10px' }}
            >
              <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>{c.name}</div>
              <div className="small muted">
                HP {c.baseHp} • MP {c.baseMp} • Mv {c.baseMove}
              </div>
            </button>
          ))}
        </div>
        <div className="small muted" style={{ marginTop: 6 }}>
          <strong style={{ color: 'var(--gold)' }}>{selectedClass.roleSummary}</strong>
        </div>
      </div>

      <div>
        <span className="small muted">Choose Your Portrait ({PRESET_PORTRAITS.length} Pre-Made Heroes)</span>
        <div className="portrait-grid">
          {orderedPortraits.map((p) => {
            const isSelected = portraitDataUrl === p.src;
            return (
              <button
                key={p.id}
                type="button"
                title={p.label}
                aria-label={p.label}
                aria-pressed={isSelected}
                className={`portrait-choice${isSelected ? ' selected' : ''}`}
                onClick={() => {
                  setPortraitDataUrl(p.src);
                  setHasManualPortrait(true);
                }}
              >
                <img src={p.src} alt={p.label} />
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <span className="small muted">Lore Trait (Optional Backstory)</span>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
          {HERO_TRAITS.map((t) => (
            <button
              key={t.id}
              type="button"
              className={loreTrait === t.id ? 'primary' : ''}
              onClick={() => setLoreTrait(t.id)}
              title={t.tagline}
              style={{ padding: '6px 10px', fontSize: '0.8rem' }}
            >
              {t.label}
            </button>
          ))}
        </div>
        <input
          style={{ marginTop: 6 }}
          placeholder="Optional 1-sentence backstory hook..."
          value={loreHook}
          onChange={(e) => setLoreHook(e.target.value)}
          maxLength={120}
        />
      </div>

      <button
        className="primary"
        disabled={!name.trim()}
        onClick={() =>
          onSave({
            name: name.trim(),
            raceId,
            classId,
            portraitDataUrl,
            loreTrait,
            loreHook: loreHook.trim() || undefined,
          })
        }
      >
        {isSaved ? 'Update Hero' : 'Confirm Hero'}
      </button>

      {isSaved && (
        <button
          className={isReady ? 'gold' : ''}
          onClick={() => onToggleReady(!isReady)}
        >
          {isReady ? 'READY! (Tap to cancel)' : 'Tap When Ready'}
        </button>
      )}
    </div>
  );
};
