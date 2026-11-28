/**
 * Dog breeds. Upgrading the breed swaps every new dog for a stronger, fiercer one.
 * `look` drives the procedural art in art/dogArt.ts.
 */
export interface DogLook {
  fur: string;
  furDark: string;
  belly: string;
  eye: string;
  /** Eye glow colour, or null for normal eyes. */
  eyeGlow: string | null;
  ears: 'floppy' | 'pointy' | 'rose' | 'horns';
  snout: number; // 0 short .. 1 long
  bulk: number; // 0 lean .. 1 stocky
  brows: number; // 0 happy .. 1 furious
  teeth: number; // 0 none .. 1 big fangs
  collar: 'none' | 'red' | 'spiked' | 'armor';
  scars: boolean;
  markings: 'none' | 'spots' | 'tan' | 'stripes' | 'flames';
  tail: 'curly' | 'wag' | 'stub' | 'spiked';
}

export interface DogBreed {
  tier: number;
  name: string;
  hp: number;
  damage: number;
  attackIntervalMs: number;
  speed: number;
  scale: number;
  /** Trail particles while running, for the top tiers. */
  trail: 'none' | 'dust' | 'embers';
  look: DogLook;
}

export const BREEDS: readonly DogBreed[] = [
  {
    tier: 0, name: 'Pluizige Pup', hp: 30, damage: 4, attackIntervalMs: 900, speed: 150, scale: 0.72, trail: 'none',
    look: { fur: '#f3d9a8', furDark: '#d6b07a', belly: '#fff3dc', eye: '#2b1d12', eyeGlow: null, ears: 'floppy',
      snout: 0.15, bulk: 0.2, brows: 0, teeth: 0, collar: 'red', scars: false, markings: 'spots', tail: 'curly' },
  },
  {
    tier: 1, name: 'Felle Terriër', hp: 75, damage: 10, attackIntervalMs: 800, speed: 175, scale: 0.8, trail: 'none',
    look: { fur: '#c98a4b', furDark: '#8a5a2b', belly: '#f1d3a6', eye: '#1c120a', eyeGlow: null, ears: 'rose',
      snout: 0.45, bulk: 0.3, brows: 0.35, teeth: 0.15, collar: 'red', scars: false, markings: 'tan', tail: 'wag' },
  },
  {
    tier: 2, name: 'Bonkige Bulldog', hp: 190, damage: 24, attackIntervalMs: 850, speed: 145, scale: 0.92, trail: 'dust',
    look: { fur: '#e7e2da', furDark: '#9b8f80', belly: '#ffffff', eye: '#1a1a1a', eyeGlow: null, ears: 'rose',
      snout: 0.05, bulk: 1, brows: 0.6, teeth: 0.45, collar: 'spiked', scars: false, markings: 'spots', tail: 'stub' },
  },
  {
    tier: 3, name: 'Dobermann Handhaver', hp: 420, damage: 60, attackIntervalMs: 650, speed: 215, scale: 1, trail: 'dust',
    look: { fur: '#2a2124', furDark: '#151012', belly: '#b9682c', eye: '#ffcf3a', eyeGlow: '#ffb400', ears: 'pointy',
      snout: 0.85, bulk: 0.45, brows: 0.85, teeth: 0.7, collar: 'spiked', scars: true, markings: 'tan', tail: 'stub' },
  },
  {
    tier: 4, name: 'Rottweiler Krijgsheer', hp: 1000, damage: 150, attackIntervalMs: 700, speed: 180, scale: 1.12, trail: 'dust',
    look: { fur: '#1d1a1c', furDark: '#0c0a0b', belly: '#a0521e', eye: '#ff4a2a', eyeGlow: '#ff2a00', ears: 'rose',
      snout: 0.55, bulk: 0.95, brows: 1, teeth: 0.9, collar: 'armor', scars: true, markings: 'tan', tail: 'spiked' },
  },
  {
    tier: 5, name: 'Hellehond', hp: 2600, damage: 400, attackIntervalMs: 560, speed: 235, scale: 1.2, trail: 'embers',
    look: { fur: '#241015', furDark: '#0a0306', belly: '#ff5a1a', eye: '#fff2a0', eyeGlow: '#ff6a00', ears: 'horns',
      snout: 0.7, bulk: 0.8, brows: 1, teeth: 1, collar: 'armor', scars: true, markings: 'flames', tail: 'spiked' },
  },
];

export const MAX_BREED_TIER = BREEDS.length - 1;
