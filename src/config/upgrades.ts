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
/** Seconds with a Dutch decimal comma: 3,6s. */
const secs = (ms: number, digits = 1) => `${(ms / 1000).toFixed(digits).replace('.', ',')}s`;

/** Kennel cooldown, kept here so the card text and the stats agree. */
export const breedingCooldownMs = (level: number) => Math.max(500, 3600 * Math.pow(0.9, level));
export const frenzyIntervalMs = (level: number) => Math.max(10_000, 32_000 - 2_000 * (level - 1));
export const frenzyDurationMs = (level: number) => 4_000 + 600 * (level - 1);
export const critChance = (level: number) => Math.min(0.6, 0.05 + 0.04 * level);

const BREED_COSTS = [1_500, 30_000, 600_000, 12_000_000, 250_000_000];

export const UPGRADES: readonly UpgradeDef[] = [
  {
    id: 'kennel', name: 'Nieuw Hok', blurb: 'Nog een hondenhok in de tuin', color: 0xffb347, maxLevel: 4,
    cost: geometric(150, 7),
    effect: (l) => `${l + 1} → ${l + 2} hokken`,
  },
  {
    id: 'litter', name: 'Grotere Nestjes', blurb: 'Meer honden per keer', color: 0x7ee081, maxLevel: 8,
    cost: geometric(220, 3.1),
    effect: (l) => `${l + 1} → ${l + 2} honden per keer`,
  },
  {
    id: 'breeding', name: 'Snellere Hokken', blurb: 'Hokken sturen sneller honden', color: 0x5cc8ff, maxLevel: 18,
    cost: geometric(45, 1.62),
    effect: (l) => `${secs(breedingCooldownMs(l))} → ${secs(breedingCooldownMs(l + 1))} wachttijd`,
  },
  {
    id: 'food', name: 'Bijtkracht', blurb: 'Luxe brokken. Hardere beten.', color: 0xff6b6b, maxLevel: Infinity,
    cost: geometric(25, 1.56),
    effect: (l) => `+${pct(0.3 * l)} → +${pct(0.3 * (l + 1))} bijtschade`,
  },
  {
    id: 'fur', name: 'Meer Leven', blurb: 'Vliegende sloffen? Geen probleem.', color: 0xc39bff, maxLevel: Infinity,
    cost: geometric(30, 1.56),
    effect: (l) => `+${pct(0.35 * l)} → +${pct(0.35 * (l + 1))} hondenleven`,
  },
  {
    id: 'teeth', name: 'Voltreffers', blurb: 'Keiharde voltreffers', color: 0xffe066, maxLevel: 14,
    cost: geometric(140, 1.85),
    effect: (l) => `${pct(critChance(l))} → ${pct(critChance(l + 1))} kans op voltreffer`,
  },
  {
    id: 'zoomies', name: 'Snellere Honden', blurb: 'Sneller rennen, sneller bijten', color: 0x4dd6c4, maxLevel: 15,
    cost: geometric(80, 1.72),
    effect: (l) => `+${pct(0.12 * l)} → +${pct(0.12 * (l + 1))} snelheid`,
  },
  {
    id: 'frenzy', name: 'Razernij', blurb: 'Af en toe gaat de roedel helemaal los', color: 0xff3d6e, maxLevel: 12,
    cost: geometric(400, 2.05),
    effect: (l) =>
      l === 0
        ? 'Ontgrendel: 2x zo snel bijten'
        : `${secs(frenzyDurationMs(l))} elke ${secs(frenzyIntervalMs(l), 0)} → ${secs(frenzyDurationMs(l + 1))} elke ${secs(frenzyIntervalMs(l + 1), 0)}`,
  },
  {
    id: 'hoarder', name: 'Meer Botten', blurb: 'Graaf extra buit op', color: 0xf4e3c1, maxLevel: Infinity,
    cost: geometric(260, 2.1),
    effect: (l) => `+${pct(0.25 * l)} → +${pct(0.25 * (l + 1))} botten`,
  },
  {
    id: 'breed', name: 'Beter Ras', blurb: 'Fok een woester soort hond', color: 0xff8c1a, maxLevel: MAX_BREED_TIER,
    cost: (l) => BREED_COSTS[Math.min(l, BREED_COSTS.length - 1)],
    effect: (l) => `${BREEDS[l].name} → ${BREEDS[Math.min(l + 1, MAX_BREED_TIER)].name}`,
  },
];

export const UPGRADE_BY_ID = Object.fromEntries(UPGRADES.map((u) => [u.id, u])) as Record<UpgradeId, UpgradeDef>;
