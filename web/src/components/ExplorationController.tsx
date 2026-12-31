import React, { useEffect, useRef, useState } from 'react';
import {
  computeEffectiveStats,
  CONSUMABLE_DEFS,
  EQUIPMENT_DEFS,
  getUnlockedAbilities,
  isEquipmentEligibleForClass,
  manhattanDistance,
  type ActiveDilemma,
  type ArenaBiomeId,
  type CampaignStoryState,
  type CharacterDoc,
  type DungeonGraph,
  type DungeonRoom,
  type EquipmentSlot,
  type ExplorationVoiceState,
  type TileCoord,
} from '@dungeon/shared';
import { DungeonCanvas } from '../canvas/DungeonCanvas.js';
import { ChronicleDrawer } from './ChronicleDrawer.js';
import { RuneBonusChips, RuneGlyphIcon } from './RuneGlyph.js';
import {
  computeEquipStatDiff,
  formatConsumableStats,
  formatDice,
  formatEquipmentStats,
} from '../utils/itemStats.js';

interface ExplorationControllerProps {
  character: CharacterDoc;
  partyCharacters: CharacterDoc[];
  room: DungeonRoom;
  dungeonGraph?: DungeonGraph | null;
  biome?: ArenaBiomeId;
  heroPositions: Record<string, TileCoord>;
  voiceState: ExplorationVoiceState;
  activeDilemma?: ActiveDilemma | null;
  storyState?: CampaignStoryState | null;
  originStory?: string | null;
  serverTimeOffsetMs: number;
  ambushPercent: number;
  onExploreMove: (to: TileCoord) => void;
  onInteractProp: (propId: string) => void;
  onDisarmTrap?: () => void;
  onExamineLore?: () => void;
  onVoteDilemma?: (choiceId: string) => void;
  onStartCombat: () => void;
  onStartVoice: () => void;
  onCancelVoice: () => void;
  onCastRune: (
    abilityId: string,
    targetCharacterId?: string,
    secondaryTargetCharacterId?: string,
  ) => void;
  onSubmitVoice: (audioBase64: string, mimeType: string) => void;
  onSubmitAction: (source: 'text' | 'chip', text: string) => void;
  onEnterDoor: (targetRoomId: string) => void;
  onReact: () => void;
  onSubmitReactVoice: (audioBase64: string, mimeType: string) => void;
  onSubmitReactText: (text: string) => void;
  onRest: () => void;
  onEquipItem: (equipmentId: string) => void;
  onUnequipItem: (slot: EquipmentSlot) => void;
  onUseItem: (itemId: string) => void;
}

export const ExplorationController: React.FC<ExplorationControllerProps> = ({
  character,
  partyCharacters,
  room,
  dungeonGraph,
  biome,
  heroPositions,
  voiceState,
  activeDilemma,
  storyState,
  originStory,
  serverTimeOffsetMs,
  ambushPercent,
  onExploreMove,
  onInteractProp,
  onDisarmTrap,
  onExamineLore,
  onVoteDilemma,
  onStartCombat,
  onStartVoice,
  onCancelVoice,
  onCastRune,
  onSubmitVoice,
  onSubmitAction,
  onEnterDoor,
  onReact,
  onSubmitReactVoice,
  onSubmitReactText,
  onRest,
  onEquipItem,
  onUnequipItem,
  onUseItem,
}) => {
  const [textInput, setTextInput] = useState('');
  const [reactText, setReactText] = useState('');
  const [recording, setRecording] = useState(false);
  const [showBag, setShowBag] = useState(false);
  const [selectedItemKey, setSelectedItemKey] = useState<string | null>(null);
  const [showRunes, setShowRunes] = useState(false);
  const [showChronicle, setShowChronicle] = useState(false);
  const [runeTargetId, setRuneTargetId] = useState<string>(character.id);
  const [micWarning, setMicWarning] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(Date.now());
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 120);
    return () => clearInterval(id);
  }, []);

  const myPos = heroPositions[character.id] ?? room.heroSpawns[0] ?? { x: 2, y: 3 };
  const adjacentProps = room.props.filter(
    (p) => !p.interacted && manhattanDistance(myPos, { x: p.x, y: p.y }) <= 1,
  );
  const hasUnopenedChest = room.props.some((p) => p.kind === 'chest' && !p.interacted);

  const isLead = voiceState.lead?.characterId === character.id;
  const isReactor = voiceState.reactorCharacterId === character.id;
  const remainingSec = voiceState.windowExpiresAt
    ? Math.max(0, (voiceState.windowExpiresAt - (nowMs + serverTimeOffsetMs)) / 1000)
    : 0;

  const canClaimReact =
    !isLead &&
    !voiceState.reactorCharacterId &&
    (voiceState.phase === 'lead_capturing' || voiceState.phase === 'react_window');

  const startRecording = async (forReact: boolean) => {
    setMicWarning(null);
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      setMicWarning(
        'Phone mic requires HTTPS (browsers block mic on local HTTP LAN URLs). Use localhost, HTTPS/Cloud Run, or type/tap chips below.',
      );
      return;
    }

    if (!forReact) {
      onStartVoice();
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      chunksRef.current = [];
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      rec.onstop = () => {
        const mimeType = rec.mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: mimeType });
        stream.getTracks().forEach((t) => t.stop());
        const reader = new FileReader();
        reader.onloadend = () => {
          const dataUrl = String(reader.result ?? '');
          const b64 = dataUrl.includes(',') ? (dataUrl.split(',')[1] ?? '') : '';
          if (!b64) {
            if (!forReact) onCancelVoice();
            return;
          }
          if (forReact) onSubmitReactVoice(b64, mimeType);
          else onSubmitVoice(b64, mimeType);
        };
        reader.readAsDataURL(blob);
      };
      recorderRef.current = rec;
      rec.start();
      setRecording(true);
    } catch {
      setRecording(false);
      if (!forReact) onCancelVoice();
      setMicWarning('Microphone permission denied. Allow mic access or type your action below.');
    }
  };

  const stopRecording = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    setRecording(false);
  };

  // Show ALL unlocked Runes out of combat (only healing Runes + Blood Tap are usable out of combat!)
  const allUnlockedRunes = getUnlockedAbilities(character.classId, character.level);
  const charsMap: Record<string, CharacterDoc> = {};
  for (const c of partyCharacters) charsMap[c.id] = c;

  const effectiveStats = computeEffectiveStats(character);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <strong>{room.name}</strong>
            <div className="small muted">
              {room.cleared ? 'Room cleared — tap tiles to explore' : 'Enemies spotted! Move or Start Fight'}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button onClick={() => setShowChronicle(true)} style={{ padding: '6px 8px', fontSize: '0.82rem' }}>
              Journal
            </button>
            <button onClick={() => setShowRunes((v) => !v)} style={{ padding: '6px 10px' }}>
              {showRunes ? 'Hide Runes' : 'Runes'}
            </button>
            <button onClick={() => setShowBag((v) => !v)} style={{ padding: '6px 10px' }}>
              {showBag ? 'Hide Bag' : `Bag (${character.gold}g)`}
            </button>
          </div>
        </div>
        {showChronicle && (
          <ChronicleDrawer
            originStory={originStory}
            storyState={storyState}
            onClose={() => setShowChronicle(false)}
          />
        )}

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 10 }}>
          <div>
            <div className="small">HP {character.currentHp}/{character.maxHp}</div>
            <div className="bar hp">
              <span style={{ width: `${Math.min(100, (character.currentHp / character.maxHp) * 100)}%` }} />
            </div>
          </div>
          <div>
            <div className="small">MP {character.currentMp}/{character.maxMp}</div>
            <div className="bar mp">
              <span style={{ width: `${Math.min(100, (character.currentMp / character.maxMp) * 100)}%` }} />
            </div>
          </div>
        </div>
      </div>

      {/* Interactive exploration map — tap any floor tile to walk around! */}
      <DungeonCanvas
        mode="phone"
        room={room}
        biome={biome}
        characters={charsMap}
        combat={null}
        heroPositions={heroPositions}
        focusTile={myPos}
        onTileTap={onExploreMove}
        width={340}
        height={260}
      />
      <div className="small muted" style={{ textAlign: 'center', marginTop: -4 }}>
        Tap any open tile to walk. Stand next to a chest or altar to interact.
      </div>

      {/* Adjacent Prop Interactions */}
      {adjacentProps.length > 0 ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {adjacentProps.map((prop) => (
            <button key={prop.id} className="gold" onClick={() => onInteractProp(prop.id)}>
              {prop.kind === 'chest' ? `Open ${prop.label}` : `Inspect ${prop.label}`}
            </button>
          ))}
        </div>
      ) : hasUnopenedChest ? (
        <div className="small muted" style={{ textAlign: 'center' }}>
          Walk next to the chest on the map to open it.
        </div>
      ) : null}

      {/* Story Room Moral Dilemma Party Vote */}
      {activeDilemma && onVoteDilemma && (
        <div className="card" style={{ borderColor: 'var(--gold)', display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="badge gold">MORAL DILEMMA</span>
            <span className="small muted">
              {Math.max(0, (activeDilemma.expiresAt - (nowMs + serverTimeOffsetMs)) / 1000).toFixed(0)}s
            </span>
          </div>
          <h3 style={{ margin: 0, color: 'var(--gold)' }}>{activeDilemma.title}</h3>
          <p className="small" style={{ margin: 0, lineHeight: 1.45 }}>{activeDilemma.prompt}</p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {activeDilemma.choices.map((ch) => {
              const votes = Object.values(activeDilemma.votes).filter((v) => v === ch.id).length;
              const myVote = activeDilemma.votes[character.id] === ch.id;
              return (
                <button
                  key={ch.id}
                  className={myVote ? 'gold' : 'primary'}
                  style={{ textAlign: 'left', padding: '9px 10px' }}
                  onClick={() => onVoteDilemma(ch.id)}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                    <strong>{ch.label}</strong>
                    <span className="badge">{votes} {votes === 1 ? 'vote' : 'votes'}</span>
                  </div>
                  <div className="small" style={{ opacity: 0.9, marginTop: 2 }}>{ch.summary}</div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Unified 3-second +1 React button when another player leads */}
      {canClaimReact && (
        <button className="react-btn" onClick={onReact}>
          {voiceState.pendingDoorRoomId
            ? `HOLD ON! STOP DOOR (${remainingSec.toFixed(1)}s)`
            : `REACT! (${remainingSec.toFixed(1)}s)`}
        </button>
      )}

      {/* Reactor counter-action capture */}
      {isReactor && voiceState.phase === 'react_capturing' && (
        <div className="card" style={{ borderColor: 'var(--gold)' }}>
          <div className="badge gold">YOUR REACTION (1v1 Counter)</div>
          <div className="small muted" style={{ margin: '6px 0' }}>
            Countering {voiceState.lead?.characterName}: &quot;{voiceState.lead?.text}&quot;
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <button
              className={recording ? 'danger' : 'gold'}
              onPointerDown={() => void startRecording(true)}
              onPointerUp={stopRecording}
            >
              {recording ? 'Release to Send Counter...' : 'Hold to Speak Counter'}
            </button>
            <div style={{ display: 'flex', gap: 6 }}>
              <input
                placeholder="Or type your reaction..."
                value={reactText}
                onChange={(e) => setReactText(e.target.value)}
              />
              <button
                className="primary"
                disabled={!reactText.trim()}
                onClick={() => {
                  onSubmitReactText(reactText);
                  setReactText('');
                }}
              >
                Send
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Push-to-Talk & Quick Chips */}
      {voiceState.phase === 'idle' && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {!room.cleared && room.monsterIds.length > 0 && (
            <button className="danger" style={{ padding: '12px', fontSize: '1rem' }} onClick={onStartCombat}>
              START FIGHT ({room.monsterIds.length} enemies visible)
            </button>
          )}

          <button
            className={recording ? 'danger' : 'primary'}
            style={{ padding: '14px', fontSize: '1rem', fontWeight: 800 }}
            onPointerDown={() => void startRecording(false)}
            onPointerUp={stopRecording}
          >
            {recording ? 'Listening... Release to Send' : 'HOLD TO SPEAK ACTION'}
          </button>
          {micWarning && (
            <div className="small" style={{ color: 'var(--warn)', textAlign: 'center' }}>
              {micWarning}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!textInput.trim()) return;
              onSubmitAction('text', textInput);
              setTextInput('');
            }}
            style={{ display: 'flex', gap: 6 }}
          >
            <input
              placeholder="Or type what you do..."
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
            />
            <button type="submit" disabled={!textInput.trim()}>
              Act
            </button>
          </form>

          <div className="action-grid-2">
            <button
              disabled={room.inspected}
              onClick={() => onSubmitAction('chip', 'Inspect the room for traps and secrets')}
            >
              {room.inspected ? 'Room Inspected ✓' : 'Inspect Room (Traps)'}
            </button>
            <button onClick={onRest}>
              Rest 25% ({ambushPercent}% risk)
            </button>
          </div>

          {room.trap && (
            <div
              className="card"
              style={{
                padding: 8,
                borderColor: room.trap.disarmed
                  ? 'var(--ok)'
                  : room.trap.triggered
                    ? 'var(--danger)'
                    : 'var(--warn)',
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong className="small">{room.trap.name}</strong>
                <span className={`badge ${room.trap.disarmed ? 'ready' : room.trap.triggered ? 'danger' : 'gold'}`}>
                  {room.trap.disarmed ? 'DISARMED' : room.trap.triggered ? 'SPRUNG' : `DC ${room.trap.dc}`}
                </span>
              </div>
              <div className="small muted">{room.trap.description}</div>
              {!room.trap.disarmed && !room.trap.triggered && onDisarmTrap && (
                <button className="gold" onClick={onDisarmTrap}>
                  Disarm Trap ({room.trap.stat.toUpperCase()})
                </button>
              )}
            </div>
          )}

          {room.roomType === 'story' && (
            <div
              className="card"
              style={{
                padding: 8,
                borderColor: room.storyDiscovered ? 'var(--ok)' : '#78f0d8',
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong className="small">Story Monument</strong>
                <span className={`badge ${room.storyDiscovered ? 'ready' : ''}`}>
                  {room.storyDiscovered ? 'DISCOVERED' : 'LORE CLUE'}
                </span>
              </div>
              {room.storyDiscovered && room.storyBeat ? (
                <div className="small muted">{room.storyBeat}</div>
              ) : (
                onExamineLore && (
                  <button className="primary" onClick={onExamineLore}>
                    Examine Lore Monument (+15% HP/MP boon)
                  </button>
                )
              )}
            </div>
          )}

          {room.doors.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {room.doors.map((d) => {
                const target = dungeonGraph?.rooms[d.targetRoomId];
                const isVisited = Boolean(target?.visited);
                const monstersAlive = !room.cleared && room.monsterIds.length > 0;
                const barred = monstersAlive && !isVisited;
                const compass = d.direction
                  ? `${d.direction[0]!.toUpperCase()}${d.direction.slice(1)}`
                  : 'Exit';
                const destLabel = isVisited
                  ? `Back to ${target!.name}`
                  : target?.roomType === 'boss'
                    ? 'Boss Sanctum (Unexplored)'
                    : 'Unexplored';
                return (
                  <button
                    key={d.id}
                    className={barred ? '' : isVisited ? '' : 'gold'}
                    disabled={barred}
                    onClick={() => onEnterDoor(d.targetRoomId)}
                    style={{ textAlign: 'left', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}
                  >
                    <span>
                      <strong>{compass}:</strong> {destLabel}
                    </span>
                    <span className="small muted">
                      {barred ? 'Clear Monsters First' : isVisited ? 'Retreat' : '3s React'}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {voiceState.phase === 'resolving_ai_dm' && (
        <div className="card" style={{ textAlign: 'center' }}>
          <span className="muted">The Dungeon Master is narrating...</span>
        </div>
      )}

      {/* ALL Unlocked Runes shown out of combat (only healing + Blood Tap are usable!) */}
      {showRunes && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <strong>Your Discovered Runes</strong>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {partyCharacters.map((ally) => (
              <button
                key={ally.id}
                className={runeTargetId === ally.id ? 'primary' : ''}
                style={{ padding: '5px 9px', fontSize: '0.78rem' }}
                onClick={() => setRuneTargetId(ally.id)}
              >
                {ally.name} ({ally.currentHp}/{ally.maxHp})
              </button>
            ))}
          </div>
          {allUnlockedRunes.map((rune) => {
            const usableOutOfCombat = rune.kind === 'heal' || rune.id === 'blood_tap';
            const canAfford =
              rune.id === 'blood_tap'
                ? character.currentHp > (character.signatureRank >= 1 ? 4 : 5)
                : character.currentMp >= rune.mpCost;
            return (
              <button
                key={rune.id}
                disabled={!usableOutOfCombat || !canAfford}
                style={{ textAlign: 'left', padding: '8px 10px' }}
                onClick={() => onCastRune(rune.id, runeTargetId)}
              >
                <div className="rune-btn-header">
                  <span className="rune-btn-title">
                    <RuneGlyphIcon abilityId={rune.id} size={24} />
                    <strong>{rune.name}</strong>
                  </span>
                  <span className={`badge ${usableOutOfCombat ? 'ready' : ''}`}>
                    {usableOutOfCombat
                      ? rune.hpCost
                        ? `${rune.hpCost} HP -> +${rune.grantsMp} MP`
                        : `${rune.mpCost} MP`
                      : 'Combat Only'}
                  </span>
                </div>
                <RuneBonusChips ability={rune} signatureRank={character.signatureRank} />
                <div className="small muted" style={{ marginTop: 4 }}>{rune.description}</div>
              </button>
            );
          })}
        </div>
      )}

      {/* Personal Inventory & Equipment Drawer */}
      {showBag && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div className="item-detail-card" style={{ textAlign: 'center' }}>
            <div className="small muted" style={{ marginBottom: 4 }}>Current Stats</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, justifyContent: 'center' }}>
              <span className="stat-chip">
                ATK {effectiveStats.attackBonus >= 0 ? `+${effectiveStats.attackBonus}` : effectiveStats.attackBonus}
              </span>
              <span className="stat-chip">
                MAG {effectiveStats.magicBonus >= 0 ? `+${effectiveStats.magicBonus}` : effectiveStats.magicBonus}
              </span>
              <span className="stat-chip">AC {effectiveStats.ac}</span>
              <span className="stat-chip">MagDef {effectiveStats.magicDefense}</span>
              <span className="stat-chip">Move {effectiveStats.moveRange}</span>
              <span className="stat-chip">
                Wpn {formatDice(effectiveStats.weaponDamageDice)}{' '}
                {effectiveStats.weaponDamageKind === 'magic' ? 'Mag' : 'Phys'}
              </span>
            </div>
          </div>

          <strong>Equipped Gear (tap to inspect)</strong>
          {(['weapon', 'armor', 'trinket'] as const).map((slot) => {
            const slotLabel =
              slot === 'weapon' ? 'Weapon' : slot === 'armor' ? 'Armor' : 'Trinket';
            const equippedId = character.equipment[slot];
            const equipDef = equippedId ? EQUIPMENT_DEFS[equippedId] : undefined;
            const rowKey = `slot:${slot}`;
            const isSelected = selectedItemKey === rowKey;
            const statChips = equipDef ? formatEquipmentStats(equipDef) : [];
            const unequipDiff = equipDef
              ? computeEquipStatDiff(character, null, slot)
              : null;

            return (
              <div key={rowKey} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div
                  className={`item-row${isSelected ? ' active' : ''}`}
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelectedItemKey(isSelected ? null : rowKey)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedItemKey(isSelected ? null : rowKey);
                    }
                  }}
                >
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="small">
                      <span className="muted">{slotLabel}: </span>
                      <strong>
                        {equipDef
                          ? equipDef.name
                          : slot === 'weapon'
                            ? 'Unarmed (1d4 Phys)'
                            : 'None'}
                      </strong>
                    </div>
                    {statChips.length > 0 && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 4 }}>
                        {statChips.map((chip) => (
                          <span key={chip} className="stat-chip">
                            {chip}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                  {equipDef && (
                    <button
                      type="button"
                      style={{ padding: '4px 10px', fontSize: '0.78rem', flexShrink: 0 }}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedItemKey(null);
                        onUnequipItem(slot);
                      }}
                    >
                      Unequip
                    </button>
                  )}
                </div>

                {isSelected && equipDef && (
                  <div className="item-detail-card">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                      <strong className="small" style={{ color: 'var(--gold)' }}>
                        {equipDef.name}
                      </strong>
                      <span className="badge">{equipDef.rarity.toUpperCase()}</span>
                    </div>
                    <div className="small muted">{equipDef.description}</div>
                    {unequipDiff &&
                      (unequipDiff.changes.length > 0 ||
                        unequipDiff.damageChange ||
                        unequipDiff.rangeChange) && (
                        <div className="small" style={{ marginTop: 6 }}>
                          <span className="muted">If unequipped: </span>
                          {unequipDiff.damageChange && (
                            <span style={{ marginRight: 8 }}>
                              Dmg {unequipDiff.damageChange.before} → {unequipDiff.damageChange.after}
                            </span>
                          )}
                          {unequipDiff.rangeChange && (
                            <span style={{ marginRight: 8 }}>
                              Range {unequipDiff.rangeChange.before} → {unequipDiff.rangeChange.after}
                            </span>
                          )}
                          {unequipDiff.changes.map((c) => (
                            <span
                              key={c.label}
                              className={c.delta > 0 ? 'stat-delta-pos' : 'stat-delta-neg'}
                              style={{ marginRight: 8 }}
                            >
                              {c.label} {c.before}→{c.after} ({c.delta > 0 ? `+${c.delta}` : c.delta})
                            </span>
                          ))}
                        </div>
                      )}
                  </div>
                )}
              </div>
            );
          })}

          <strong>Personal Bag (tap item for description)</strong>
          {character.inventory.length === 0 ? (
            <div className="small muted">Bag is empty.</div>
          ) : (
            character.inventory.map((stack) => {
              const isEquip = stack.itemId.startsWith('equip:');
              const id = isEquip ? stack.itemId.slice(6) : stack.itemId;
              const equipDef = isEquip ? EQUIPMENT_DEFS[id] : undefined;
              const consumableDef = !isEquip ? CONSUMABLE_DEFS[id] : undefined;
              const label = equipDef?.name ?? consumableDef?.name ?? id;
              const rowKey = `bag:${stack.itemId}`;
              const isSelected = selectedItemKey === rowKey;
              const chips = equipDef
                ? formatEquipmentStats(equipDef)
                : consumableDef
                  ? formatConsumableStats(consumableDef)
                  : [];
              const eligible = equipDef
                ? isEquipmentEligibleForClass(equipDef, character.classId)
                : true;
              const diff =
                equipDef && eligible
                  ? computeEquipStatDiff(character, equipDef, equipDef.slot)
                  : null;

              return (
                <div key={stack.itemId} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <div
                    className={`item-row${isSelected ? ' active' : ''}`}
                    role="button"
                    tabIndex={0}
                    onClick={() => setSelectedItemKey(isSelected ? null : rowKey)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedItemKey(isSelected ? null : rowKey);
                      }
                    }}
                  >
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="small">
                        <strong>{label}</strong> <span className="muted">x{stack.quantity}</span>
                      </div>
                      {chips.length > 0 && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 4 }}>
                          {chips.slice(0, 3).map((chip) => (
                            <span key={chip} className="stat-chip">
                              {chip}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={isEquip && !eligible}
                      style={{ padding: '4px 10px', fontSize: '0.78rem', flexShrink: 0 }}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedItemKey(null);
                        if (isEquip) onEquipItem(id);
                        else onUseItem(id);
                      }}
                    >
                      {isEquip ? 'Equip' : 'Use'}
                    </button>
                  </div>

                  {isSelected && (equipDef || consumableDef) && (
                    <div className="item-detail-card">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                        <strong className="small" style={{ color: 'var(--gold)' }}>
                          {label}
                          {equipDef ? ` (${equipDef.slot})` : ''}
                        </strong>
                        <span className="badge">
                          {(equipDef?.rarity ?? consumableDef?.rarity ?? 'common').toUpperCase()}
                        </span>
                      </div>
                      <div className="small muted">
                        {equipDef?.description ?? consumableDef?.description}
                      </div>
                      {chips.length > 0 && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 6 }}>
                          {chips.map((chip) => (
                            <span key={chip} className="stat-chip">
                              {chip}
                            </span>
                          ))}
                        </div>
                      )}
                      {equipDef && !eligible && (
                        <div className="small" style={{ color: 'var(--danger)', marginTop: 6 }}>
                          Incompatible with {character.classId.replace('_', ' ')}.
                        </div>
                      )}
                      {diff &&
                        (diff.changes.length > 0 || diff.damageChange || diff.rangeChange) && (
                          <div className="small" style={{ marginTop: 6 }}>
                            <span className="muted">If equipped: </span>
                            {diff.damageChange && (
                              <span style={{ marginRight: 8 }}>
                                Dmg {diff.damageChange.before} → {diff.damageChange.after}
                              </span>
                            )}
                            {diff.rangeChange && (
                              <span style={{ marginRight: 8 }}>
                                Range {diff.rangeChange.before} → {diff.rangeChange.after}
                              </span>
                            )}
                            {diff.changes.map((c) => (
                              <span
                                key={c.label}
                                className={c.delta > 0 ? 'stat-delta-pos' : 'stat-delta-neg'}
                                style={{ marginRight: 8 }}
                              >
                                {c.label} {c.before}→{c.after} ({c.delta > 0 ? `+${c.delta}` : c.delta})
                              </span>
                            ))}
                          </div>
                        )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
};
