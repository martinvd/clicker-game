import { applyEncounter, encounterOf } from './encounters';

/**
 * The bad neighbor. Every time he is evicted a tougher, angrier version stands up.
 * Stats scale geometrically with his level; his look escalates through `NeighborLook`.
 */
export type ProjectileKind = 'slipper' | 'gnome' | 'can' | 'brick' | 'fireball';

export interface NeighborStats {
  level: number;
  name: string;
  maxHp: number;
  throwDamage: number;
  throwIntervalMs: number;
  throwsPerVolley: number;
  slamDamage: number;
  /** Kick (schoppen): his close-range answer instead of a throw, on the same timer. */
  kickDamage: number;
  /** How many of the dogs right in front of him one kick sends flying. */
  kickTargets: number;
  slamIntervalMs: number;
  projectile: ProjectileKind;
  /** Damage of one thrown projectile. Bricks hit much harder than the other junk. */
  projectileDamage: number;
  /** Chance that he follows a throw up quickly (after half the usual interval). */
  quickThrowChance: number;
  /** Bones paid out when he is evicted. */
  bounty: number;
  /** Rage gained per fraction of max HP lost (2.5 = full after losing 40% HP). */
  rageFromDamage: number;
  /** How long a rage outburst lasts. */
  rageDurationMs: number;
  /** Time between flailing swings while raging. */
  rageSwingIntervalMs: number;
  rageSwingDamage: number;
  /** Roar (brul): dogs near him are dazed and stand still for a moment. */
  roarIntervalMs: number;
  roarStunMs: number;
  roarRadius: number;
  /** Fire hose (brandslang): a sweeping jet that sprays the dogs it hits backwards. */
  hoseIntervalMs: number;
  hoseDurationMs: number;
  hoseDps: number;
  hosePushSpeed: number;
  /** Half the opening angle of the spray cone, in radians. */
  hoseConeHalfAngle: number;
  hoseRange: number;
  /** His wife throws a first-aid kit from the window once he is hurt; he catches it and heals at once. */
  wifeIntervalMs: number;
  wifeHealFrac: number;
  /** Fraction of max HP below which she starts helping. */
  wifeHpThreshold: number;
  /** Barbecue: he eats a sausage to heal. */
  bbqIntervalMs: number;
  bbqHealFrac: number;
  bbqHpThreshold: number;
  /** Pizza delivery: a courier brings a pizza, he eats it slice by slice. Dogs can steal slices. */
  pizzaIntervalMs: number;
  pizzaHpThreshold: number;
  pizzaSlices: number;
  pizzaSliceHealFrac: number;
  /** Pause between two slices. */
  pizzaEatIntervalMs: number;
  /** How long a dog takes to eat a stolen slice. */
  pizzaMunchMs: number;
  /** Baseball bat: fetched from the shed, used for a number of melee attacks, then put back. */
  batIntervalMs: number;
  batAttacks: number;
  batAttackIntervalMs: number;
  /** Reach of the bat in front of him, before his size scale. */
  batReach: number;
  batSwingDamage: number;
  batSlamDamage: number;
  batWhirlDamage: number;
  /** Chance per bat attack that a nearby dog snatches the bat. */
  batStealChance: number;
  /** Rage (woede) he gains when a dog runs off with his bat. */
  batStealRage: number;
  /** Chance that a cat bolts out of the shed when he opens it to fetch a weapon. The dogs all go after it. */
  shedCatChance: number;
  /** The cat's health, as a fraction of his max HP. */
  shedCatHpFrac: number;
  scale: number;
}

export interface NeighborLook {
  /** 0 grumpy .. 1 completely unhinged. Drives skin, eyes, mouth and shaking. */
  rage: number;
  outfit: 0 | 1 | 2 | 3 | 4 | 5;
  skin: string;
  hair: string;
  hairStyle: 'combover' | 'messy' | 'spikes' | 'mohawk';
  stubble: number;
  glowingEyes: boolean;
  veins: boolean;
}

const TITLES = [
  'Chagrijnige', 'Kleinzielige', 'Nieuwsgierige', 'Woedende', 'Doorgedraaide', 'Wilde', 'Dolle', 'Kokende', 'Apocalyptische', 'Duistere', 'Kosmische',
];
const NAMES = ['Gerrit', 'Henk', 'Kees', 'Ruud', 'Dirk', 'Wim', 'Bertus', 'Klaas', 'Harry', 'Vlad'];
const PROJECTILES: ProjectileKind[] = ['slipper', 'gnome', 'can', 'brick', 'fireball'];

export const neighborOutfit = (level: number) => Math.min(5, Math.floor((level - 1) / 3)) as NeighborLook['outfit'];

/** This level's neighbor, with his boss or trait applied. */
export function neighborStats(level: number): NeighborStats {
  return applyEncounter(baseNeighborStats(level), encounterOf(level));
}

function baseNeighborStats(level: number): NeighborStats {
  const n = level - 1;
  const maxHp = Math.round(270 * Math.pow(1.72, n));
  const throwDamage = Math.round(9 * Math.pow(1.42, n));
  const projectile = PROJECTILES[Math.min(PROJECTILES.length - 1, Math.floor(n / 3))];
  const brick = projectile === 'brick';
  return {
    level,
    name: `${TITLES[Math.min(TITLES.length - 1, Math.floor(n / 2))]} ${NAMES[n % NAMES.length]}`,
    maxHp,
    throwDamage,
    throwIntervalMs: Math.max(650, 2300 - 70 * n),
    throwsPerVolley: 1 + Math.floor(n / 4),
    slamDamage: throwDamage * 2,
    kickDamage: Math.round((brick ? throwDamage * 2.5 : throwDamage) * 1.3),
    kickTargets: 1 + Math.floor(n / 4),
    slamIntervalMs: Math.max(3800, 9000 - 300 * n),
    projectile,
    projectileDamage: brick ? Math.round(throwDamage * 2.5) : throwDamage,
    quickThrowChance: brick ? 0.35 : 0,
    bounty: Math.round(maxHp * 0.35),
    rageFromDamage: 2.5,
    rageDurationMs: Math.min(6500, 4000 + 200 * n),
    rageSwingIntervalMs: Math.max(240, 420 - 15 * n),
    rageSwingDamage: Math.round(throwDamage * 1.2),
    roarIntervalMs: Math.max(7000, 14000 - 400 * n),
    roarStunMs: Math.min(3000, 1500 + 100 * n),
    roarRadius: Math.min(560, 420 + 8 * n),
    hoseIntervalMs: Math.max(8000, 16000 - 400 * n),
    hoseDurationMs: Math.min(3600, 2200 + 80 * n),
    hoseDps: throwDamage * 1.5,
    hosePushSpeed: Math.min(1300, 1000 + 20 * n),
    hoseConeHalfAngle: Math.min(0.3, 0.2 + 0.005 * n),
    hoseRange: 780,
    wifeIntervalMs: Math.max(5000, 11000 - 600 * n),
    wifeHealFrac: Math.min(0.32, 0.18 + 0.008 * n),
    wifeHpThreshold: 0.8,
    bbqIntervalMs: Math.max(7000, 17000 - 800 * n),
    bbqHealFrac: Math.min(0.4, 0.2 + 0.012 * n),
    bbqHpThreshold: 0.85,
    pizzaIntervalMs: Math.max(15000, 28000 - 800 * n),
    pizzaHpThreshold: 0.8,
    pizzaSlices: 6,
    pizzaSliceHealFrac: Math.min(0.14, 0.07 + 0.005 * n),
    pizzaEatIntervalMs: Math.max(2500, 4500 - 100 * n),
    pizzaMunchMs: 2400,
    batIntervalMs: Math.max(22000, 34000 - 600 * n),
    batAttacks: 4 + Math.floor(n / 3),
    batAttackIntervalMs: Math.max(700, 1300 - 30 * n),
    batReach: 330,
    batSwingDamage: Math.round(throwDamage * 3),
    batSlamDamage: Math.round(throwDamage * 4),
    batWhirlDamage: Math.round(throwDamage * 1.2),
    batStealChance: 0.12,
    batStealRage: 0.35,
    shedCatChance: 0.4,
    shedCatHpFrac: 0.2,
    scale: Math.min(1.35, 0.92 + 0.025 * n),
  };
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
function mixHex(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (shift: number) => Math.round(lerp((pa >> shift) & 255, (pb >> shift) & 255, t));
  return `#${((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, '0')}`;
}

export function neighborLook(level: number): NeighborLook {
  const rage = 1 - Math.pow(0.86, level - 1);
  const outfit = neighborOutfit(level);
  const hairStyles: NeighborLook['hairStyle'][] = ['combover', 'messy', 'spikes', 'mohawk', 'mohawk', 'spikes'];
  return {
    rage,
    outfit,
    skin: mixHex('#f2c4a0', outfit >= 5 ? '#d9503c' : '#e0705a', Math.min(1, rage * 1.1)),
    hair: outfit >= 5 ? '#8c8c8c' : mixHex('#6b5a4a', '#2a1f1a', rage),
    hairStyle: hairStyles[outfit],
    stubble: Math.min(1, rage * 1.4),
    glowingEyes: outfit === 3 || outfit === 4,
    veins: rage > 0.35,
  };
}
