import { randomUUID } from 'node:crypto';
import {
  applyBloodTap,
  applyDamageWithRelentless,
  applyDefend,
  applyHeal,
  applyPostFightRewards,
  chebyshevDistance,
  CLASS_DEFS,
  computeEffectiveStats,
  CONSUMABLE_DEFS,
  createCombatState,
  defaultRng,
  DIFFICULTY_CONFIGS,
  findDashLandingTile,
  getAbilityDef,
  getAoeTiles,
  getBossPartyScale,
  getEffectiveAbilityRange,
  getPartyTier,
  getReachableTiles,
  getStandardMonsterIdsForTier,
  hasLineOfSight,
  isRangedThreatened,
  manhattanDistance,
  MONSTER_DEFS,
  removeItemFromInventory,
  rollAttack,
  tileKey,
  type CharacterDoc,
  type CombatActionEvent,
  type CombatUnit,
  type CombatVfxKind,
  type DamageKind,
  type PlannedActionKind,
  type Rng,
  type TileCoord,
} from '@dungeon/shared';
import type { ActiveRoom, RoomEmitter } from './types.js';

export interface CombatControllerDeps {
  emitter: RoomEmitter;
  rng?: Rng;
  actionDelayMs?: number;
  onTownBrawlEnd?: (room: ActiveRoom, won: boolean) => Promise<void>;
}

/**
 * Turn-based Initiative grid combat controller:
 * Each hero and enemy rolls Initiative at combat start and acts strictly in turn order.
 * On a hero's turn, they may Move (once) and take 1 Action (Attack, Defend, Rune, or Item)
 * — with ZERO auto-defend timeout. Blood Tap Rune is a free swift action once per turn.
 * On an enemy's turn, the enemy actively chases and attacks living heroes.
 */
function inferAttackVfxKind(
  attacker: CombatUnit,
  damageKind: DamageKind,
  abilityId?: string,
  hasAoe?: boolean,
): CombatVfxKind {
  if (damageKind === 'heal' || damageKind === 'buff') return 'holy';
  if (hasAoe) return 'aoe';
  const id = (abilityId ?? '').toLowerCase();
  if (/frost|ice|blizzard|glacier/.test(id)) return 'ice';
  if (/fire|flame|meteor|inferno|burn|pyro/.test(id)) return 'fire';
  if (/smite|holy|divine|radiant|sanctuary|light|grace|blessing/.test(id)) return 'holy';
  if (damageKind === 'magic') return 'arcane';
  if ((attacker.attackRange ?? 1) > 1) return 'arrow';
  return 'slash';
}

export class CombatController {
  private readonly rng: Rng;
  private readonly actionDelayMs: number;

  constructor(private readonly deps: CombatControllerDeps) {
    this.rng = deps.rng ?? defaultRng;
    this.actionDelayMs = deps.actionDelayMs ?? 900;
  }

  private async pause(ms: number): Promise<void> {
    if (ms <= 0) return;
    await new Promise((resolve) => setTimeout(resolve, ms));
  }

  private emitAction(
    room: ActiveRoom,
    event: Omit<CombatActionEvent, 'id' | 'durationMs'>,
    durationMs = Math.max(400, this.actionDelayMs),
  ): void {
    this.deps.emitter.emitActionEvent(room, {
      id: randomUUID(),
      durationMs,
      ...event,
    });
  }

  private getActiveHero(room: ActiveRoom, uid: string): { hero: CombatUnit; error?: undefined } | { hero: null; error: string } {
    const combat = room.combat;
    if (!combat || combat.phase !== 'player_turn' || !combat.activeUnitId) {
      return { hero: null, error: 'It is not a player turn.' };
    }
    const player = room.players.get(uid);
    if (!player?.characterId) {
      return { hero: null, error: 'Character not found.' };
    }
    const unitId = `hero:${player.characterId}`;
    if (combat.activeUnitId !== unitId) {
      const activeName = combat.units[combat.activeUnitId]?.name ?? 'another unit';
      return { hero: null, error: `Wait for ${activeName}'s turn.` };
    }
    const hero = combat.units[unitId];
    if (!hero || hero.isDowned) {
      return { hero: null, error: 'Hero cannot act while Downed.' };
    }
    return { hero };
  }

  async startCombat(
    room: ActiveRoom,
    options: { isAmbush: boolean; monsterIdsOverride?: string[]; reason?: string },
  ): Promise<void> {
    if (!room.dungeonGraph || !room.currentRoomId) return;
    const dungeonRoom = room.dungeonGraph.rooms[room.currentRoomId];
    if (!dungeonRoom) return;

    room.status = 'combat';
    room.combat = createCombatState({
      room: dungeonRoom,
      characters: Object.values(room.characters),
      difficulty: room.difficulty,
      isAmbush: options.isAmbush,
      monsterIdsOverride: options.monsterIdsOverride,
      heroPositions: room.heroPositions,
      rng: this.rng,
    });

    const orderText = room.combat.initiativeOrder
      .map((id) => {
        const u = room.combat!.units[id];
        return u ? `${u.name}(${u.initiative})` : id;
      })
      .join(' → ');

    this.deps.emitter.appendLog(room, {
      kind: 'combat',
      speaker: 'DM',
      text: options.reason
        ? `Combat begins! (${options.reason}) Initiative: ${orderText}`
        : `Combat begins in ${dungeonRoom.name}! Initiative: ${orderText}`,
    });

    const firstUnit = room.combat.activeUnitId
      ? room.combat.units[room.combat.activeUnitId]
      : undefined;

    await this.deps.emitter.persist(room);
    this.deps.emitter.broadcastHydrate(room);

    if (firstUnit?.kind === 'enemy') {
      await this.pause(Math.min(500, this.actionDelayMs));
      await this.runEnemyTurn(room, firstUnit);
    } else if (firstUnit) {
      this.deps.emitter.appendLog(room, {
        kind: 'system',
        text: `It is ${firstUnit.name}'s turn!`,
      });
    }
  }

  moveActiveHero(
    room: ActiveRoom,
    uid: string,
    to: TileCoord,
  ): { ok: boolean; error?: string } {
    const check = this.getActiveHero(room, uid);
    if (!check.hero) return { ok: false, error: check.error };
    const combat = room.combat!;
    const hero = check.hero;

    if (combat.hasMovedThisTurn) {
      return { ok: false, error: 'You already moved this turn.' };
    }

    const reachable = getReachableTiles(hero, combat, {
      ignoreEnemyCollision: hero.classId === 'rogue',
    });
    if (!reachable.some((t) => t.x === to.x && t.y === to.y)) {
      return { ok: false, error: 'Tile is out of range or blocked.' };
    }

    if (to.x !== hero.x || to.y !== hero.y) {
      const from = { x: hero.x, y: hero.y };
      hero.x = to.x;
      hero.y = to.y;
      combat.hasMovedThisTurn = true;
      this.emitAction(
        room,
        {
          kind: 'move',
          actorId: hero.id,
          from,
          to: { x: hero.x, y: hero.y },
          label: 'Move',
        },
        Math.max(300, Math.min(550, this.actionDelayMs)),
      );
      this.deps.emitter.emitCombatState(room);
    } else {
      combat.hasMovedThisTurn = true;
      this.deps.emitter.emitCombatState(room);
    }
    return { ok: true };
  }

  async actActiveHero(
    room: ActiveRoom,
    uid: string,
    payload: {
      actionKind: PlannedActionKind;
      abilityId?: string;
      itemId?: string;
      targetUnitId?: string;
      secondaryTargetUnitId?: string;
      targetTile?: TileCoord;
    },
  ): Promise<{ ok: boolean; error?: string }> {
    const check = this.getActiveHero(room, uid);
    if (!check.hero) return { ok: false, error: check.error };
    const combat = room.combat!;
    const hero = check.hero;
    const char = hero.characterId ? room.characters[hero.characterId] : undefined;

    if (payload.actionKind === 'defend') {
      const res = applyDefend(hero);
      this.deps.emitter.appendLog(room, {
        kind: 'combat',
        speaker: hero.name,
        text: `Defends (+4 AC, +2 MagDef, +${res.mpRestored} MP).`,
      });
      this.emitAction(room, {
        kind: 'defend',
        actorId: hero.id,
        label: `DEF +${res.mpRestored} MP`,
        mpDelta: res.mpRestored,
      });
      this.deps.emitter.emitCombatState(room);
      await this.pause(this.actionDelayMs);
      await this.advanceTurn(room);
      return { ok: true };
    }

    if (payload.actionKind === 'attack') {
      const target = payload.targetUnitId ? combat.units[payload.targetUnitId] : undefined;
      if (!target || target.kind !== 'enemy' || target.hp <= 0) {
        return { ok: false, error: 'Select a living enemy target.' };
      }
      const range = hero.attackRange ?? 1;
      if (chebyshevDistance(hero, target) > range) {
        return { ok: false, error: 'Target is out of weapon range.' };
      }
      if (range > 1 && !hasLineOfSight(hero, target, combat.obstacles)) {
        return { ok: false, error: 'Line of sight to target is blocked.' };
      }

      const closeQuartersPenalty =
        range > 1 && isRangedThreatened(hero, combat.units) ? 2 : 0;
      const roll = rollAttack({
        attacker: hero,
        defender: target,
        damageKind: hero.damageKind ?? 'physical',
        damageDice: hero.damageDice ?? { count: 1, sides: 6, flat: 1 },
        closeQuartersPenalty,
        rng: this.rng,
      });
      this.logAttackAndApplyDamage(room, hero, target, roll, 'Attack');
      await this.deps.emitter.persist(room);
      this.deps.emitter.broadcastHydrate(room);
      this.deps.emitter.emitCombatState(room);
      if (this.checkVictory(room)) {
        await this.pause(Math.min(650, this.actionDelayMs));
        await this.finishVictory(room);
        return { ok: true };
      }
      await this.pause(this.actionDelayMs);
      await this.advanceTurn(room);
      return { ok: true };
    }

    if (payload.actionKind === 'item') {
      if (!payload.itemId || !char) return { ok: false, error: 'Select an item.' };
      const def = CONSUMABLE_DEFS[payload.itemId];
      if (!def) return { ok: false, error: 'Unknown item.' };
      const updated = removeItemFromInventory(char.inventory, payload.itemId, 1);
      if (!updated) return { ok: false, error: `Out of ${def.name}.` };
      char.inventory = updated;

      if (def.targetType === 'tile_aoe' && def.aoeDamageDice) {
        const center = payload.targetTile ?? { x: hero.x, y: hero.y };
        const aoeTiles = getAoeTiles(center, 1, combat.width, combat.height);
        const tiles = new Set(aoeTiles.map((t) => tileKey(t.x, t.y)));
        for (const u of Object.values(combat.units)) {
          if (u.kind !== 'enemy' || u.hp <= 0) continue;
          if (!tiles.has(tileKey(u.x, u.y))) continue;
          const dmg = this.rng.rollDice(
            def.aoeDamageDice.count,
            def.aoeDamageDice.sides,
            def.aoeDamageDice.flat ?? 0,
          ).total;
          const outcome = applyDamageWithRelentless(u, dmg);
          this.deps.emitter.appendLog(room, {
            kind: 'combat',
            speaker: hero.name,
            text: `${def.name} hits ${u.name} for ${dmg} dmg!${outcome.died ? ` ${u.name} falls!` : ''}`,
          });
          this.emitAction(room, {
            kind: 'ability',
            actorId: hero.id,
            targetId: u.id,
            label: `-${dmg}`,
            hit: true,
            damage: dmg,
            damageKind: 'magic',
            vfxKind: /storm|frost|ice/i.test(def.id) ? 'ice' : 'fire',
            aoeTiles,
            targetDefeated: outcome.died,
          });
        }
      } else {
        const target = (payload.targetUnitId ? combat.units[payload.targetUnitId] : hero) ?? hero;
        if (def.healHp) {
          const res = applyHeal(target, def.healHp, Boolean(def.revive));
          this.deps.emitter.appendLog(room, {
            kind: 'combat',
            speaker: hero.name,
            text: `Uses ${def.name} on ${target.name} (+${res.healed} HP${res.revived ? ', REVIVED!' : ''}).`,
          });
          this.emitAction(room, {
            kind: 'heal',
            actorId: hero.id,
            targetId: target.id,
            label: res.revived ? `REVIVE +${res.healed}` : `+${res.healed} HP`,
            heal: res.healed,
            vfxKind: 'holy',
          });
        }
        if (def.restoreMp) {
          const before = target.mp;
          target.mp = Math.min(target.maxMp, target.mp + def.restoreMp);
          const gained = target.mp - before;
          this.deps.emitter.appendLog(room, {
            kind: 'combat',
            speaker: hero.name,
            text: `Uses ${def.name} on ${target.name} (+${gained} MP).`,
          });
          this.emitAction(room, {
            kind: 'buff',
            actorId: hero.id,
            targetId: target.id,
            label: `+${gained} MP`,
            mpDelta: gained,
          });
        }
        if (def.clearDebuffs) {
          target.buffs = target.buffs.filter((b) => (b.acMod ?? 0) >= 0 && (b.attackMod ?? 0) >= 0);
        }
        if (def.acBonusRounds) {
          target.buffs.push({
            id: `item_${def.id}`,
            name: def.name,
            sourceId: hero.id,
            remainingRounds: def.acBonusRounds.rounds,
            acMod: def.acBonusRounds.acMod,
          });
        }
      }
      await this.deps.emitter.persist(room);
      this.deps.emitter.broadcastHydrate(room);
      this.deps.emitter.emitCombatState(room);
      if (this.checkVictory(room)) {
        await this.pause(Math.min(650, this.actionDelayMs));
        await this.finishVictory(room);
        return { ok: true };
      }
      await this.pause(this.actionDelayMs);
      await this.advanceTurn(room);
      return { ok: true };
    }

    if (payload.actionKind === 'ability') {
      if (!hero.classId || !payload.abilityId) {
        return { ok: false, error: 'Select a Rune.' };
      }
      const ability = getAbilityDef(hero.classId, payload.abilityId);
      if (!ability || (char && ability.unlockLevel > char.level)) {
        return { ok: false, error: 'Rune not unlocked.' };
      }

      // Blood Tap Rune is a free swift action once per turn (does NOT end your turn!)
      if (ability.id === 'blood_tap') {
        if (combat.bloodTapUsedThisTurn) {
          return { ok: false, error: 'Already used Blood Tap Rune this turn.' };
        }
        const res = applyBloodTap(hero, (char?.signatureRank ?? 0) >= 1);
        if (!res.ok) return { ok: false, error: 'Not enough HP for Blood Tap Rune.' };
        combat.bloodTapUsedThisTurn = true;
        this.deps.emitter.appendLog(room, {
          kind: 'combat',
          speaker: hero.name,
          text: `Blood Tap Rune: -${res.hpSpent} HP, +${res.mpGained} MP!`,
        });
        this.emitAction(room, {
          kind: 'buff',
          actorId: hero.id,
          abilityId: ability.id,
          runeName: ability.name,
          label: `+${res.mpGained} MP`,
          mpDelta: res.mpGained,
        }, 850);
        this.deps.emitter.emitCombatState(room);
        return { ok: true };
      }

      if (hero.mp < ability.mpCost) {
        return { ok: false, error: `Need ${ability.mpCost} MP for ${ability.name}.` };
      }

      // Pre-validate targets (including gap-closer dash landing) BEFORE deducting MP
      let dashLanding: TileCoord | null = null;
      if (ability.targetType === 'enemy') {
        const target = payload.targetUnitId ? combat.units[payload.targetUnitId] : undefined;
        if (!target || target.kind !== 'enemy' || target.hp <= 0) {
          return { ok: false, error: 'Select a living enemy target.' };
        }
        if (ability.dashRange) {
          dashLanding = findDashLandingTile(hero, target, ability.dashRange, combat, {
            ignoreEnemyCollision:
              hero.classId === 'rogue' || Boolean(ability.ignoresEnemyCollision),
          });
          if (!dashLanding) {
            return {
              ok: false,
              error: 'Cannot dash to an open tile next to that target.',
            };
          }
        } else {
          if (chebyshevDistance(hero, target) > ability.range) {
            return { ok: false, error: 'Target is out of Rune range.' };
          }
          if (ability.range > 1 && !hasLineOfSight(hero, target, combat.obstacles)) {
            return { ok: false, error: 'Line of sight to target is blocked.' };
          }
        }
      } else if (ability.targetType === 'tile_aoe') {
        const center = payload.targetTile ?? { x: hero.x, y: hero.y };
        if (chebyshevDistance(hero, center) > ability.range) {
          return { ok: false, error: 'Target tile is out of Rune range.' };
        }
        if (ability.range > 1 && !hasLineOfSight(hero, center, combat.obstacles)) {
          return { ok: false, error: 'Line of sight to target tile is blocked.' };
        }
      }

      if (ability.kind === 'heal' && ability.healDice) {
        const primary = (payload.targetUnitId ? combat.units[payload.targetUnitId] : hero) ?? hero;
        const effectiveRange = getEffectiveAbilityRange(ability, hero);
        if (chebyshevDistance(hero, primary) > effectiveRange) {
          return {
            ok: false,
            error: `Ally is out of ${ability.name} range (${effectiveRange} tiles).`,
          };
        }
        hero.mp -= ability.mpCost;
        const targets: CombatUnit[] = [primary];
        if (hero.classId === 'white_wizard' && ability.twinable && payload.secondaryTargetUnitId) {
          const sec = combat.units[payload.secondaryTargetUnitId];
          if (sec && sec.id !== primary.id && chebyshevDistance(hero, sec) <= effectiveRange) {
            targets.push(sec);
          }
        }
        const sigBonus =
          hero.classId === 'white_wizard' && (char?.signatureRank ?? 0) >= 1 ? 4 : 0;
        for (const t of targets) {
          const amount =
            this.rng.rollDice(
              ability.healDice.count,
              ability.healDice.sides,
              ability.healDice.flat ?? 0,
            ).total + sigBonus;
          const res = applyHeal(t, amount, Boolean(ability.canRevive));
          this.deps.emitter.appendLog(room, {
            kind: 'combat',
            speaker: hero.name,
            text: `${ability.name} restores ${res.healed} HP to ${t.name}${res.revived ? ' (REVIVED!)' : ''}.`,
          });
          this.emitAction(room, {
            kind: 'heal',
            actorId: hero.id,
            targetId: t.id,
            abilityId: ability.id,
            runeName: ability.name,
            label: res.revived ? `REVIVE +${res.healed}` : `+${res.healed} HP`,
            heal: res.healed,
            vfxKind: 'holy',
          }, Math.max(850, this.actionDelayMs));
        }
      } else if (ability.kind === 'buff' && ability.buff) {
        hero.mp -= ability.mpCost;
        const targets =
          ability.targetType === 'party'
            ? Object.values(combat.units).filter((u) => u.kind === 'hero' && !u.isDowned)
            : [hero];
        for (const t of targets) {
          t.buffs.push({
            id: ability.buff.id,
            name: ability.buff.name,
            sourceId: hero.id,
            remainingRounds: ability.buff.durationRounds,
            attackMod: ability.buff.attackMod,
            magicMod: ability.buff.magicMod,
            acMod: ability.buff.acMod,
            magicDefMod: ability.buff.magicDefMod,
            moveMod: ability.buff.moveMod,
            markTarget: ability.buff.markTarget,
          });
        }
        if (ability.tauntRadius) {
          for (const e of Object.values(combat.units)) {
            if (e.kind !== 'enemy' || e.hp <= 0) continue;
            if (chebyshevDistance(hero, e) <= ability.tauntRadius) {
              e.tauntedByUnitId = hero.id;
            }
          }
        }
        this.deps.emitter.appendLog(room, {
          kind: 'combat',
          speaker: hero.name,
          text: `Channels ${ability.name}!`,
        });
        this.emitAction(room, {
          kind: 'buff',
          actorId: hero.id,
          abilityId: ability.id,
          runeName: ability.name,
          label: ability.name,
          vfxKind: 'holy',
        }, Math.max(850, this.actionDelayMs));
      } else {
        hero.mp -= ability.mpCost;
        const damageKind = ability.kind === 'magic' ? 'magic' : 'physical';
        const dice = ability.damageDice ?? hero.damageDice ?? { count: 1, sides: 6 };
        const closeQuartersPenalty =
          !ability.dashRange && ability.range > 1 && isRangedThreatened(hero, combat.units) ? 2 : 0;

        if (ability.targetType === 'adjacent_enemies') {
          const adjacent = Object.values(combat.units).filter(
            (u) => u.kind === 'enemy' && u.hp > 0 && chebyshevDistance(hero, u) <= 1,
          );
          if (adjacent.length === 0) {
            this.emitAction(room, {
              kind: 'ability',
              actorId: hero.id,
              abilityId: ability.id,
              runeName: ability.name,
              label: ability.name,
              damageKind,
              vfxKind: inferAttackVfxKind(hero, damageKind, ability.id, false),
            }, Math.max(850, this.actionDelayMs));
          }
          for (const foe of adjacent) {
            const roll = rollAttack({
              attacker: hero,
              defender: foe,
              damageKind,
              damageDice: dice,
              bonusDamage: hero.classId === 'berserker' && hero.hp < hero.maxHp / 2 ? 3 : 0,
              rng: this.rng,
            });
            this.logAttackAndApplyDamage(room, hero, foe, roll, ability.name, {
              vfxKind: inferAttackVfxKind(hero, damageKind, ability.id, false),
              abilityId: ability.id,
              runeName: ability.name,
            });
          }
        } else if (ability.targetType === 'tile_aoe') {
          const center = payload.targetTile ?? { x: hero.x, y: hero.y };
          const aoeTiles = getAoeTiles(
            center,
            ability.aoeRadius ?? 1,
            combat.width,
            combat.height,
          );
          const tiles = new Set(aoeTiles.map((t) => tileKey(t.x, t.y)));
          for (const foe of Object.values(combat.units)) {
            if (foe.kind !== 'enemy' || foe.hp <= 0) continue;
            if (!tiles.has(tileKey(foe.x, foe.y))) continue;
            const roll = rollAttack({
              attacker: hero,
              defender: foe,
              damageKind,
              damageDice: dice,
              closeQuartersPenalty,
              rng: this.rng,
            });
            this.logAttackAndApplyDamage(room, hero, foe, roll, ability.name, {
              vfxKind: inferAttackVfxKind(hero, damageKind, ability.id, true),
              aoeTiles,
              abilityId: ability.id,
              runeName: ability.name,
            });
          }
        } else {
          const target = payload.targetUnitId ? combat.units[payload.targetUnitId] : undefined;
          if (target && target.hp > 0) {
            if (dashLanding && (dashLanding.x !== hero.x || dashLanding.y !== hero.y)) {
              const from = { x: hero.x, y: hero.y };
              hero.x = dashLanding.x;
              hero.y = dashLanding.y;
              this.emitAction(
                room,
                {
                  kind: 'move',
                  actorId: hero.id,
                  from,
                  to: { x: hero.x, y: hero.y },
                  label: ability.name,
                },
                300,
              );
              this.deps.emitter.emitCombatState(room);
              await this.pause(Math.min(250, this.actionDelayMs));
            }
            const flanked =
              ability.id === 'backstab' &&
              Object.values(combat.units).some(
                (u) =>
                  u.kind === 'hero' &&
                  !u.isDowned &&
                  u.id !== hero.id &&
                  chebyshevDistance(u, target) <= 1,
              );
            const roll = rollAttack({
              attacker: hero,
              defender: target,
              damageKind,
              damageDice: dice,
              bonusDamage: flanked ? ((char?.signatureRank ?? 0) >= 1 ? 6 : 3) : 0,
              closeQuartersPenalty,
              rng: this.rng,
            });
            this.logAttackAndApplyDamage(
              room,
              hero,
              target,
              roll,
              flanked ? `${ability.name} (Flank!)` : ability.name,
              {
                vfxKind: inferAttackVfxKind(hero, damageKind, ability.id, false),
                abilityId: ability.id,
                runeName: ability.name,
              },
            );
            if (roll.hit && ability.buff && target.hp > 0) {
              target.buffs.push({
                id: ability.buff.id,
                name: ability.buff.name,
                sourceId: hero.id,
                remainingRounds: ability.buff.durationRounds,
                acMod: ability.buff.acMod,
                markTarget: ability.buff.markTarget,
              });
            }
            if (ability.id === 'divine_smite' && ability.buff) {
              hero.buffs.push({
                id: ability.buff.id,
                name: ability.buff.name,
                sourceId: hero.id,
                remainingRounds: 1,
                acMod: (char?.signatureRank ?? 0) >= 1 ? 2 : 1,
              });
            }
          }
        }
      }

      await this.deps.emitter.persist(room);
      this.deps.emitter.broadcastHydrate(room);
      this.deps.emitter.emitCombatState(room);
      if (this.checkVictory(room)) {
        await this.pause(Math.min(650, this.actionDelayMs));
        await this.finishVictory(room);
        return { ok: true };
      }
      await this.pause(this.actionDelayMs);
      await this.advanceTurn(room);
      return { ok: true };
    }

    return { ok: false, error: 'Unsupported action.' };
  }

  async endHeroTurn(room: ActiveRoom, uid: string): Promise<{ ok: boolean; error?: string }> {
    const check = this.getActiveHero(room, uid);
    if (!check.hero) return { ok: false, error: check.error };
    this.deps.emitter.appendLog(room, {
      kind: 'system',
      speaker: check.hero.name,
      text: 'Ends turn.',
    });
    await this.advanceTurn(room);
    return { ok: true };
  }

  private async advanceTurn(
    room: ActiveRoom,
    options?: { skipRoundIncrementOnZero?: boolean },
  ): Promise<void> {
    const combat = room.combat;
    if (!combat) return;

    if (this.checkVictory(room)) {
      await this.finishVictory(room);
      return;
    }
    if (this.checkWipe(room)) {
      await this.handleWipe(room);
      return;
    }

    const prevUnit = combat.activeUnitId ? combat.units[combat.activeUnitId] : undefined;
    if (prevUnit?.kind === 'hero') {
      combat.heroesActedThisRound = (combat.heroesActedThisRound ?? 0) + 1;
    }

    const partySize =
      combat.partySize ?? Object.values(combat.units).filter((u) => u.kind === 'hero').length;
    const bossScale = getBossPartyScale(partySize);
    if (
      combat.isBossFight &&
      bossScale.hasLegendary &&
      !combat.bossLegendaryUsedThisRound &&
      (combat.heroesActedThisRound ?? 0) >= 2
    ) {
      const livingBoss = Object.values(combat.units).find(
        (u) => u.kind === 'enemy' && u.isBoss && u.hp > 0,
      );
      if (livingBoss) {
        combat.bossLegendaryUsedThisRound = true;
        await this.runBossSecondAction(room, livingBoss, bossScale);
        if (this.checkWipe(room)) {
          await this.handleWipe(room);
          return;
        }
        if (this.checkVictory(room)) {
          await this.finishVictory(room);
          return;
        }
      }
    }

    const orderLen = combat.initiativeOrder.length;
    if (orderLen === 0) return;

    let attempts = 0;
    let nextIdx = combat.activeTurnIndex;
    let wrapped = false;
    let nextUnit: CombatUnit | undefined;

    while (attempts < orderLen + 1) {
      nextIdx = (nextIdx + 1) % orderLen;
      if (nextIdx === 0 && !options?.skipRoundIncrementOnZero) wrapped = true;
      const candidate = combat.units[combat.initiativeOrder[nextIdx]!];
      if (candidate && candidate.hp > 0 && !candidate.isDowned) {
        nextUnit = candidate;
        break;
      }
      attempts++;
    }

    if (!nextUnit) {
      await this.handleWipe(room);
      return;
    }

    if (wrapped) {
      combat.round += 1;
      combat.heroesActedThisRound = 0;
      combat.bossLegendaryUsedThisRound = false;
    }
    combat.activeTurnIndex = nextIdx;
    combat.activeUnitId = nextUnit.id;
    combat.hasMovedThisTurn = false;
    combat.bloodTapUsedThisTurn = false;

    // Reset Defend & tick buffs at the start of THAT unit's own turn so Defend lasts a full round
    nextUnit.isDefending = false;
    nextUnit.buffs = nextUnit.buffs
      .map((b) => ({ ...b, remainingRounds: b.remainingRounds - 1 }))
      .filter((b) => b.remainingRounds > 0);

    if (nextUnit.kind === 'hero') {
      combat.phase = 'player_turn';
      this.deps.emitter.appendLog(room, {
        kind: 'system',
        text: `Round ${combat.round} — It is ${nextUnit.name}'s turn!`,
      });
      this.deps.emitter.emitCombatState(room);
      await this.deps.emitter.persist(room);
      return;
    }

    combat.phase = 'enemy_turn';
    this.deps.emitter.emitCombatState(room);
    await this.pause(Math.min(450, this.actionDelayMs));
    await this.runEnemyTurn(room, nextUnit);
  }

  private findOpenSummonTile(
    room: ActiveRoom,
    near: TileCoord,
  ): TileCoord {
    const combat = room.combat!;
    const blocked = new Set(combat.obstacles.map((o) => tileKey(o.x, o.y)));
    for (const u of Object.values(combat.units)) {
      if (u.kind === 'enemy' && u.hp <= 0) continue;
      blocked.add(tileKey(u.x, u.y));
    }
    for (let radius = 1; radius <= Math.max(combat.width, combat.height); radius++) {
      for (let dx = -radius; dx <= radius; dx++) {
        for (let dy = -radius; dy <= radius; dy++) {
          if (Math.abs(dx) !== radius && Math.abs(dy) !== radius) continue;
          const cx = near.x + dx;
          const cy = near.y + dy;
          if (cx <= 0 || cy <= 0 || cx >= combat.width - 1 || cy >= combat.height - 1) continue;
          if (!blocked.has(tileKey(cx, cy))) return { x: cx, y: cy };
        }
      }
    }
    return { x: Math.max(1, Math.min(combat.width - 2, near.x)), y: near.y };
  }

  /** Mid-round Boss 2nd Action for 4+ player parties: Call for Help or Legendary Action. */
  private async runBossSecondAction(
    room: ActiveRoom,
    boss: CombatUnit,
    bossScale: ReturnType<typeof getBossPartyScale>,
  ): Promise<void> {
    const combat = room.combat;
    if (!combat || boss.hp <= 0) return;

    const livingHeroes = Object.values(combat.units).filter(
      (u) => u.kind === 'hero' && !u.isDowned && u.hp > 0,
    );
    if (livingHeroes.length === 0) return;

    const livingMinions = Object.values(combat.units).filter(
      (u) => u.kind === 'enemy' && !u.isBoss && u.hp > 0,
    ).length;
    const reinforcementsUsed = combat.bossReinforcementsCalled ?? 0;
    const canSummon =
      livingMinions < 2 &&
      reinforcementsUsed < bossScale.maxReinforcements &&
      (boss.hp <= boss.maxHp * 0.75 || combat.round >= 2);

    if (canSummon) {
      const heroLevels = Object.values(room.characters).map((c) => c.level);
      const avgLevel =
        heroLevels.length > 0
          ? heroLevels.reduce((sum, lvl) => sum + lvl, 0) / heroLevels.length
          : 1;
      const bossTier = boss.monsterId ? MONSTER_DEFS[boss.monsterId]?.tier : undefined;
      const tier = bossTier ?? getPartyTier(avgLevel);
      const pool = getStandardMonsterIdsForTier(tier);
      const minionId = pool[this.rng.int(0, pool.length - 1)] ?? 'skeleton_guard';
      const def = MONSTER_DEFS[minionId] ?? MONSTER_DEFS['skeleton_guard']!;
      const diff = DIFFICULTY_CONFIGS[room.difficulty];
      const spawn = this.findOpenSummonTile(room, { x: boss.x, y: boss.y });
      const idx = reinforcementsUsed + 1;
      const unitId = `enemy:summon:${idx}:${def.id}`;
      const scaledHp = Math.max(6, Math.round(def.hp * diff.enemyHpMultiplier));

      combat.units[unitId] = {
        id: unitId,
        kind: 'enemy',
        name: `${def.name} (Reinforcement)`,
        monsterId: def.id,
        archetype: def.archetype,
        initiative: Math.max(1, boss.initiative - 1),
        x: spawn.x,
        y: spawn.y,
        hp: scaledHp,
        maxHp: scaledHp,
        mp: 0,
        maxMp: 0,
        attackBonus: def.attackBonus + diff.enemyAttackMod,
        magicBonus: def.magicBonus + diff.enemyAttackMod,
        ac: Math.max(8, def.ac + diff.enemyDefenseMod),
        magicDefense: Math.max(8, def.magicDefense + diff.enemyDefenseMod),
        moveRange: def.moveRange,
        defendMpRegen: 0,
        isDefending: false,
        isDowned: false,
        luckyUsedThisCombat: false,
        relentlessUsedInDungeon: false,
        buffs: [],
        xpReward: Math.round(def.xpReward * diff.xpMultiplier),
        goldReward: Math.round(def.goldReward * diff.goldMultiplier),
        damageDice: def.damageDice,
        damageKind: def.damageKind,
        attackRange: def.attackRange,
        aoeRadius: def.aoeRadius,
      };
      combat.initiativeOrder.push(unitId);
      combat.bossReinforcementsCalled = idx;

      this.deps.emitter.appendLog(room, {
        kind: 'combat',
        speaker: boss.name,
        text: `${boss.name} bellows a Call for Help! ${def.name} rushes into the sanctum!`,
      });
      this.emitAction(
        room,
        {
          kind: 'ability',
          actorId: boss.id,
          targetId: unitId,
          label: 'CALL FOR HELP!',
          vfxKind: 'aoe',
          aoeTiles: [spawn],
        },
        Math.max(550, this.actionDelayMs),
      );
      this.deps.emitter.emitCombatState(room);
      await this.pause(Math.min(600, this.actionDelayMs));
      return;
    }

    // Otherwise execute a mid-round single-target Legendary Action!
    let targetHero = boss.tauntedByUnitId
      ? livingHeroes.find((h) => h.id === boss.tauntedByUnitId)
      : undefined;
    if (!targetHero) {
      targetHero = livingHeroes.reduce((best, curr) =>
        chebyshevDistance(boss, curr) < chebyshevDistance(boss, best) ? curr : best,
      );
    }

    const attackRange = boss.attackRange ?? 1;
    if (chebyshevDistance(boss, targetHero) > attackRange) {
      const reachable = getReachableTiles(boss, combat, { moveRangeOverride: 2 });
      if (reachable.length > 0) {
        const bestMove = reachable.reduce((best, curr) =>
          manhattanDistance(curr, targetHero!) < manhattanDistance(best, targetHero!) ? curr : best,
        );
        if (bestMove.x !== boss.x || bestMove.y !== boss.y) {
          const from = { x: boss.x, y: boss.y };
          boss.x = bestMove.x;
          boss.y = bestMove.y;
          this.emitAction(
            room,
            {
              kind: 'move',
              actorId: boss.id,
              from,
              to: { x: boss.x, y: boss.y },
              label: 'Legendary Step',
            },
            Math.max(300, Math.min(450, this.actionDelayMs)),
          );
        }
      }
    }

    if (chebyshevDistance(boss, targetHero) <= attackRange) {
      const cqPenalty = attackRange > 1 && isRangedThreatened(boss, combat.units) ? 2 : 0;
      const roll = rollAttack({
        attacker: boss,
        defender: targetHero,
        damageKind: boss.damageKind ?? 'physical',
        damageDice: boss.damageDice ?? { count: 1, sides: 6 },
        damageMultiplier: bossScale.dmgMult * 0.85,
        closeQuartersPenalty: cqPenalty,
        rng: this.rng,
      });
      this.logAttackAndApplyDamage(room, boss, targetHero, roll, 'Legendary Action');
    } else {
      this.deps.emitter.appendLog(room, {
        kind: 'combat',
        speaker: boss.name,
        text: `${boss.name} surges forward with a Legendary Action!`,
      });
    }
    this.deps.emitter.emitCombatState(room);
    await this.pause(Math.min(600, this.actionDelayMs));
  }

  private async runEnemyTurn(room: ActiveRoom, enemy: CombatUnit): Promise<void> {
    if (room.status !== 'combat') return;
    const combat = room.combat;
    if (!combat || enemy.hp <= 0) {
      await this.advanceTurn(room);
      return;
    }

    const aliveHeroes = Object.values(combat.units).filter(
      (u) => u.kind === 'hero' && !u.isDowned && u.hp > 0,
    );
    if (aliveHeroes.length === 0) {
      await this.handleWipe(room);
      return;
    }

    // Honor Fighter taunt if taunter is still alive
    let targetHero = enemy.tauntedByUnitId
      ? aliveHeroes.find((h) => h.id === enemy.tauntedByUnitId)
      : undefined;
    if (!targetHero) {
      targetHero = aliveHeroes.reduce((best, curr) =>
        manhattanDistance(enemy, curr) < manhattanDistance(enemy, best) ? curr : best,
      );
    }

    const attackRange = enemy.attackRange ?? 1;

    // Move actively toward target hero's LIVE position (no cheesing empty tiles!)
    if (chebyshevDistance(enemy, targetHero) > attackRange) {
      const reachable = getReachableTiles(enemy, combat);
      if (reachable.length > 0) {
        const bestMove = reachable.reduce((best, curr) =>
          manhattanDistance(curr, targetHero!) < manhattanDistance(best, targetHero!) ? curr : best,
        );
        if (bestMove.x !== enemy.x || bestMove.y !== enemy.y) {
          const from = { x: enemy.x, y: enemy.y };
          enemy.x = bestMove.x;
          enemy.y = bestMove.y;
          this.emitAction(
            room,
            { kind: 'move', actorId: enemy.id, from, to: { x: enemy.x, y: enemy.y }, label: 'Move' },
            Math.max(300, Math.min(500, this.actionDelayMs)),
          );
          this.deps.emitter.emitCombatState(room);
          await this.pause(Math.min(550, this.actionDelayMs));
        }
      }
    }

    // Attack if now in 8-way Chebyshev range!
    if (chebyshevDistance(enemy, targetHero) <= attackRange) {
      const partySize =
        combat.partySize ?? Object.values(combat.units).filter((u) => u.kind === 'hero').length;
      const bossScale = enemy.isBoss ? getBossPartyScale(partySize) : null;
      const allowAoe =
        Boolean(enemy.aoeRadius && enemy.aoeRadius > 0) &&
        (!bossScale ||
          bossScale.aoeMode === 'always' ||
          (bossScale.aoeMode === 'periodic_3' && combat.round % 3 === 0));

      const targets = allowAoe
        ? aliveHeroes.filter(
            (h) =>
              Math.abs(h.x - targetHero!.x) <= enemy.aoeRadius! &&
              Math.abs(h.y - targetHero!.y) <= enemy.aoeRadius!,
          )
        : [targetHero];

      const enemyCqPenalty =
        attackRange > 1 && isRangedThreatened(enemy, combat.units) ? 2 : 0;
      const damageMultiplier = bossScale ? bossScale.dmgMult : 1;
      for (const hero of targets) {
        const roll = rollAttack({
          attacker: enemy,
          defender: hero,
          damageKind: enemy.damageKind ?? 'physical',
          damageDice: enemy.damageDice ?? { count: 1, sides: 6 },
          damageMultiplier,
          closeQuartersPenalty: enemyCqPenalty,
          rng: this.rng,
        });
        this.logAttackAndApplyDamage(room, enemy, hero, roll, enemy.name);
      }
      this.deps.emitter.emitCombatState(room);
      await this.pause(this.actionDelayMs);
    } else {
      this.deps.emitter.appendLog(room, {
        kind: 'combat',
        speaker: enemy.name,
        text: `Advances toward ${targetHero.name}.`,
      });
      this.deps.emitter.emitCombatState(room);
      await this.pause(Math.min(450, this.actionDelayMs));
    }

    if (this.checkWipe(room)) {
      await this.handleWipe(room);
      return;
    }

    await this.advanceTurn(room);
  }

  private logAttackAndApplyDamage(
    room: ActiveRoom,
    attacker: CombatUnit,
    defender: CombatUnit,
    roll: ReturnType<typeof rollAttack>,
    label: string,
    vfxOpts?: {
      vfxKind?: CombatVfxKind;
      aoeTiles?: TileCoord[];
      abilityId?: string;
      runeName?: string;
    },
  ): void {
    const vfxKind =
      vfxOpts?.vfxKind ?? inferAttackVfxKind(attacker, roll.damageKind);
    const luckyNote = roll.rerolledFromNat1 ? ' [Lucky reroll!]' : '';
    const cqNote = roll.closeQuartersPenalty ? ` [Close-Quarters -${roll.closeQuartersPenalty}]` : '';
    const durationMs = vfxOpts?.abilityId ? Math.max(850, this.actionDelayMs) : undefined;
    if (!roll.hit) {
      this.deps.emitter.appendLog(room, {
        kind: 'combat',
        speaker: attacker.name,
        text: `${label} vs ${defender.name}: d20(${roll.rawD20})${luckyNote}${cqNote} — FUMBLE! (Nat 1, MISS)`,
      });
      this.emitAction(
        room,
        {
          kind: attacker.kind === 'enemy' ? 'enemy_attack' : 'attack',
          actorId: attacker.id,
          targetId: defender.id,
          abilityId: vfxOpts?.abilityId,
          runeName: vfxOpts?.runeName,
          label: 'FUMBLE!',
          hit: false,
          isFumble: true,
          damageKind: roll.damageKind,
          vfxKind,
          aoeTiles: vfxOpts?.aoeTiles,
        },
        durationMs,
      );
      return;
    }

    const dmgOutcome = applyDamageWithRelentless(defender, roll.damage);
    const critNote = roll.isCrit ? ' CRITICAL HIT! (Armor Pierced!)' : '';
    const glanceNote = roll.isGlancing ? ' [Glancing]' : '';
    const absorbedNote =
      roll.armorMitigated && roll.armorMitigated > 0
        ? ` (${roll.armorMitigated} absorbed by ${roll.defenseStat})`
        : '';
    const statusNote = dmgOutcome.triggeredRelentless
      ? ` ${defender.name} hangs on at 1 HP (Relentless)!`
      : dmgOutcome.becameDowned
        ? ` ${defender.name} is DOWNED!`
        : dmgOutcome.died
          ? ` ${defender.name} is defeated!`
          : '';
    this.deps.emitter.appendLog(room, {
      kind: 'combat',
      speaker: attacker.name,
      text: `${label} vs ${defender.name}: d20(${roll.rawD20})${luckyNote}${cqNote}${glanceNote}${critNote} — ${roll.damage} dmg${absorbedNote}!${statusNote}`,
    });
    this.emitAction(
      room,
      {
        kind: attacker.kind === 'enemy' ? 'enemy_attack' : 'attack',
        actorId: attacker.id,
        targetId: defender.id,
        abilityId: vfxOpts?.abilityId,
        runeName: vfxOpts?.runeName,
        label: roll.isCrit
          ? `CRIT -${roll.damage}!`
          : roll.isGlancing
            ? `GLANCE -${roll.damage}`
            : `-${roll.damage}`,
        hit: true,
        isCrit: roll.isCrit,
        damage: roll.damage,
        damageKind: roll.damageKind,
        vfxKind,
        aoeTiles: vfxOpts?.aoeTiles,
        targetDefeated: dmgOutcome.died,
      },
      durationMs,
    );
  }

  private async handleWipe(room: ActiveRoom): Promise<void> {
    if (!room.combat) return;
    if (room.isTownBrawl) {
      room.isTownBrawl = false;
      room.combat = null;
      room.dungeonGraph = null;
      room.currentRoomId = null;
      for (const c of Object.values(room.characters)) {
        c.currentHp = Math.max(1, c.currentHp);
      }
      room.status = 'town';
      this.deps.emitter.appendLog(room, {
        kind: 'combat',
        speaker: 'DM',
        text: 'Tossed out into the tavern alley at 1 HP — stumble back to the Crimson Hearth Inn to recover! (No campaign wipe.)',
      });
      if (this.deps.onTownBrawlEnd) {
        await this.deps.onTownBrawlEnd(room, false);
      }
      this.deps.emitter.emitCombatState(room);
      await this.deps.emitter.persist(room);
      this.deps.emitter.broadcastHydrate(room);
      return;
    }
    room.combat.phase = 'wipe';
    room.status = 'wipe';
    this.deps.emitter.appendLog(room, {
      kind: 'combat',
      speaker: 'DM',
      text: 'All heroes have fallen... the dungeon claims the party.',
    });
    await this.deps.emitter.persist(room);
    this.deps.emitter.broadcastHydrate(room);
  }

  private checkVictory(room: ActiveRoom): boolean {
    if (!room.combat) return false;
    return Object.values(room.combat.units).every((u) => u.kind !== 'enemy' || u.hp <= 0);
  }

  private checkWipe(room: ActiveRoom): boolean {
    if (!room.combat) return false;
    return Object.values(room.combat.units).every((u) => u.kind !== 'hero' || u.isDowned);
  }

  private async finishVictory(room: ActiveRoom): Promise<void> {
    const combat = room.combat;
    if (!combat) return;

    combat.phase = 'victory';
    const summary = applyPostFightRewards({
      state: combat,
      characters: room.characters,
      difficulty: room.difficulty,
      rng: this.rng,
    });
    combat.victorySummary = summary;

    if (room.isTownBrawl) {
      const tier = getPartyTier(
        Math.max(
          1,
          Math.round(
            Object.values(room.characters).reduce((s, c) => s + c.level, 0) /
              Math.max(1, Object.values(room.characters).length),
          ),
        ),
      );
      const bonusGold = 20 * tier;
      for (const c of Object.values(room.characters)) {
        c.gold += bonusGold;
      }
      room.isTownBrawl = false;
      room.combat = null;
      room.dungeonGraph = null;
      room.currentRoomId = null;
      room.status = 'town';
      this.deps.emitter.appendLog(room, {
        kind: 'loot',
        text: `Tavern Brawl won! Claimed ${bonusGold}g bonus each and forced your rival to spill a secret.`,
      });
      if (this.deps.onTownBrawlEnd) {
        await this.deps.onTownBrawlEnd(room, true);
      }
      this.deps.emitter.emitCombatState(room);
      await this.deps.emitter.persist(room);
      this.deps.emitter.broadcastHydrate(room);
      return;
    }

    if (room.dungeonGraph && room.currentRoomId && !combat.isAmbush) {
      const dungeonRoom = room.dungeonGraph.rooms[room.currentRoomId];
      if (dungeonRoom) dungeonRoom.cleared = true;
    }

    for (const lu of summary.levelUps) {
      const c = room.characters[lu.characterId];
      const crossed = lu.pendingPerkLevels ?? (lu.needsPerkChoice ? [4] : []);
      if (crossed.length > 0) {
        const existing = room.pendingPerkLevels[lu.characterId] ?? [];
        for (const lvl of crossed) {
          if (!existing.includes(lvl)) existing.push(lvl);
        }
        existing.sort((a, b) => a - b);
        room.pendingPerkLevels[lu.characterId] = existing;
        room.pendingPerkCharacterIds.add(lu.characterId);
      }
      this.deps.emitter.appendLog(room, {
        kind: 'level_up',
        speaker: c?.name ?? lu.characterId,
        text: `LEVEL UP! Lv ${lu.previousLevel} -> Lv ${lu.newLevel} (+${lu.hpRestored} HP, +${lu.mpRestored} MP boost)${lu.unlockedAbilityIds.length > 0 ? ' [New Rune Discovered!]' : ''}${lu.signatureUpgraded ? ' [Signature Upgraded!]' : ''}`,
      });
    }

    this.deps.emitter.appendLog(room, {
      kind: 'loot',
      text: `Victory! Earned ${summary.xpAwardedEach} XP each and personal class-matched loot drops.`,
    });

    if (summary.isBossVictory) {
      room.status = 'victory';
      this.deps.emitter.appendLog(room, {
        kind: 'narration',
        speaker: 'DM',
        text: 'The dungeon overlord falls silent! Victory is yours!',
      });
    }

    this.deps.emitter.emitVictory(room, summary);
    this.deps.emitter.emitCombatState(room);
    await this.deps.emitter.persist(room);
    this.deps.emitter.broadcastHydrate(room);
  }

  async selectPerk(
    room: ActiveRoom,
    uid: string,
    perkId: string,
  ): Promise<{ ok: boolean; error?: string }> {
    const player = room.players.get(uid);
    if (!player?.characterId) return { ok: false, error: 'Character not found.' };
    const char = room.characters[player.characterId];
    if (!char) return { ok: false, error: 'Character not found.' };

    const cls = CLASS_DEFS[char.classId];
    const perk = cls.perks.find((p) => p.id === perkId);
    if (!perk) return { ok: false, error: 'Invalid perk selection.' };
    if (char.level < perk.levelRequired) {
      return { ok: false, error: 'Level too low for this perk.' };
    }
    const queue = room.pendingPerkLevels[char.id] ?? [];
    if (queue.length > 0 && perk.levelRequired !== queue[0]) {
      return {
        ok: false,
        error: `Please select a Level ${queue[0]} perk first.`,
      };
    }
    if (!char.perks.includes(perkId)) {
      char.perks.push(perkId);
    }
    const stats = computeEffectiveStats(char);
    char.maxHp = stats.maxHp;
    char.maxMp = stats.maxMp;
    char.currentHp = Math.min(char.maxHp, char.currentHp);
    char.currentMp = Math.min(char.maxMp, char.currentMp);

    if (queue.length > 0) {
      const nextQueue = queue.filter((l) => l !== perk.levelRequired);
      if (nextQueue.length > 0) {
        room.pendingPerkLevels[char.id] = nextQueue;
      } else {
        delete room.pendingPerkLevels[char.id];
        room.pendingPerkCharacterIds.delete(char.id);
      }
    } else {
      room.pendingPerkCharacterIds.delete(char.id);
    }
    this.deps.emitter.appendLog(room, {
      kind: 'level_up',
      speaker: char.name,
      text: `Selected Lv ${perk.levelRequired} Perk: ${perk.name}!`,
    });
    await this.deps.emitter.persist(room);
    this.deps.emitter.broadcastHydrate(room);
    return { ok: true };
  }

  async continueExploring(room: ActiveRoom): Promise<{ ok: boolean }> {
    if (room.status === 'victory' || room.status === 'wipe') {
      return { ok: false };
    }
    room.combat = null;
    room.status = 'exploring';
    await this.deps.emitter.persist(room);
    this.deps.emitter.broadcastHydrate(room);
    return { ok: true };
  }

  /** Adds a late-joining hero directly into an active combat encounter. */
  addDropInHero(room: ActiveRoom, char: CharacterDoc): void {
    const combat = room.combat;
    if (!combat) return;
    const unitId = `hero:${char.id}`;
    if (combat.units[unitId]) return;

    const blocked = new Set<string>(combat.obstacles.map((o) => tileKey(o.x, o.y)));
    for (const u of Object.values(combat.units)) {
      if (u.kind === 'enemy' && u.hp <= 0) continue;
      blocked.add(tileKey(u.x, u.y));
    }

    const dungeonRoom =
      room.dungeonGraph && room.currentRoomId
        ? room.dungeonGraph.rooms[room.currentRoomId]
        : undefined;
    let spawn: TileCoord | undefined;
    if (dungeonRoom) {
      spawn = dungeonRoom.heroSpawns.find((s) => !blocked.has(tileKey(s.x, s.y)));
    }
    if (!spawn) {
      const anchor = Object.values(combat.units).find((u) => u.kind === 'hero' && !u.isDowned);
      const candidates: TileCoord[] = [];
      for (let y = 1; y < combat.height - 1; y++) {
        for (let x = 1; x < combat.width - 1; x++) {
          if (!blocked.has(tileKey(x, y))) {
            candidates.push({ x, y });
          }
        }
      }
      if (anchor && candidates.length > 0) {
        candidates.sort((a, b) => manhattanDistance(a, anchor) - manhattanDistance(b, anchor));
      }
      spawn = candidates[0] ?? { x: 1, y: 1 };
    }

    const stats = computeEffectiveStats(char);
    const unit: CombatUnit = {
      id: unitId,
      kind: 'hero',
      name: char.name,
      characterId: char.id,
      classId: char.classId,
      raceId: char.raceId,
      initiative: this.rng.int(1, 20) + stats.moveRange,
      x: spawn.x,
      y: spawn.y,
      hp: Math.min(stats.maxHp, char.currentHp),
      maxHp: stats.maxHp,
      mp: Math.min(stats.maxMp, char.currentMp),
      maxMp: stats.maxMp,
      attackBonus: stats.attackBonus,
      magicBonus: stats.magicBonus,
      ac: stats.ac,
      magicDefense: stats.magicDefense,
      moveRange: stats.moveRange,
      defendMpRegen: stats.defendMpRegen,
      isDefending: false,
      isDowned: char.currentHp <= 0,
      luckyUsedThisCombat: false,
      relentlessUsedInDungeon: char.relentlessUsedInDungeon,
      buffs: [],
      damageDice: stats.weaponDamageDice,
      damageKind: stats.weaponDamageKind,
      attackRange: stats.weaponRange,
    };

    combat.units[unitId] = unit;
    room.heroPositions[char.id] = { x: spawn.x, y: spawn.y };

    let insertIdx = combat.initiativeOrder.findIndex((id) => {
      const other = combat.units[id];
      if (!other) return false;
      if (unit.initiative !== other.initiative) return unit.initiative > other.initiative;
      if (other.kind !== 'hero') return true;
      return unit.id.localeCompare(other.id) < 0;
    });
    if (insertIdx === -1) insertIdx = combat.initiativeOrder.length;
    combat.initiativeOrder.splice(insertIdx, 0, unitId);
    if (insertIdx <= combat.activeTurnIndex) {
      combat.activeTurnIndex += 1;
    }

    this.deps.emitter.appendLog(room, {
      kind: 'combat',
      speaker: char.name,
      text: `Joins the battle (Initiative ${unit.initiative})!`,
    });
    this.deps.emitter.emitCombatState(room);
  }

  /** Removes a kicked hero from active combat, advancing the turn cleanly if needed. */
  async removeHeroUnit(room: ActiveRoom, charId: string): Promise<void> {
    const combat = room.combat;
    if (!combat) return;
    const unitId = `hero:${charId}`;
    if (!combat.units[unitId]) return;

    const removedIdx = combat.initiativeOrder.indexOf(unitId);
    const wasActive = combat.activeUnitId === unitId;

    delete combat.units[unitId];
    for (const u of Object.values(combat.units)) {
      if (u.tauntedByUnitId === unitId) {
        u.tauntedByUnitId = undefined;
      }
    }
    if (removedIdx >= 0) {
      combat.initiativeOrder.splice(removedIdx, 1);
    }

    if (this.checkWipe(room)) {
      await this.handleWipe(room);
      return;
    }

    if (wasActive) {
      combat.activeTurnIndex = removedIdx - 1;
      await this.advanceTurn(room, { skipRoundIncrementOnZero: removedIdx === 0 });
      return;
    }

    if (removedIdx >= 0 && removedIdx < combat.activeTurnIndex) {
      combat.activeTurnIndex -= 1;
    }
    this.deps.emitter.emitCombatState(room);
  }
}
