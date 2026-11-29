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
  | 'breed'
  | 'collar'
  | 'twins'
  | 'vet'
  | 'carpenter'
  | 'music'
  | 'school'
  | 'binoculars';

export interface UpgradeDef {
  id: UpgradeId;
  name: string;
  /** Short flavour line under the name. */
  blurb: string;
  /** Accent colour for the card and its purchase burst. */
  color: number;
  maxLevel: number;
  /** Which page of the shop the card is on (0 the first, 1 the second). */
  page?: 0 | 1;
  cost(level: number): number;
  /** What the next level does, shown on the card. */
  effect(level: number): string;
}

const geometric = (base: number, growth: number) => (level: number) => Math.round(base * Math.pow(growth, level));
const pct = (n: number) => `${Math.round(n * 100)}%`;
/** Seconds with a Dutch decimal comma: 3,6s. */
const secs = (ms: number, digits = 1) => `${(ms / 1000).toFixed(digits).replace('.', ',')}s`;

/** Kennel cooldown, kept here so the card text and the stats agree. */
export const breedingCooldownMs = (level: number) => Math.max(250, 3600 * Math.pow(0.9, level));
export const frenzyIntervalMs = (level: number) => Math.max(6_000, 32_000 - 2_000 * (level - 1));
export const frenzyDurationMs = (level: number) => Math.min(12_000, 4_000 + 600 * (level - 1));
export const critChance = (level: number) => Math.min(0.85, 0.05 + 0.04 * level);
/** How hard a crit hits, from Voltreffers and the Golden Collar. */
export const critMultiplier = (teeth: number, collar: number) => 2.5 + 0.12 * teeth + 0.4 * collar;
/** Dog speed: the first 15 levels count fully, after that each level adds half. */
export const zoomFactor = (level: number) => 1 + 0.12 * Math.min(15, level) + 0.06 * Math.max(0, level - 15);
export const twinChance = (level: number) => Math.min(0.9, 0.06 * level);
export const vetChance = (level: number) => Math.min(0.6, 0.05 * level);
/** Kennels last this much longer and repairs cost this much less. */
export const carpenterLife = (level: number) => 1 + 0.25 * level;
export const carpenterDiscount = (level: number) => Math.pow(0.88, level);
/** How fast the neighbor's rage fills, as a factor. */
export const musicRage = (level: number) => Math.pow(0.9, level);
export const schoolDamage = (level: number) => 1 + 0.25 * level;
export const schoolWindowMs = (level: number) => 80 * level;
export const binocularRate = (level: number) => 1 + 0.12 * level;
const times = (n: number) => `x${n.toFixed(2).replace('.', ',').replace(/,?0+$/, '')}`;

const BREED_COSTS = [1_500, 30_000, 600_000, 12_000_000, 250_000_000];

export const UPGRADES: readonly UpgradeDef[] = [
  {
    id: 'kennel', name: 'Nieuw Hok', blurb: 'Nog een hondenhok in de tuin', color: 0xffb347, maxLevel: 4,
    cost: geometric(150, 7),
    effect: (l) => `${l + 1} → ${l + 2} hokken`,
  },
  {
    id: 'litter', name: 'Grotere Nestjes', blurb: 'Meer honden per keer', color: 0x7ee081, maxLevel: 14,
    cost: geometric(220, 3.1),
    effect: (l) => `${l + 1} → ${l + 2} honden per keer`,
  },
  {
    id: 'breeding', name: 'Snellere Hokken', blurb: 'Hokken sturen sneller honden', color: 0x5cc8ff, maxLevel: 25,
    cost: geometric(45, 1.62),
    effect: (l) => `${secs(breedingCooldownMs(l), breedingCooldownMs(l + 1) < 1000 ? 2 : 1)} → ${secs(breedingCooldownMs(l + 1), breedingCooldownMs(l + 1) < 1000 ? 2 : 1)} wachttijd`,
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
    id: 'teeth', name: 'Voltreffers', blurb: 'Keiharde voltreffers', color: 0xffe066, maxLevel: 28,
    cost: geometric(140, 1.85),
    effect: (l) =>
      critChance(l + 1) > critChance(l)
        ? `${pct(critChance(l))} → ${pct(critChance(l + 1))} kans op voltreffer`
        : `Voltreffer ${times(critMultiplier(l, 0))} → ${times(critMultiplier(l + 1, 0))} schade`,
  },
  {
    id: 'zoomies', name: 'Snellere Honden', blurb: 'Sneller rennen, sneller bijten', color: 0x4dd6c4, maxLevel: 30,
    cost: geometric(80, 1.72),
    effect: (l) => `+${pct(zoomFactor(l) - 1)} → +${pct(zoomFactor(l + 1) - 1)} snelheid`,
  },
  {
    id: 'frenzy', name: 'Razernij', blurb: 'Af en toe gaat de roedel helemaal los', color: 0xff3d6e, maxLevel: 24,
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
  // ---------- second page ----------
  {
    id: 'collar', name: 'Gouden Halsband', blurb: 'Voltreffers die je in de straat hoort', color: 0xffc23d, maxLevel: 25, page: 1,
    cost: geometric(350, 1.9),
    effect: (l) => `+${l * 40}% → +${(l + 1) * 40}% voltrefferschade`,
  },
  {
    id: 'twins', name: 'Tweelingen', blurb: 'Soms komen er dubbel zoveel', color: 0x9be36d, maxLevel: 15, page: 1,
    cost: geometric(600, 2.05),
    effect: (l) => `${pct(twinChance(l))} → ${pct(twinChance(l + 1))} kans op een dubbel nest`,
  },
  {
    id: 'vet', name: 'Dierenarts', blurb: 'Taaie honden staan weer op', color: 0x7ad7ff, maxLevel: 12, page: 1,
    cost: geometric(450, 2),
    effect: (l) => `${pct(vetChance(l))} → ${pct(vetChance(l + 1))} kans om een klap te overleven`,
  },
  {
    id: 'carpenter', name: 'Timmerman', blurb: 'Hokken van eikenhout', color: 0xd38b4a, maxLevel: 10, page: 1,
    cost: geometric(120, 2.1),
    effect: (l) => `Hokken +${pct(carpenterLife(l) - 1)} → +${pct(carpenterLife(l + 1) - 1)} langer heel, opknappen goedkoper`,
  },
  {
    id: 'music', name: 'Rustige Muziek', blurb: 'Klassiek uit de tuinspeaker', color: 0xb69cff, maxLevel: 12, page: 1,
    cost: geometric(300, 1.95),
    effect: (l) => `Woede ${pct(1 - musicRage(l))} → ${pct(1 - musicRage(l + 1))} trager`,
  },
  {
    id: 'school', name: 'Hondenschool', blurb: 'Weten precies waar het pijn doet', color: 0xff7a7a, maxLevel: 20, page: 1,
    cost: geometric(200, 1.8),
    effect: (l) => `Zere plekken +${pct(schoolDamage(l) - 1)} → +${pct(schoolDamage(l + 1) - 1)} schade`,
  },
  {
    id: 'binoculars', name: 'Verrekijker', blurb: 'Zie zijn zwakke plekken eerder', color: 0x5ce1e6, maxLevel: 12, page: 1,
    cost: geometric(180, 1.85),
    effect: (l) => `Zere plekken +${pct(binocularRate(l) - 1)} → +${pct(binocularRate(l + 1) - 1)} vaker`,
  },
];

export const UPGRADE_BY_ID = Object.fromEntries(UPGRADES.map((u) => [u.id, u])) as Record<UpgradeId, UpgradeDef>;
