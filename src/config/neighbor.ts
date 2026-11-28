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
  slamIntervalMs: number;
  projectile: ProjectileKind;
  /** Bones paid out when he is evicted. */
  bounty: number;
  /** Rage gained per fraction of max HP lost (2.5 = full after losing 40% HP). */
  rageFromDamage: number;
  /** Rage gained per second just from being annoyed. */
  ragePerSecond: number;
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
  /** Sprinkler (sproeier): a wide, short fan of water from his hand. No damage, only pushes dogs back. */
  sprinklerIntervalMs: number;
  sprinklerDurationMs: number;
  sprinklerRange: number;
  /** Half the opening angle of the fan, in radians. */
  sprinklerFanHalfAngle: number;
  sprinklerPushSpeed: number;
  /** His wife throws a first-aid kit from the window once he is hurt. Dogs can snatch it. */
  wifeIntervalMs: number;
  wifeHealFrac: number;
  /** Fraction of max HP below which she starts helping. */
  wifeHpThreshold: number;
  /** Barbecue: he eats a sausage to heal and lobs another onto the lawn to lure dogs away. */
  bbqIntervalMs: number;
  bbqHealFrac: number;
  bbqHpThreshold: number;
  /** Share of the dogs that run after the lure sausage. */
  bbqLureShare: number;
  bbqMunchMs: number;
  scale: number;
}

export interface NeighborLook {
  /** 0 grumpy .. 1 completely unhinged. Drives skin, eyes, mouth and shaking. */
  rage: number;
  outfit: 0 | 1 | 2 | 3 | 4 | 5;
  skin: string;
  hair: string;
  hairStyle: 'combover' | 'messy' | 'spikes' | 'mohawk' | 'flames';
  stubble: number;
  glowingEyes: boolean;
  horns: boolean;
  veins: boolean;
}

const TITLES = [
  'Chagrijnige', 'Kleinzielige', 'Nieuwsgierige', 'Woedende', 'Doorgedraaide', 'Wilde', 'Dolle', 'Kokende', 'Apocalyptische', 'Duistere', 'Kosmische',
];
const NAMES = ['Gerrit', 'Henk', 'Kees', 'Ruud', 'Dirk', 'Wim', 'Bertus', 'Klaas', 'Harry', 'Vlad'];
const PROJECTILES: ProjectileKind[] = ['slipper', 'gnome', 'can', 'brick', 'fireball'];

export const neighborOutfit = (level: number) => Math.min(5, Math.floor((level - 1) / 3)) as NeighborLook['outfit'];

export function neighborStats(level: number): NeighborStats {
  const n = level - 1;
  const maxHp = Math.round(360 * Math.pow(1.52, n));
  const throwDamage = Math.round(9 * Math.pow(1.36, n));
  return {
    level,
    name: `${TITLES[Math.min(TITLES.length - 1, Math.floor(n / 2))]} ${NAMES[n % NAMES.length]}`,
    maxHp,
    throwDamage,
    throwIntervalMs: Math.max(650, 2300 - 70 * n),
    throwsPerVolley: 1 + Math.floor(n / 4),
    slamDamage: throwDamage * 2,
    slamIntervalMs: Math.max(3800, 9000 - 300 * n),
    projectile: PROJECTILES[Math.min(PROJECTILES.length - 1, Math.floor(n / 3))],
    bounty: Math.round(maxHp * 0.6),
    rageFromDamage: 2.5,
    ragePerSecond: 1 / 30,
    rageDurationMs: Math.min(6500, 4000 + 200 * n),
    rageSwingIntervalMs: Math.max(240, 420 - 15 * n),
    rageSwingDamage: Math.round(throwDamage * 1.2),
    roarIntervalMs: Math.max(7000, 14000 - 400 * n),
    roarStunMs: Math.min(3000, 1500 + 100 * n),
    roarRadius: Math.min(560, 420 + 8 * n),
    hoseIntervalMs: Math.max(8000, 16000 - 400 * n),
    hoseDurationMs: Math.min(3600, 2200 + 80 * n),
    hoseDps: throwDamage * 1.5,
    hosePushSpeed: Math.min(380, 240 + 8 * n),
    hoseConeHalfAngle: Math.min(0.3, 0.2 + 0.005 * n),
    hoseRange: 780,
    sprinklerIntervalMs: Math.max(9000, 18000 - 400 * n),
    sprinklerDurationMs: Math.min(4500, 2600 + 80 * n),
    sprinklerRange: Math.min(560, 440 + 6 * n),
    sprinklerFanHalfAngle: 0.55,
    sprinklerPushSpeed: Math.min(460, 340 + 6 * n),
    wifeIntervalMs: Math.max(13000, 22000 - 500 * n),
    wifeHealFrac: Math.min(0.22, 0.12 + 0.005 * n),
    wifeHpThreshold: 0.75,
    bbqIntervalMs: Math.max(14000, 24000 - 500 * n),
    bbqHealFrac: Math.min(0.18, 0.08 + 0.005 * n),
    bbqHpThreshold: 0.85,
    bbqLureShare: Math.min(0.6, 0.35 + 0.015 * n),
    bbqMunchMs: Math.min(3500, 2000 + 80 * n),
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
  const hairStyles: NeighborLook['hairStyle'][] = ['combover', 'messy', 'spikes', 'mohawk', 'mohawk', 'flames'];
  return {
    rage,
    outfit,
    skin: mixHex('#f2c4a0', outfit >= 5 ? '#c0283a' : '#e0705a', Math.min(1, rage * 1.1)),
    hair: outfit >= 5 ? '#ff7a1a' : mixHex('#6b5a4a', '#2a1f1a', rage),
    hairStyle: hairStyles[outfit],
    stubble: Math.min(1, rage * 1.4),
    glowingEyes: outfit >= 3,
    horns: outfit >= 5,
    veins: rage > 0.35,
  };
}
