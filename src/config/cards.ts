import { isBossLevel } from './encounters';

/**
 * Kaarten: small roguelite bonuses on top of the shop. After every evicted neighbor you pick one of
 * three cards; after an end boss one of the three is always epic. Cards stack, last until you move
 * house (verhuizen), and are deliberately small: they flavour a run, the shop still does the heavy lifting.
 */

export type Rarity = 'common' | 'rare' | 'epic';

export type CardId =
  | 'teeth' | 'coat' | 'nose' | 'paws' | 'bounty' | 'roof'
  | 'pup' | 'lucky' | 'doors' | 'calm' | 'plaster' | 'sniff'
  | 'leader' | 'golden' | 'mother' | 'lightning' | 'mansion';

/** Everything a card can add. All start at 0 and add up over the cards you hold. */
export interface CardBonuses {
  damage: number;
  hp: number;
  bones: number;
  bounty: number;
  speed: number;
  kennelLife: number;
  /** Chance per release for each kennel to send one extra dog. */
  extraDog: number;
  critChance: number;
  critMultiplier: number;
  /** Fraction off the kennel cooldown. */
  cooldown: number;
  /** Fraction off how fast his rage fills. */
  calm: number;
  vetChance: number;
  soreRate: number;
}

export const NO_BONUSES: CardBonuses = {
  damage: 0, hp: 0, bones: 0, bounty: 0, speed: 0, kennelLife: 0, extraDog: 0,
  critChance: 0, critMultiplier: 0, cooldown: 0, calm: 0, vetChance: 0, soreRate: 0,
};

export interface CardDef {
  id: CardId;
  name: string;
  /** What it does, short enough for the card. */
  effect: string;
  rarity: Rarity;
  /** How many times you can hold it. */
  max: number;
  bonus: Partial<CardBonuses>;
}

export const RARITY: Record<Rarity, { label: string; color: number; text: string }> = {
  common: { label: 'GEWOON', color: 0x9fb4c8, text: '#d6e2ee' },
  rare: { label: 'ZELDZAAM', color: 0x4fa8ff, text: '#9fd0ff' },
  epic: { label: 'EPISCH', color: 0xc35cff, text: '#e6b0ff' },
};

export const CARDS: readonly CardDef[] = [
  // Gewoon: a little bit of one thing.
  { id: 'teeth', name: 'Scherpe Tandjes', effect: '+5% bijtkracht', rarity: 'common', max: 10, bonus: { damage: 0.05 } },
  { id: 'coat', name: 'Dikke Vacht', effect: '+6% leven voor je honden', rarity: 'common', max: 10, bonus: { hp: 0.06 } },
  { id: 'nose', name: 'Snuffelneus', effect: '+8% botten', rarity: 'common', max: 10, bonus: { bones: 0.08 } },
  { id: 'paws', name: 'Snelle Pootjes', effect: '+4% rensnelheid', rarity: 'common', max: 6, bonus: { speed: 0.04 } },
  { id: 'bounty', name: 'Fooi', effect: '+10% botten per uitzetting', rarity: 'common', max: 8, bonus: { bounty: 0.1 } },
  { id: 'roof', name: 'Stevig Dak', effect: 'Hokken gaan 10% langer mee', rarity: 'common', max: 6, bonus: { kennelLife: 0.1 } },
  // Zeldzaam: a bit more, or something new.
  { id: 'pup', name: 'Verrassingspup', effect: '+5% kans op een extra hond per hok', rarity: 'rare', max: 6, bonus: { extraDog: 0.05 } },
  { id: 'lucky', name: 'Geluksbotje', effect: '+2% kans op een voltreffer', rarity: 'rare', max: 6, bonus: { critChance: 0.02 } },
  { id: 'doors', name: 'Klapdeurtjes', effect: 'Hokken 5% sneller', rarity: 'rare', max: 5, bonus: { cooldown: 0.05 } },
  { id: 'calm', name: 'Kamillethee', effect: 'Zijn woede vult 6% trager', rarity: 'rare', max: 5, bonus: { calm: 0.06 } },
  { id: 'plaster', name: 'Pleisters', effect: '+3% kans dat een hond weer opstaat', rarity: 'rare', max: 5, bonus: { vetChance: 0.03 } },
  { id: 'sniff', name: 'Speurhond', effect: '+10% vaker zere plekken', rarity: 'rare', max: 5, bonus: { soreRate: 0.1 } },
  // Episch: only now and then, always one after an end boss.
  { id: 'leader', name: 'Roedelleider', effect: '+12% bijtkracht en +12% leven', rarity: 'epic', max: 5, bonus: { damage: 0.12, hp: 0.12 } },
  { id: 'golden', name: 'Gouden Neus', effect: '+20% botten en +15% buit', rarity: 'epic', max: 5, bonus: { bones: 0.2, bounty: 0.15 } },
  { id: 'mother', name: 'Moederhond', effect: '+12% kans op een extra hond per hok', rarity: 'epic', max: 3, bonus: { extraDog: 0.12 } },
  { id: 'lightning', name: 'Bliksembeet', effect: '+4% voltreffers, die 25% harder aankomen', rarity: 'epic', max: 4, bonus: { critChance: 0.04, critMultiplier: 0.25 } },
  { id: 'mansion', name: 'Hondenpaleis', effect: 'Hokken 8% sneller en 15% langer mee', rarity: 'epic', max: 3, bonus: { cooldown: 0.08, kennelLife: 0.15 } },
];

export const CARD_BY_ID = Object.fromEntries(CARDS.map((c) => [c.id, c])) as Record<CardId, CardDef>;

export type CardCounts = Partial<Record<CardId, number>>;

/** One pick: the cards on the table, and whether it was the reward for an end boss. */
export interface CardOffer {
  cards: CardId[];
  boss: boolean;
}

/** The bonuses of all cards you hold, added up. */
export function cardBonuses(cards: CardCounts): CardBonuses {
  const total = { ...NO_BONUSES };
  for (const def of CARDS) {
    const n = cards[def.id] ?? 0;
    if (n <= 0) continue;
    for (const [k, v] of Object.entries(def.bonus) as Array<[keyof CardBonuses, number]>) total[k] += v * n;
  }
  return total;
}

/** Odds for a normal draw. */
const WEIGHTS: Record<Rarity, number> = { common: 68, rare: 28, epic: 4 };
/** After an end boss the two other cards lean rarer too. */
const BOSS_WEIGHTS: Record<Rarity, number> = { common: 45, rare: 45, epic: 10 };

export const OFFER_SIZE = 3;

/**
 * Draw up to three different cards you can still take. After an end boss one of them is always epic
 * (as long as there is an epic left that you don't hold the maximum of).
 */
export function drawOffer(defeatedLevel: number, cards: CardCounts, rnd: () => number = Math.random): CardId[] {
  const open = CARDS.filter((c) => (cards[c.id] ?? 0) < c.max);
  const picked: CardDef[] = [];
  const take = (pool: CardDef[]) => {
    const c = pool[Math.floor(rnd() * pool.length)];
    picked.push(c);
    open.splice(open.indexOf(c), 1);
  };
  const boss = isBossLevel(defeatedLevel);
  if (boss) {
    const epics = open.filter((c) => c.rarity === 'epic');
    if (epics.length) take(epics);
  }
  const weights = boss ? BOSS_WEIGHTS : WEIGHTS;
  while (picked.length < OFFER_SIZE && open.length) {
    // Pick a rarity by weight among the rarities that still have cards, then a card of that rarity.
    const rarities = (Object.keys(weights) as Rarity[]).filter((r) => open.some((c) => c.rarity === r));
    const sum = rarities.reduce((s, r) => s + weights[r], 0);
    let x = rnd() * sum;
    let rarity = rarities[rarities.length - 1];
    for (const r of rarities) {
      x -= weights[r];
      if (x < 0) {
        rarity = r;
        break;
      }
    }
    take(open.filter((c) => c.rarity === rarity));
  }
  // Show them from plain to special.
  const order: Rarity[] = ['common', 'rare', 'epic'];
  return picked.sort((a, b) => order.indexOf(a.rarity) - order.indexOf(b.rarity)).map((c) => c.id);
}

/** How many neighbors until the next end boss, counting from the one in front of you (0: he is the boss). */
export function neighborsUntilBoss(level: number): number {
  let n = 0;
  while (!isBossLevel(level + n)) n++;
  return n;
}
