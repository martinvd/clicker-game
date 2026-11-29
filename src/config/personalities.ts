/**
 * Every dog is born with a name and a character. Characters mostly change how a dog looks and
 * behaves (how it runs, what it does when there is nothing to bite), with only small, opposing
 * stat nudges, so a pack of mixed characters fights about as well as before.
 */
export type PersonalityId = 'bulldozer' | 'angsthaas' | 'snuffelaar' | 'speelvogel' | 'luilak';

export interface Personality {
  id: PersonalityId;
  /** Shown on the name tag. */
  label: string;
  /** How often this character is born, relative to the others. */
  weight: number;
  /** Running speed. */
  speed: number;
  /** How far hits knock the dog back. Heavy dogs barely budge, nervous ones leap away. */
  knockback: number;
  /** Max health. */
  hp: number;
  /** How likely, per second while running, the dog stops for a quick sniff of the lawn. */
  sniffOnTheWay: number;
  /** Tail wag size. */
  wag: number;
  /** Which idle things it likes to do, as relative weights. */
  idle: Partial<Record<IdleKind, number>>;
}

export type IdleKind = 'scratch' | 'sniff' | 'play' | 'nap' | 'shake';

export const PERSONALITIES: readonly Personality[] = [
  {
    id: 'bulldozer', label: 'bulldozer', weight: 1, speed: 0.92, knockback: 0.65, hp: 1.06, sniffOnTheWay: 0, wag: 0.8,
    idle: { scratch: 2, shake: 2, play: 1, sniff: 1 },
  },
  {
    id: 'angsthaas', label: 'angsthaas', weight: 1, speed: 1.1, knockback: 1.3, hp: 0.94, sniffOnTheWay: 0, wag: 0.6,
    idle: { shake: 1, sniff: 2, scratch: 2 },
  },
  {
    id: 'snuffelaar', label: 'snuffelaar', weight: 1, speed: 1.05, knockback: 1, hp: 1, sniffOnTheWay: 0.12, wag: 1,
    idle: { sniff: 5, scratch: 1, play: 1 },
  },
  {
    id: 'speelvogel', label: 'speelvogel', weight: 1, speed: 1.03, knockback: 1.05, hp: 0.98, sniffOnTheWay: 0, wag: 1.5,
    idle: { play: 5, sniff: 1, shake: 1 },
  },
  {
    id: 'luilak', label: 'luilak', weight: 1, speed: 0.93, knockback: 0.95, hp: 1.04, sniffOnTheWay: 0, wag: 0.5,
    idle: { nap: 5, scratch: 2 },
  },
];

export const DOG_NAMES: readonly string[] = [
  'Bello', 'Max', 'Rakker', 'Woefie', 'Snuf', 'Tarzan', 'Brutus', 'Kees', 'Saartje', 'Bobby',
  'Lola', 'Pluto', 'Fikkie', 'Bonzo', 'Diesel', 'Sammie', 'Joep', 'Guus', 'Bink', 'Tessa',
  'Rex', 'Ploes', 'Dribbel', 'Moos', 'Kiki', 'Boris', 'Fleur', 'Toby', 'Bram', 'Puk',
  'Sjors', 'Nala', 'Gijs', 'Bolletje', 'Vlekje', 'Hector', 'Nero', 'Doerak', 'Keesje', 'Flappie',
  'Snoopie', 'Wodan', 'Billy', 'Luna', 'Koos', 'Bas', 'Mops', 'Tijger', 'Bruno', 'Pip',
];

export function rollPersonality(): Personality {
  const total = PERSONALITIES.reduce((s, p) => s + p.weight, 0);
  let r = Math.random() * total;
  for (const p of PERSONALITIES) {
    r -= p.weight;
    if (r <= 0) return p;
  }
  return PERSONALITIES[0];
}

/** A name not worn by any of `taken`, if one is left. */
export function rollName(taken: ReadonlySet<string>): string {
  const free = DOG_NAMES.filter((n) => !taken.has(n));
  const pool = free.length > 0 ? free : DOG_NAMES;
  return pool[Math.floor(Math.random() * pool.length)];
}

export function rollIdle(p: Personality, canPlay: boolean): IdleKind {
  const entries = (Object.entries(p.idle) as [IdleKind, number][]).filter(([k]) => canPlay || k !== 'play');
  const total = entries.reduce((s, [, w]) => s + w, 0);
  let r = Math.random() * total;
  for (const [k, w] of entries) {
    r -= w;
    if (r <= 0) return k;
  }
  return entries[0]?.[0] ?? 'scratch';
}
