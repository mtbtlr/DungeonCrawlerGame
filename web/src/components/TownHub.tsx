import React, { useState } from 'react';
import {
  CONSUMABLE_DEFS,
  DIFFICULTY_LIST,
  EQUIPMENT_DEFS,
  getConsumablePrice,
  getEquipmentPrice,
  getSellPrice,
  type CharacterDoc,
  type Difficulty,
  type LobbyPlayer,
  type SessionDurationMinutes,
  type TownState,
} from '@dungeon/shared';
import {
  computeEquipStatDiff,
  formatConsumableStats,
  formatEquipmentStats,
} from '../utils/itemStats.js';

interface TownHubProps {
  character: CharacterDoc;
  partyCharacters: CharacterDoc[];
  players: LobbyPlayer[];
  town: TownState;
  isHost: boolean;
  isReady: boolean;
  hasPendingPerks: boolean;
  onInnRest: () => void;
  onBuyItem: (listingId: string) => void;
  onSellItem: (itemId: string) => void;
  onSelectQuest: (data: {
    questId: string;
    durationMinutes?: SessionDurationMinutes;
    difficulty?: Difficulty;
  }) => void;
  onSetReady: (ready: boolean) => void;
  onEmbark: () => void;
  onEquipItem: (equipmentId: string) => void;
}

const DURATION_CHIPS: Array<{ value: SessionDurationMinutes; label: string }> = [
  { value: 30, label: '30m' },
  { value: 60, label: '1h' },
  { value: 120, label: '2h' },
  { value: 240, label: '4h' },
  { value: 0, label: 'Multiday' },
];

export const TownHub: React.FC<TownHubProps> = ({
  character,
  partyCharacters,
  players,
  town,
  isHost,
  isReady,
  hasPendingPerks,
  onInnRest,
  onBuyItem,
  onSellItem,
  onSelectQuest,
  onSetReady,
  onEmbark,
  onEquipItem,
}) => {
  const [tab, setTab] = useState<'inn' | 'market' | 'quests'>('inn');
  const [selectedListing, setSelectedListing] = useState<string | null>(null);
  const [selectedBagKey, setSelectedBagKey] = useState<string | null>(null);

  const marketListings = town.marketByCharacterId[character.id] ?? [];
  const allReady = players.length > 0 && players.every((p) => p.ready && p.characterId);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <strong style={{ color: 'var(--gold)' }}>Town Hub (Tier {town.tier})</strong>
          <div className="small muted">{character.gold}g available</div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button
            className={tab === 'inn' ? 'primary' : ''}
            style={{ padding: '6px 10px', fontSize: '0.82rem' }}
            onClick={() => setTab('inn')}
          >
            Inn
          </button>
          <button
            className={tab === 'market' ? 'primary' : ''}
            style={{ padding: '6px 10px', fontSize: '0.82rem' }}
            onClick={() => setTab('market')}
          >
            Market
          </button>
          <button
            className={tab === 'quests' ? 'primary' : ''}
            style={{ padding: '6px 10px', fontSize: '0.82rem' }}
            onClick={() => setTab('quests')}
          >
            Quests
          </button>
        </div>
      </div>

      {tab === 'inn' && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <h3 style={{ margin: 0, color: 'var(--gold)' }}>The Crimson Hearth Inn</h3>
          <p className="small muted" style={{ margin: 0 }}>
            Rest safely between delves to restore 100% HP &amp; MP and refresh once-per-dungeon passives (zero ambush risk).
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {partyCharacters.map((c) => (
              <div key={c.id} className="item-detail-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
                  <strong>{c.name} (Lv {c.level})</strong>
                  <span className="small muted">HP {c.currentHp}/{c.maxHp} • MP {c.currentMp}/{c.maxMp}</span>
                </div>
              </div>
            ))}
          </div>
          <button className={town.innRested ? 'primary' : 'gold'} onClick={onInnRest}>
            {town.innRested ? 'Rested at Inn ✓ (Rest Again)' : 'Rest at the Inn (100% HP/MP)'}
          </button>
        </div>
      )}

      {tab === 'market' && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 style={{ margin: 0, color: 'var(--gold)' }}>Rune &amp; Gear Market</h3>
            <span className="badge gold">{character.gold}g</span>
          </div>

          <strong className="small">Buy (Personal Class &amp; Tier {town.tier} Stock)</strong>
          {marketListings.map((listing) => {
            const equipDef =
              listing.itemKind === 'equipment' ? EQUIPMENT_DEFS[listing.itemId] : undefined;
            const conDef =
              listing.itemKind === 'consumable' ? CONSUMABLE_DEFS[listing.itemId] : undefined;
            const chips = equipDef
              ? formatEquipmentStats(equipDef)
              : conDef
                ? formatConsumableStats(conDef)
                : [];
            const isSelected = selectedListing === listing.listingId;
            const canAfford = character.gold >= listing.price;
            const diff = equipDef
              ? computeEquipStatDiff(character, equipDef, equipDef.slot)
              : null;

            return (
              <div key={listing.listingId} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div
                  className={`item-row${isSelected ? ' active' : ''}`}
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelectedListing(isSelected ? null : listing.listingId)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedListing(isSelected ? null : listing.listingId);
                    }
                  }}
                >
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="small">
                      <strong>{listing.name}</strong>{' '}
                      <span className="muted">({listing.price}g)</span>
                    </div>
                    {chips.length > 0 && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 4 }}>
                        {chips.slice(0, 3).map((chip) => (
                          <span key={chip} className="stat-chip">{chip}</span>
                        ))}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={!canAfford}
                    className={canAfford ? 'gold' : ''}
                    style={{ padding: '4px 10px', fontSize: '0.78rem', flexShrink: 0 }}
                    onClick={(e) => {
                      e.stopPropagation();
                      onBuyItem(listing.listingId);
                    }}
                  >
                    Buy
                  </button>
                </div>

                {isSelected && (
                  <div className="item-detail-card">
                    <div className="small muted">{listing.description}</div>
                    {diff && (diff.changes.length > 0 || diff.damageChange) && (
                      <div className="small" style={{ marginTop: 4 }}>
                        <span className="muted">If equipped: </span>
                        {diff.damageChange && (
                          <span style={{ marginRight: 8 }}>
                            Dmg {diff.damageChange.before} → {diff.damageChange.after}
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
          })}

          <strong className="small" style={{ marginTop: 4 }}>Your Bag (Sell or Equip)</strong>
          {character.inventory.length === 0 ? (
            <div className="small muted">Bag is empty.</div>
          ) : (
            character.inventory.map((stack) => {
              const isEquip = stack.itemId.startsWith('equip:');
              const rawId = isEquip ? stack.itemId.slice(6) : stack.itemId;
              const equipDef = isEquip ? EQUIPMENT_DEFS[rawId] : undefined;
              const conDef = !isEquip ? CONSUMABLE_DEFS[rawId] : undefined;
              const name = equipDef?.name ?? conDef?.name ?? rawId;
              const buyPrice = equipDef
                ? getEquipmentPrice(equipDef)
                : conDef
                  ? getConsumablePrice(conDef)
                  : 10;
              const sellVal = getSellPrice(buyPrice);
              const isSelected = selectedBagKey === stack.itemId;

              return (
                <div key={stack.itemId} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <div
                    className={`item-row${isSelected ? ' active' : ''}`}
                    role="button"
                    tabIndex={0}
                    onClick={() => setSelectedBagKey(isSelected ? null : stack.itemId)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedBagKey(isSelected ? null : stack.itemId);
                      }
                    }}
                  >
                    <div style={{ flex: 1 }}>
                      <div className="small">
                        <strong>{name}</strong> <span className="muted">x{stack.quantity}</span>
                      </div>
                      <div className="small muted">Sell value: {sellVal}g</div>
                    </div>
                    <div style={{ display: 'flex', gap: 4 }}>
                      {isEquip && (
                        <button
                          type="button"
                          style={{ padding: '4px 8px', fontSize: '0.75rem' }}
                          onClick={(e) => {
                            e.stopPropagation();
                            onEquipItem(rawId);
                          }}
                        >
                          Equip
                        </button>
                      )}
                      <button
                        type="button"
                        style={{ padding: '4px 8px', fontSize: '0.75rem' }}
                        onClick={(e) => {
                          e.stopPropagation();
                          onSellItem(stack.itemId);
                        }}
                      >
                        Sell ({sellVal}g)
                      </button>
                    </div>
                  </div>
                  {isSelected && (equipDef || conDef) && (
                    <div className="item-detail-card small muted">
                      {equipDef?.description ?? conDef?.description}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {tab === 'quests' && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <h3 style={{ margin: 0, color: 'var(--gold)' }}>Quest Board</h3>
          {town.quests.map((q) => {
            const selected = town.selectedQuestId === q.id;
            return (
              <button
                key={q.id}
                disabled={!isHost}
                className={selected ? 'primary' : ''}
                style={{ textAlign: 'left', padding: '10px 12px' }}
                onClick={() => onSelectQuest({ questId: q.id })}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <strong>{q.title}</strong>
                  <span className="badge gold">{q.biome}</span>
                </div>
                <div className="small muted" style={{ marginTop: 4 }}>{q.hook}</div>
              </button>
            );
          })}

          {isHost && town.selectedQuestId && (
            <>
              <div className="small muted">Session Length</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {DURATION_CHIPS.map((d) => (
                  <button
                    key={d.value}
                    className={town.selectedDuration === d.value ? 'primary' : ''}
                    style={{ padding: '5px 10px', fontSize: '0.8rem' }}
                    onClick={() =>
                      onSelectQuest({
                        questId: town.selectedQuestId!,
                        durationMinutes: d.value,
                      })
                    }
                  >
                    {d.label}
                  </button>
                ))}
              </div>
              <div className="small muted">Difficulty</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {DIFFICULTY_LIST.map((d) => (
                  <button
                    key={d.id}
                    className={town.selectedDifficulty === d.id ? 'primary' : ''}
                    style={{ padding: '5px 10px', fontSize: '0.8rem' }}
                    onClick={() =>
                      onSelectQuest({
                        questId: town.selectedQuestId!,
                        difficulty: d.id,
                      })
                    }
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            </>
          )}

          <button
            className={isReady ? 'gold' : ''}
            disabled={hasPendingPerks}
            onClick={() => onSetReady(!isReady)}
          >
            {hasPendingPerks
              ? 'Select Pending Perks First'
              : isReady
                ? 'READY TO EMBARK! (Tap to cancel)'
                : 'Ready for Next Quest'}
          </button>

          {isHost && (
            <button className="gold" disabled={!allReady} onClick={onEmbark}>
              {allReady ? 'EMBARK ON NEXT QUEST' : 'Waiting for all heroes to Ready...'}
            </button>
          )}
        </div>
      )}
    </div>
  );
};
