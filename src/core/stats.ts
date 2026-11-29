import { BREEDS, type DogBreed } from '../config/breeds';
import { NO_BONUSES, type CardBonuses } from '../config/cards';
import { boxMultiplier } from '../config/moving';
import { binocularRate, carpenterDiscount, carpenterLife, critMultiplier, musicRage, schoolDamage, schoolWindowMs, twinChance, vetChance, zoomFactor } from '../config/upgrades';
import { breedingCooldownMs, critChance, frenzyDurationMs, frenzyIntervalMs, type UpgradeId } from '../config/upgrades';

export type UpgradeLevels = Record<UpgradeId, number>;

/**
 * Multipliers from upgrades. They apply live to every dog on the field, whatever breed it was born as,
 * so buying Special Food makes the current pack bite harder immediately.
 */
export interface DogModifiers {
  damage: number;
  hp: number;
  speed: number;
  attackSpeed: number;
  critChance: number;
  critMultiplier: number;
}

export interface ArmyStats {
  kennels: number;
  dogsPerRelease: number;
  releaseCooldownMs: number;
  maxDogs: number;
  boneMultiplier: number;
  /** Extra on the bounty for evicting a neighbor (from cards). */
  bountyMultiplier: number;
  /** Chance per release for each kennel to send one extra dog (from cards). */
  extraDogChance: number;
  /** The breed new dogs are born as. */
  breed: DogBreed;
  mods: DogModifiers;
  /** The second page of the shop. */
  extra: {
    twinChance: number;
    vetChance: number;
    kennelLife: number;
    repairCost: number;
    rageGain: number;
    soreDamage: number;
    soreWindowMs: number;
    soreRate: number;
  };
  frenzy: { unlocked: boolean; intervalMs: number; durationMs: number; attackSpeed: number; damage: number; speed: number };
}

export const MAX_DOGS = 70;

/** Everything the battle needs, derived from upgrade levels. Pure, so it is easy to reason about. */
export function deriveStats(levels: UpgradeLevels, boxes = 0, cards: CardBonuses = NO_BONUSES): ArmyStats {
  // Cards from this house add a little on top of each stat.
  const zoom = zoomFactor(levels.zoomies) * (1 + cards.speed);
  // Moving boxes from earlier houses multiply on top of everything bought in this one.
  const moved = boxMultiplier(boxes);
  return {
    kennels: 1 + levels.kennel,
    dogsPerRelease: 1 + levels.litter,
    releaseCooldownMs: Math.max(200, breedingCooldownMs(levels.breeding) * (1 - cards.cooldown)),
    maxDogs: MAX_DOGS,
    boneMultiplier: (1 + 0.25 * levels.hoarder) * moved * (1 + cards.bones),
    bountyMultiplier: 1 + cards.bounty,
    extraDogChance: Math.min(0.9, cards.extraDog),
    breed: BREEDS[levels.breed],
    mods: {
      damage: (1 + 0.3 * levels.food) * moved * (1 + cards.damage),
      hp: (1 + 0.35 * levels.fur) * moved * (1 + cards.hp),
      speed: zoom,
      attackSpeed: Math.sqrt(zoom),
      critChance: Math.min(0.9, critChance(levels.teeth) + cards.critChance),
      critMultiplier: critMultiplier(levels.teeth, levels.collar) * (1 + cards.critMultiplier),
    },
    extra: {
      twinChance: twinChance(levels.twins),
      vetChance: Math.min(0.7, vetChance(levels.vet) + cards.vetChance),
      kennelLife: carpenterLife(levels.carpenter) * (1 + cards.kennelLife),
      repairCost: carpenterDiscount(levels.carpenter),
      rageGain: musicRage(levels.music) * (1 - cards.calm),
      soreDamage: schoolDamage(levels.school),
      soreWindowMs: schoolWindowMs(levels.school),
      soreRate: binocularRate(levels.binoculars) * (1 + cards.soreRate),
    },
    frenzy: {
      unlocked: levels.frenzy > 0,
      intervalMs: frenzyIntervalMs(levels.frenzy),
      durationMs: frenzyDurationMs(levels.frenzy),
      attackSpeed: 2,
      damage: 1.5,
      speed: 1.5,
    },
  };
}
