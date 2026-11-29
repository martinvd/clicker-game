import { BREEDS, type DogBreed } from '../config/breeds';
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
export function deriveStats(levels: UpgradeLevels, boxes = 0): ArmyStats {
  const zoom = zoomFactor(levels.zoomies);
  // Moving boxes from earlier houses multiply on top of everything bought in this one.
  const moved = boxMultiplier(boxes);
  return {
    kennels: 1 + levels.kennel,
    dogsPerRelease: 1 + levels.litter,
    releaseCooldownMs: breedingCooldownMs(levels.breeding),
    maxDogs: MAX_DOGS,
    boneMultiplier: (1 + 0.25 * levels.hoarder) * moved,
    breed: BREEDS[levels.breed],
    mods: {
      damage: (1 + 0.3 * levels.food) * moved,
      hp: (1 + 0.35 * levels.fur) * moved,
      speed: zoom,
      attackSpeed: Math.sqrt(zoom),
      critChance: critChance(levels.teeth),
      critMultiplier: critMultiplier(levels.teeth, levels.collar),
    },
    extra: {
      twinChance: twinChance(levels.twins),
      vetChance: vetChance(levels.vet),
      kennelLife: carpenterLife(levels.carpenter),
      repairCost: carpenterDiscount(levels.carpenter),
      rageGain: musicRage(levels.music),
      soreDamage: schoolDamage(levels.school),
      soreWindowMs: schoolWindowMs(levels.school),
      soreRate: binocularRate(levels.binoculars),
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
