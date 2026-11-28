import { BREEDS, MAX_BREED_TIER } from './breeds';

export type UpgradeId =
  | 'kennel'
  | 'litter'
  | 'breeding'
  | 'food'
  | 'fur'
  | 'teeth'
  | 'zoomies'
  | 'frenzy'
  | 'hoarder'
  | 'breed';

export interface UpgradeDef {
  id: UpgradeId;
  name: string;
  /** Short flavour line under the name. */
  blurb: string;
  /** Accent colour for the card and its purchase burst. */
  color: number;
  maxLevel: number;
  cost(level: number): number;
  /** What the next level does, shown on the card. */
  effect(level: number): string;
}

const geometric = (base: number, growth: number) => (level: number) => Math.round(base * Math.pow(growth, level));
const pct = (n: number) => `${Math.round(n * 100)}%`;

/** Kennel cooldown, kept here so the card text and the stats agree. */
export const breedingCooldownMs = (level: number) => Math.max(500, 3600 * Math.pow(0.9, level));
export const frenzyIntervalMs = (level: number) => Math.max(10_000, 32_000 - 2_000 * (level - 1));
export const frenzyDurationMs = (level: number) => 4_000 + 600 * (level - 1);
export const critChance = (level: number) => Math.min(0.6, 0.05 + 0.04 * level);

const BREED_COSTS = [350, 4_000, 45_000, 500_000, 6_000_000];

export const UPGRADES: readonly UpgradeDef[] = [
  {
    id: 'kennel', name: 'New Kennel', blurb: 'Another dog house joins the yard', color: 0xffb347, maxLevel: 4,
    cost: geometric(150, 7),
    effect: (l) => `${l + 1} → ${l + 2} kennels`,
  },
  {
    id: 'litter', name: 'Bigger Litters', blurb: 'More dogs per release', color: 0x7ee081, maxLevel: 8,
    cost: geometric(220, 3.1),
    effect: (l) => `${l + 1} → ${l + 2} dogs per release`,
  },
  {
    id: 'breeding', name: 'Speed Breeding', blurb: 'Kennels release dogs faster', color: 0x5cc8ff, maxLevel: 18,
    cost: geometric(45, 1.62),
    effect: (l) => `${(breedingCooldownMs(l) / 1000).toFixed(1)}s → ${(breedingCooldownMs(l + 1) / 1000).toFixed(1)}s cooldown`,
  },
  {
    id: 'food', name: 'Special Food', blurb: 'Premium kibble. Harder bites.', color: 0xff6b6b, maxLevel: Infinity,
    cost: geometric(25, 1.48),
    effect: (l) => `+${pct(0.3 * l)} → +${pct(0.3 * (l + 1))} bite damage`,
  },
  {
    id: 'fur', name: 'Thick Fur', blurb: 'Dogs shrug off flying slippers', color: 0xc39bff, maxLevel: Infinity,
    cost: geometric(30, 1.5),
    effect: (l) => `+${pct(0.35 * l)} → +${pct(0.35 * (l + 1))} dog health`,
  },
  {
    id: 'teeth', name: 'Razor Teeth', blurb: 'Critical chomps', color: 0xffe066, maxLevel: 14,
    cost: geometric(140, 1.85),
    effect: (l) => `${pct(critChance(l))} → ${pct(critChance(l + 1))} crit chance`,
  },
  {
    id: 'zoomies', name: 'Zoomies', blurb: 'Run faster, bite faster', color: 0x4dd6c4, maxLevel: 15,
    cost: geometric(80, 1.72),
    effect: (l) => `+${pct(0.12 * l)} → +${pct(0.12 * (l + 1))} speed`,
  },
  {
    id: 'frenzy', name: 'Frenzy', blurb: 'Every pack goes berserk now and then', color: 0xff3d6e, maxLevel: 12,
    cost: geometric(400, 2.05),
    effect: (l) =>
      l === 0
        ? 'Unlock: 2x bite speed bursts'
        : `${(frenzyDurationMs(l) / 1000).toFixed(1)}s every ${Math.round(frenzyIntervalMs(l) / 1000)}s → ${(frenzyDurationMs(l + 1) / 1000).toFixed(1)}s every ${Math.round(frenzyIntervalMs(l + 1) / 1000)}s`,
  },
  {
    id: 'hoarder', name: 'Bone Hoarder', blurb: 'Dig up extra loot', color: 0xf4e3c1, maxLevel: Infinity,
    cost: geometric(260, 1.9),
    effect: (l) => `+${pct(0.25 * l)} → +${pct(0.25 * (l + 1))} bones`,
  },
  {
    id: 'breed', name: 'Better Breed', blurb: 'Raise a fiercer kind of dog', color: 0xff8c1a, maxLevel: MAX_BREED_TIER,
    cost: (l) => BREED_COSTS[Math.min(l, BREED_COSTS.length - 1)],
    effect: (l) => `${BREEDS[l].name} → ${BREEDS[Math.min(l + 1, MAX_BREED_TIER)].name}`,
  },
];

export const UPGRADE_BY_ID = Object.fromEntries(UPGRADES.map((u) => [u.id, u])) as Record<UpgradeId, UpgradeDef>;
