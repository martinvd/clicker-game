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
  'Grumpy', 'Petty', 'Nosy', 'Furious', 'Unhinged', 'Feral', 'Rabid', 'Volcanic', 'Apocalyptic', 'Eldritch', 'Cosmic',
];
const NAMES = ['Gary', 'Doug', 'Karl', 'Randy', 'Derek', 'Steve', 'Bruce', 'Clive', 'Norman', 'Vlad'];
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
