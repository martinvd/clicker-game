import type { NeighborStats } from './neighbor';

/**
 * What makes one neighbor different from the next, beyond his level.
 *  - From level 10, every 5th neighbor is an end boss (eindbaas): much tougher, a big bounty, a time limit
 *    and one or two tricks the player has to answer by clicking.
 *  - From level 12, most other neighbors get a trait (eigenschap) that changes how the fight goes.
 * Both are fixed per level, so a reload gives you the same neighbor back.
 */

export type BossTrick = 'lid' | 'gnomes';

export interface BossDef {
  tricks: readonly BossTrick[];
  /** How long you have to evict him before he is fit again. */
  timeLimitMs: number;
}

export type TraitId = 'grumpy' | 'coat' | 'party' | 'rooster' | 'sleepy' | 'ticklish';

export interface TraitDef {
  id: TraitId;
  name: string;
  /** One line on what it does, shown when he stands up. */
  blurb: string;
  color: number;
  apply(s: NeighborStats): void;
}

export interface Encounter {
  level: number;
  boss: BossDef | null;
  trait: TraitDef | null;
  /** Multiplier on how often sore spots show up on him. */
  soreSpotRate: number;
}

/** The first level with sore spots to click, so players learn them before the first boss. */
export const SORE_SPOTS_FROM = 3;
export const FIRST_BOSS_LEVEL = 10;
const TRAITS_FROM = 12;

export const isBossLevel = (level: number) => level >= FIRST_BOSS_LEVEL && level % 5 === 0;

const DAMAGE_KEYS = [
  'throwDamage', 'slamDamage', 'kickDamage', 'projectileDamage', 'rageSwingDamage', 'hoseDps', 'batSwingDamage', 'batSlamDamage', 'batWhirlDamage',
] as const;

export const TRAITS: readonly TraitDef[] = [
  {
    id: 'grumpy', name: 'Ochtendhumeur', blurb: 'Slaat 60% harder · +40% botten', color: 0xff6b3d,
    apply: (s) => {
      for (const k of DAMAGE_KEYS) s[k] = Math.round(s[k] * 1.6);
      s.bounty *= 1.4;
    },
  },
  {
    id: 'coat', name: 'Dikke Jas', blurb: '70% meer leven · +60% botten', color: 0x9b8cff,
    apply: (s) => {
      s.maxHp = Math.round(s.maxHp * 1.7);
      s.bounty *= 1.6;
      s.scale = Math.min(1.4, s.scale + 0.06);
    },
  },
  {
    id: 'party', name: 'Feestje', blurb: 'Eet en geneest vaker · +50% botten', color: 0xffd23f,
    apply: (s) => {
      s.wifeIntervalMs *= 0.6;
      s.bbqIntervalMs *= 0.6;
      s.pizzaIntervalMs *= 0.6;
      s.wifeHealFrac *= 1.25;
      s.bbqHealFrac *= 1.25;
      s.pizzaSliceHealFrac *= 1.25;
      s.bounty *= 1.5;
    },
  },
  {
    id: 'rooster', name: 'Haantje', blurb: 'Gooit en brult veel vaker · +40% botten', color: 0xff3d6e,
    apply: (s) => {
      s.throwIntervalMs *= 0.65;
      s.quickThrowChance = Math.min(0.8, s.quickThrowChance + 0.3);
      s.roarIntervalMs *= 0.7;
      s.hoseIntervalMs *= 0.75;
      s.bounty *= 1.4;
    },
  },
  {
    id: 'sleepy', name: 'Slaapkop', blurb: 'Nog niet wakker · minder leven, minder botten', color: 0x8ec5ff,
    apply: (s) => {
      s.maxHp = Math.round(s.maxHp * 0.75);
      s.throwIntervalMs *= 1.4;
      s.roarIntervalMs *= 1.4;
      s.bounty *= 0.8;
    },
  },
  {
    id: 'ticklish', name: 'Kietelig', blurb: 'Veel meer zere plekken · +20% botten', color: 0x6dff9a,
    apply: (s) => {
      s.bounty *= 1.2;
    },
  },
];

/** A small, stable hash so each level always rolls the same trait. */
function roll(level: number): number {
  let h = Math.imul(level ^ 0x9e3779b9, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export function encounterOf(level: number): Encounter {
  if (isBossLevel(level)) {
    // Bosses take turns with their trick; from level 30 they use both at once.
    const n = level / 5;
    const tricks: BossTrick[] = level >= 30 ? ['lid', 'gnomes'] : n % 2 === 0 ? ['lid'] : ['gnomes'];
    return { level, boss: { tricks, timeLimitMs: 150_000 }, trait: null, soreSpotRate: 1.6 };
  }
  let trait: TraitDef | null = null;
  if (level >= TRAITS_FROM) {
    const r = roll(level);
    // About one in five neighbors is just himself.
    if (r >= 0.2) trait = TRAITS[Math.floor(((r - 0.2) / 0.8) * TRAITS.length) % TRAITS.length];
  }
  return { level, boss: null, trait, soreSpotRate: trait?.id === 'ticklish' ? 2.2 : 1 };
}

/** Make the base stats into this level's neighbor: a boss, or one with a trait. */
export function applyEncounter(s: NeighborStats, e: Encounter): NeighborStats {
  if (e.boss) {
    s.maxHp = Math.round(s.maxHp * 2.6);
    s.bounty = s.bounty * 4;
    s.scale = Math.min(1.4, s.scale + 0.1);
    s.rageDurationMs += 1500;
  }
  e.trait?.apply(s);
  s.bounty = Math.round(s.bounty);
  return s;
}
