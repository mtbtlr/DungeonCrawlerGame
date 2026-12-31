import React, { useEffect, useState } from 'react';
import {
  chebyshevDistance,
  CLASS_DEFS,
  CONSUMABLE_DEFS,
  getEffectiveAbilityRange,
  getReachableTiles,
  getUnlockedAbilities,
  getValidDashTargets,
  getValidEnemyTargets,
  isRangedThreatened,
  type ArenaBiomeId,
  type CharacterDoc,
  type CombatState,
  type DungeonRoom,
  type PlannedActionKind,
  type TileCoord,
} from '@dungeon/shared';
import { DungeonCanvas } from '../canvas/DungeonCanvas.js';
import { RuneBonusChips, RuneGlyphIcon } from './RuneGlyph.js';

interface CombatControllerProps {
  character: CharacterDoc;
  room: DungeonRoom;
  biome?: ArenaBiomeId;
  combat: CombatState;
  characters: Record<string, CharacterDoc>;
  needsPerkChoice: boolean;
  pendingPerkLevel?: number;
  onMove: (to: TileCoord) => void;
  onAct: (action: {
    actionKind: PlannedActionKind;
    abilityId?: string;
    itemId?: string;
    targetUnitId?: string;
    secondaryTargetUnitId?: string;
    targetTile?: TileCoord;
  }) => void;
  onEndTurn: () => void;
  onSelectPerk: (perkId: string) => void;
  onContinueExploring: () => void;
}

export const CombatController: React.FC<CombatControllerProps> = ({
  character,
  room,
  biome,
  combat,
  characters,
  needsPerkChoice,
  pendingPerkLevel,
  onMove,
  onAct,
  onEndTurn,
  onSelectPerk,
  onContinueExploring,
}) => {
  const unitId = `hero:${character.id}`;
  const hero = combat.units[unitId];
  const isMyTurn = combat.phase === 'player_turn' && combat.activeUnitId === unitId;
  const activeUnit = combat.activeUnitId ? combat.units[combat.activeUnitId] : undefined;

  // Starts completely reset (`null`) every turn/round — NO pre-selected or default Defend!
  const [selectedAction, setSelectedAction] = useState<PlannedActionKind | null>(null);
  const [abilityId, setAbilityId] = useState<string | undefined>(undefined);
  const [itemId, setItemId] = useState<string | undefined>(undefined);
  const [primaryAllyId, setPrimaryAllyId] = useState<string | undefined>(undefined);

  useEffect(() => {
    setSelectedAction(null);
    setAbilityId(undefined);
    setItemId(undefined);
    setPrimaryAllyId(undefined);
  }, [combat.activeUnitId, combat.round]);

  if (!hero) return null;

  const unlockedAbilities = getUnlockedAbilities(character.classId, character.level);
  const consumables = character.inventory.filter((s) => !s.itemId.startsWith('equip:'));
  const activeAbility = abilityId ? unlockedAbilities.find((a) => a.id === abilityId) : undefined;
  const activeItem = itemId ? CONSUMABLE_DEFS[itemId] : undefined;

  const canMove = isMyTurn && !combat.hasMovedThisTurn && !hero.isDowned;
  const reachableTiles = canMove
    ? getReachableTiles(hero, combat, { ignoreEnemyCollision: character.classId === 'rogue' })
    : [];

  const targetRange =
    selectedAction === 'ability' && activeAbility
      ? activeAbility.range
      : selectedAction === 'attack'
        ? (hero.attackRange ?? 1)
        : 0;

  const showEnemyTargets =
    isMyTurn &&
    (selectedAction === 'attack' ||
      (selectedAction === 'ability' &&
        activeAbility &&
        (activeAbility.targetType === 'enemy' || activeAbility.targetType === 'tile_aoe')));

  const isDashAbility = Boolean(
    selectedAction === 'ability' && activeAbility && activeAbility.dashRange,
  );
  const validEnemies = showEnemyTargets
    ? isDashAbility && activeAbility?.dashRange
      ? getValidDashTargets(hero, activeAbility.dashRange, combat, {
          ignoreEnemyCollision:
            character.classId === 'rogue' || Boolean(activeAbility.ignoresEnemyCollision),
        })
      : getValidEnemyTargets(hero, { x: hero.x, y: hero.y }, targetRange, combat)
    : [];
  const showCloseQuartersWarning =
    isMyTurn &&
    isRangedThreatened(hero, combat.units) &&
    ((selectedAction === 'attack' && (hero.attackRange ?? 1) > 1) ||
      (selectedAction === 'ability' &&
        activeAbility &&
        !activeAbility.dashRange &&
        activeAbility.range > 1 &&
        (activeAbility.targetType === 'enemy' || activeAbility.targetType === 'tile_aoe')));

  const allAllies = Object.values(combat.units).filter((u) => u.kind === 'hero');

  const handleTileTap = (tile: TileCoord) => {
    if (!isMyTurn || hero.isDowned) return;

    if (showEnemyTargets) {
      const enemyAtTile = validEnemies.find((e) => e.x === tile.x && e.y === tile.y);
      if (enemyAtTile) {
        onAct({
          actionKind: selectedAction === 'ability' ? 'ability' : 'attack',
          abilityId: selectedAction === 'ability' ? abilityId : undefined,
          targetUnitId: enemyAtTile.id,
          targetTile: tile,
        });
        return;
      }
    }

    if (canMove && reachableTiles.some((t) => t.x === tile.x && t.y === tile.y)) {
      onMove(tile);
    }
  };

  if (combat.phase === 'victory') {
    const myLoot = combat.victorySummary?.lootAwards.find((l) => l.characterId === character.id);
    const myLevelUp = combat.victorySummary?.levelUps.find((l) => l.characterId === character.id);
    const activePerkLevel = pendingPerkLevel ?? 4;
    const perkOptions = CLASS_DEFS[character.classId].perks.filter(
      (p) => p.levelRequired === activePerkLevel,
    );
    return (
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <h2 style={{ margin: 0, color: 'var(--gold)' }}>Victory!</h2>
        <div className="small">Shared Party XP: +{combat.victorySummary?.xpAwardedEach ?? 0}</div>
        {myLoot && (
          <div className="small muted">
            Personal Loot: +{myLoot.gold}g, {myLoot.consumables.length} item(s)
            {myLoot.equipmentIds.length > 0 ? `, +${myLoot.equipmentIds.length} class gear!` : ''}
          </div>
        )}
        {myLevelUp && (
          <div className="card" style={{ borderColor: 'var(--ok)' }}>
            <strong style={{ color: 'var(--ok)' }}>
              LEVEL UP! Lv {myLevelUp.previousLevel} → Lv {myLevelUp.newLevel}
            </strong>
            <div className="small muted">
              Celebratory Boost: +{myLevelUp.hpRestored} HP, +{myLevelUp.mpRestored} MP
            </div>
            {myLevelUp.unlockedAbilityIds.length > 0 && (
              <div className="small" style={{ color: 'var(--gold)', marginTop: 4 }}>
                New Rune Discovered! ({myLevelUp.unlockedAbilityIds.length})
              </div>
            )}
          </div>
        )}
        {needsPerkChoice && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <strong>Choose Your Level {activePerkLevel} Perk:</strong>
            {perkOptions.map((perk) => (
              <button key={perk.id} className="primary" onClick={() => onSelectPerk(perk.id)}>
                <div>{perk.name}</div>
                <div className="small">{perk.description}</div>
              </button>
            ))}
          </div>
        )}
        {!combat.victorySummary?.isBossVictory && !needsPerkChoice && (
          <button className="gold" onClick={onContinueExploring}>
            Continue Exploring
          </button>
        )}
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {/* Initiative Order Banner */}
      <div
        className="card"
        style={{
          padding: 10,
          borderColor: isMyTurn ? 'var(--gold)' : 'var(--border)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <strong style={{ color: isMyTurn ? 'var(--gold)' : 'var(--text)' }}>
            {hero.isDowned
              ? 'DOWNED!'
              : isMyTurn
                ? `YOUR TURN (Rd ${combat.round})`
                : `Waiting: ${activeUnit?.name ?? 'Enemy'}...`}
          </strong>
          <span className="small muted">
            HP {hero.hp}/{hero.maxHp} • MP {hero.mp}/{hero.maxMp}
          </span>
        </div>
        {isMyTurn && (
          <div className="small muted" style={{ marginTop: 4 }}>
            {combat.hasMovedThisTurn
              ? 'Move complete — pick your Action or End Turn.'
              : 'Optional: tap a blue tile to Move, then pick an Action.'}
          </div>
        )}
      </div>

      {/* Zoomed Hero-Centered Mini-Grid */}
      <DungeonCanvas
        mode="phone"
        room={room}
        biome={biome}
        characters={characters}
        combat={combat}
        focusTile={{ x: hero.x, y: hero.y }}
        reachableTiles={reachableTiles}
        validTargetTiles={validEnemies.map((e) => ({ x: e.x, y: e.y }))}
        myUnitId={unitId}
        onTileTap={handleTileTap}
        width={340}
        height={290}
      />

      {hero.isDowned ? (
        <div className="card" style={{ textAlign: 'center', borderColor: 'var(--danger)' }}>
          <strong style={{ color: 'var(--danger)' }}>You are Downed!</strong>
          <p className="small muted" style={{ margin: '6px 0 0' }}>
            Call for a teammate to revive you with First Aid Rune (1 MP) or a Revival Tonic.
          </p>
        </div>
      ) : !isMyTurn ? (
        <div className="card" style={{ textAlign: 'center' }}>
          <span className="muted">
            Watch the TV for {activeUnit?.name ?? 'the current'} turn. Your controls unlock when your turn begins.
          </span>
        </div>
      ) : (
        <>
          {/* 4-button Action Palette — starts unselected every turn */}
          <div className="action-grid-4">
            <button
              className={selectedAction === 'attack' ? 'primary' : ''}
              onClick={() => {
                setSelectedAction('attack');
                setAbilityId(undefined);
                setItemId(undefined);
              }}
            >
              Attack
            </button>
            <button
              className={selectedAction === 'defend' ? 'primary' : ''}
              onClick={() => {
                setSelectedAction('defend');
                setAbilityId(undefined);
                setItemId(undefined);
              }}
            >
              Defend
            </button>
            <button
              className={selectedAction === 'ability' ? 'primary' : ''}
              onClick={() => {
                setSelectedAction('ability');
                setItemId(undefined);
              }}
            >
              Runes
            </button>
            <button
              className={selectedAction === 'item' ? 'primary' : ''}
              onClick={() => {
                setSelectedAction('item');
                setAbilityId(undefined);
              }}
            >
              Item
            </button>
          </div>

          {/* Attack Target Picker */}
          {selectedAction === 'attack' && (
            <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {showCloseQuartersWarning && (
                <span className="cq-warning-chip">
                  Close quarters: -2 Attack (enemy adjacent)
                </span>
              )}
              {validEnemies.length === 0 ? (
                <div className="small muted">
                  {targetRange >= 30
                    ? 'No enemies in line of sight (pillars block shots). Reposition on a blue tile first!'
                    : `No enemies in weapon range (${hero.attackRange ?? 1} tiles, 8-way). Move closer on a blue tile first!`}
                </div>
              ) : (
                <>
                  <span className="small muted">
                    {targetRange >= 30
                      ? 'All enemies in line of sight across the room:'
                      : 'Tap an enemy to Attack (8-way diagonal allowed):'}
                  </span>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {validEnemies.map((e) => (
                      <button
                        key={e.id}
                        className="danger"
                        onClick={() => onAct({ actionKind: 'attack', targetUnitId: e.id })}
                      >
                        Attack {e.name} ({e.hp} HP • {chebyshevDistance(hero, e)} tiles)
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}

          {/* Explicit Defend Confirmation */}
          {selectedAction === 'defend' && (
            <button className="gold" onClick={() => onAct({ actionKind: 'defend' })}>
              Confirm Defend (+4 AC, +2 MagDef, +{hero.defendMpRegen} MP)
            </button>
          )}

          {/* Runes Picker */}
          {selectedAction === 'ability' && (
            <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {unlockedAbilities.map((ab) => {
                const disabled =
                  ab.mpCost > hero.mp ||
                  (ab.id === 'blood_tap' && combat.bloodTapUsedThisTurn);
                return (
                  <button
                    key={ab.id}
                    className={abilityId === ab.id ? 'primary' : ''}
                    disabled={disabled}
                    style={{ textAlign: 'left', padding: '8px 10px' }}
                    onClick={() => {
                      if (
                        ab.targetType === 'self' ||
                        ab.targetType === 'party' ||
                        ab.targetType === 'adjacent_enemies'
                      ) {
                        onAct({ actionKind: 'ability', abilityId: ab.id });
                      } else {
                        setAbilityId(ab.id);
                        setPrimaryAllyId(undefined);
                      }
                    }}
                  >
                    <div className="rune-btn-header">
                      <span className="rune-btn-title">
                        <RuneGlyphIcon abilityId={ab.id} size={24} />
                        <strong>{ab.name}</strong>
                      </span>
                      <span className="small muted">
                        {ab.hpCost
                          ? `${ab.hpCost} HP -> +${ab.grantsMp} MP (Free!)`
                          : `${ab.mpCost} MP`}
                      </span>
                    </div>
                    <RuneBonusChips ability={ab} signatureRank={character.signatureRank} />
                    <div className="small muted" style={{ marginTop: 4 }}>{ab.description}</div>
                  </button>
                );
              })}

              {activeAbility &&
                (activeAbility.targetType === 'enemy' ||
                  activeAbility.targetType === 'tile_aoe') && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4 }}>
                    {showCloseQuartersWarning && (
                      <span className="cq-warning-chip">
                        Close quarters: -2 to ranged cast (enemy adjacent)
                      </span>
                    )}
                    {validEnemies.length === 0 ? (
                      <span className="small muted">
                        {isDashAbility
                          ? `No reachable enemies within Dash ${activeAbility.dashRange} + Strike!`
                          : targetRange >= 30
                            ? 'No enemies in line of sight (pillars block shots). Reposition on a blue tile first!'
                            : `No enemies in Rune range (${activeAbility.range} tiles, 8-way). Move closer first!`}
                      </span>
                    ) : (
                      <>
                        {(targetRange >= 30 || isDashAbility) && (
                          <span className="small muted">
                            {isDashAbility
                              ? `Dash ${activeAbility.dashRange} + Strike! Pick a target:`
                              : 'All enemies in line of sight across the room:'}
                          </span>
                        )}
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                          {validEnemies.map((e) => (
                            <button
                              key={e.id}
                              className="danger"
                              onClick={() =>
                                onAct({
                                  actionKind: 'ability',
                                  abilityId: activeAbility.id,
                                  targetUnitId: e.id,
                                  targetTile: { x: e.x, y: e.y },
                                })
                              }
                            >
                              {isDashAbility ? 'Dash & Strike' : 'Cast on'} {e.name} ({e.hp} HP • {chebyshevDistance(hero, e)} tiles)
                            </button>
                          ))}
                        </div>
                      </>
                    )}
                  </div>
                )}

              {activeAbility && activeAbility.targetType === 'ally_or_self' && (() => {
                const healRange = getEffectiveAbilityRange(activeAbility, hero);
                return (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4 }}>
                    <span className="small muted">
                      {activeAbility.twinable && character.classId === 'white_wizard'
                        ? `Pick 1st ally (and optional 2nd Twin ally) within ${healRange} tiles:`
                        : `Pick ally to heal/revive within ${healRange} tiles (8-way):`}
                    </span>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {allAllies.map((ally) => {
                        const dist = chebyshevDistance(hero, ally);
                        const outOfRange = dist > healRange;
                        return (
                          <button
                            key={ally.id}
                            disabled={outOfRange}
                            className={primaryAllyId === ally.id ? 'gold' : ''}
                            onClick={() => {
                              if (activeAbility.twinable && character.classId === 'white_wizard') {
                                if (!primaryAllyId) {
                                  setPrimaryAllyId(ally.id);
                                } else if (primaryAllyId === ally.id) {
                                  onAct({
                                    actionKind: 'ability',
                                    abilityId: activeAbility.id,
                                    targetUnitId: ally.id,
                                  });
                                } else {
                                  onAct({
                                    actionKind: 'ability',
                                    abilityId: activeAbility.id,
                                    targetUnitId: primaryAllyId,
                                    secondaryTargetUnitId: ally.id,
                                  });
                                }
                              } else {
                                onAct({
                                  actionKind: 'ability',
                                  abilityId: activeAbility.id,
                                  targetUnitId: ally.id,
                                });
                              }
                            }}
                          >
                            {ally.name} {ally.isDowned ? '(DOWN)' : `(${ally.hp})`} • {dist}t
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}
            </div>
          )}

          {/* Personal Item Drawer */}
          {selectedAction === 'item' && (
            <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {consumables.length === 0 ? (
                <div className="small muted">No consumables remaining.</div>
              ) : (
                consumables.map((stack) => {
                  const def = CONSUMABLE_DEFS[stack.itemId];
                  if (!def) return null;
                  return (
                    <button
                      key={stack.itemId}
                      className={itemId === stack.itemId ? 'primary' : ''}
                      style={{ textAlign: 'left', padding: '8px 10px' }}
                      onClick={() => {
                        if (def.targetType === 'self') {
                          onAct({ actionKind: 'item', itemId: stack.itemId, targetUnitId: unitId });
                        } else {
                          setItemId(stack.itemId);
                        }
                      }}
                    >
                      <strong>
                        {def.name} x{stack.quantity}
                      </strong>
                      <div className="small muted">{def.description}</div>
                    </button>
                  );
                })
              )}

              {activeItem && activeItem.targetType !== 'tile_aoe' && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
                  {allAllies.map((ally) => (
                    <button
                      key={ally.id}
                      onClick={() =>
                        onAct({
                          actionKind: 'item',
                          itemId: activeItem.id,
                          targetUnitId: ally.id,
                        })
                      }
                    >
                      Use on {ally.name}
                    </button>
                  ))}
                </div>
              )}

              {activeItem && activeItem.targetType === 'tile_aoe' && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
                  {getValidEnemyTargets(hero, { x: hero.x, y: hero.y }, activeItem.range, combat).map(
                    (e) => (
                      <button
                        key={e.id}
                        className="danger"
                        onClick={() =>
                          onAct({
                            actionKind: 'item',
                            itemId: activeItem.id,
                            targetTile: { x: e.x, y: e.y },
                          })
                        }
                      >
                        Throw at {e.name}
                      </button>
                    ),
                  )}
                </div>
              )}
            </div>
          )}

          <button onClick={onEndTurn}>End Turn</button>
        </>
      )}
    </div>
  );
};
