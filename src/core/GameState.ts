import { UPGRADES, UPGRADE_BY_ID, type UpgradeId } from '../config/upgrades';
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
  readonly levels: UpgradeLevels = Object.fromEntries(UPGRADES.map((u) => [u.id, 0])) as UpgradeLevels;

  /** Set once the player restarts: from then on nothing may write the old game back. */
  private wiped = false;
  private cachedStats: ArmyStats = deriveStats(this.levels);

  get stats(): ArmyStats {
    return this.cachedStats;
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
    this.cachedStats = deriveStats(this.levels);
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
    return Math.max(5, Math.ceil(this.neighbor.bounty * 0.25 * wear));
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
      this.cachedStats = deriveStats(this.levels);
      this.events.emit('kennel:collapsed', { kennels: this.cachedStats.kennels });
    }
    this.save();
  }

  advanceNeighbor(): void {
    this.neighborLevel += 1;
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
      this.kennelWear = Array.isArray(data.kennelWear) ? data.kennelWear.map((w) => Math.max(0, Math.min(0.99, Number(w) || 0))) : [];
      this.kennelSlots = Array.isArray(data.kennelSlots) ? data.kennelSlots.map((n) => Math.floor(Number(n))) : [];
      this.cachedStats = deriveStats(this.levels);
    } catch {
      // A corrupt save starts a fresh game.
    }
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
