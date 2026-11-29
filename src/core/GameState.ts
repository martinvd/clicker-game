import { UPGRADES, UPGRADE_BY_ID, type UpgradeId } from '../config/upgrades';
import { CARD_BY_ID, CARDS, cardBonuses, drawOffer, type CardCounts, type CardId, type CardOffer } from '../config/cards';
import { isBossLevel } from '../config/encounters';
import { boxesFor, MOVE_FROM_LEVEL } from '../config/moving';
import { neighborStats } from '../config/neighbor';
import { EventBus } from './EventBus';
import { deriveStats, type ArmyStats, type UpgradeLevels } from './stats';

const SAVE_KEY = 'kennel-vs-neighbor/save-v1';

interface SaveData {
  bones: number;
  lifetimeBones: number;
  levels: Partial<UpgradeLevels>;
  neighborLevel: number;
  kennelWear?: number[];
  kennelSlots?: number[];
  /** Moving boxes taken along from earlier houses. */
  boxes?: number;
  moves?: number;
  bestLevel?: number;
  /** Set right after a move, so the new house can welcome you once. */
  justMoved?: boolean;
  /** Cards picked in this house. */
  cards?: CardCounts;
  /** Card picks still waiting, oldest first. */
  offers?: CardOffer[];
}

/**
 * The single source of truth for progression: bones, upgrade levels and the neighbor's level.
 * The battle reads from it and reports results back; the UI only reads and buys.
 */
export class GameState {
  readonly events = new EventBus();

  bones = 0;
  lifetimeBones = 0;
  neighborLevel = 1;
  /** Wear of each kennel in the yard (0 new .. 1 collapses), in the order they stand. */
  kennelWear: number[] = [];
  /** Which yard slot each of those kennels stands on, so a reload puts them back where they were. */
  kennelSlots: number[] = [];
  /** Moving boxes (verhuisdozen): a permanent bonus, kept when you move. */
  boxes = 0;
  moves = 0;
  /** The highest neighbor level ever reached, over all houses. */
  bestLevel = 1;
  /** True for the first session in a new house. */
  justMoved = false;
  /** Cards picked in this house (count per card). Gone when you move. */
  cards: CardCounts = {};
  /** Card picks still waiting to be made, oldest first. */
  offers: CardOffer[] = [];
  readonly levels: UpgradeLevels = Object.fromEntries(UPGRADES.map((u) => [u.id, 0])) as UpgradeLevels;

  /** Set once the player restarts: from then on nothing may write the old game back. */
  private wiped = false;
  private cachedStats: ArmyStats = deriveStats(this.levels, 0);

  get stats(): ArmyStats {
    return this.cachedStats;
  }

  private derive(): ArmyStats {
    return deriveStats(this.levels, this.boxes, cardBonuses(this.cards));
  }

  /** The pick in front of you, if any. */
  get offer(): CardOffer | null {
    return this.offers[0] ?? null;
  }

  get cardCount(): number {
    return Object.values(this.cards).reduce((s, n) => s + (n ?? 0), 0);
  }

  /** Take one card from the pick in front of you. */
  pickCard(id: CardId): boolean {
    const offer = this.offers[0];
    if (!offer || !offer.cards.includes(id)) return false;
    this.offers.shift();
    this.cards[id] = Math.min(CARD_BY_ID[id].max, (this.cards[id] ?? 0) + 1);
    this.cachedStats = this.derive();
    this.events.emit('card:picked', { id, count: this.cards[id] ?? 0 });
    this.save();
    return true;
  }

  get neighbor() {
    return neighborStats(this.neighborLevel);
  }

  costOf(id: UpgradeId): number {
    return UPGRADE_BY_ID[id].cost(this.levels[id]);
  }

  isMaxed(id: UpgradeId): boolean {
    return this.levels[id] >= UPGRADE_BY_ID[id].maxLevel;
  }

  canAfford(id: UpgradeId): boolean {
    return !this.isMaxed(id) && this.bones >= this.costOf(id);
  }

  buy(id: UpgradeId): boolean {
    if (!this.canAfford(id)) return false;
    const cost = this.costOf(id);
    this.levels[id] += 1;
    this.cachedStats = this.derive();
    this.addBones(-cost);
    this.events.emit('upgrade:purchased', { id, level: this.levels[id] });
    this.save();
    return true;
  }

  addBones(amount: number): void {
    if (amount === 0) return;
    this.bones = Math.max(0, this.bones + amount);
    if (amount > 0) this.lifetimeBones += amount;
    this.events.emit('bones:changed', { bones: this.bones, delta: amount });
  }

  /** Bones to fix up a kennel with this much wear. Grows with the neighbor, like everything you earn. */
  repairCost(wear: number): number {
    return Math.max(5, Math.ceil(this.neighbor.bounty * 0.25 * wear * this.stats.extra.repairCost));
  }

  /** Pay to fix up a kennel. Returns false when there aren't enough bones. */
  repairKennel(index: number): boolean {
    const cost = this.repairCost(this.kennelWear[index] ?? 0);
    if (this.bones < cost) return false;
    this.kennelWear[index] = 0;
    this.addBones(-cost);
    this.save();
    return true;
  }

  /** A kennel collapsed: it is gone, and a bought one has to be bought again. */
  loseKennel(index: number): void {
    this.kennelWear.splice(index, 1);
    this.kennelSlots.splice(index, 1);
    if (this.levels.kennel > 0) {
      this.levels.kennel -= 1;
      this.cachedStats = this.derive();
      this.events.emit('kennel:collapsed', { kennels: this.cachedStats.kennels });
    }
    this.save();
  }

  advanceNeighbor(): void {
    // A card pick for the neighbor you just evicted. A few can wait in line; more than that is not fun to catch up on.
    const cards = drawOffer(this.neighborLevel, this.cards);
    if (cards.length && this.offers.length < 5) {
      const offer = { cards, boss: isBossLevel(this.neighborLevel) };
      this.offers.push(offer);
      this.events.emit('card:offer', offer);
    }
    this.neighborLevel += 1;
    this.bestLevel = Math.max(this.bestLevel, this.neighborLevel);
    this.save();
  }

  save(): void {
    if (this.wiped) return;
    const data: SaveData = {
      bones: this.bones,
      lifetimeBones: this.lifetimeBones,
      levels: this.levels,
      neighborLevel: this.neighborLevel,
      kennelWear: this.kennelWear,
      kennelSlots: this.kennelSlots,
      boxes: this.boxes,
      moves: this.moves,
      bestLevel: this.bestLevel,
      justMoved: this.justMoved,
      cards: this.cards,
      offers: this.offers,
    };
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(data));
    } catch {
      // Storage can be unavailable (private mode, blocked). The game still runs, it just won't persist.
    }
  }

  load(): void {
    let raw: string | null = null;
    try {
      raw = localStorage.getItem(SAVE_KEY);
    } catch {
      return;
    }
    if (!raw) return;
    try {
      const data = JSON.parse(raw) as SaveData;
      this.bones = Number(data.bones) || 0;
      this.lifetimeBones = Number(data.lifetimeBones) || 0;
      this.neighborLevel = Math.max(1, Math.floor(Number(data.neighborLevel) || 1));
      for (const u of UPGRADES) {
        const lvl = Math.floor(Number(data.levels?.[u.id]) || 0);
        this.levels[u.id] = Math.max(0, Math.min(u.maxLevel, lvl));
      }
      this.boxes = Math.max(0, Math.floor(Number(data.boxes) || 0));
      this.moves = Math.max(0, Math.floor(Number(data.moves) || 0));
      this.bestLevel = Math.max(this.neighborLevel, Math.floor(Number(data.bestLevel) || 1));
      this.justMoved = data.justMoved === true;
      this.cards = {};
      for (const c of CARDS) {
        const n = Math.floor(Number(data.cards?.[c.id]) || 0);
        if (n > 0) this.cards[c.id] = Math.min(c.max, n);
      }
      this.offers = Array.isArray(data.offers)
        ? data.offers
            .filter((o) => o && Array.isArray(o.cards))
            .map((o) => ({ cards: o.cards.filter((id): id is CardId => id in CARD_BY_ID), boss: o.boss === true }))
            .filter((o) => o.cards.length > 0)
            .slice(0, 5)
        : [];
      this.kennelWear = Array.isArray(data.kennelWear) ? data.kennelWear.map((w) => Math.max(0, Math.min(0.99, Number(w) || 0))) : [];
      this.kennelSlots = Array.isArray(data.kennelSlots) ? data.kennelSlots.map((n) => Math.floor(Number(n))) : [];
      this.cachedStats = this.derive();
    } catch {
      // A corrupt save starts a fresh game.
    }
  }

  get canMove(): boolean {
    return this.neighborLevel >= MOVE_FROM_LEVEL;
  }

  /** Boxes you would take along if you moved out now. */
  get boxesForMove(): number {
    return boxesFor(this.neighborLevel);
  }

  /**
   * Verhuizen: start over at level 1 in a new house, with the boxes for this house added to the pile.
   * Saved straight away; nothing from the old house is saved after this, so the reload starts fresh.
   */
  moveOut(): boolean {
    if (!this.canMove) return false;
    const data: SaveData = {
      bones: 0,
      lifetimeBones: this.lifetimeBones,
      levels: {},
      neighborLevel: 1,
      kennelWear: [],
      kennelSlots: [],
      boxes: this.boxes + this.boxesForMove,
      moves: this.moves + 1,
      bestLevel: this.bestLevel,
      justMoved: true,
    };
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(data));
    } catch {
      return false;
    }
    this.wiped = true;
    return true;
  }

  /** The welcome in the new house has been shown. */
  settleIn(): void {
    if (!this.justMoved) return;
    this.justMoved = false;
    this.save();
  }

  /** Wipe the save for good. Nothing is saved after this, so a reload starts a fresh game. */
  wipe(): void {
    this.wiped = true;
    GameState.clearSave();
  }

  static clearSave(): void {
    try {
      localStorage.removeItem(SAVE_KEY);
    } catch {
      /* ignore */
    }
  }
}
