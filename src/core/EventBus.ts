import Phaser from 'phaser';
import type { CardId, CardOffer } from '../config/cards';
import type { UpgradeId } from '../config/upgrades';

/** Every event the game emits, with its payload. Scenes talk to each other only through these. */
export interface GameEvents {
  'bones:changed': { bones: number; delta: number };
  'upgrade:purchased': { id: UpgradeId; level: number };
  'neighbor:spawned': { level: number };
  'neighbor:damaged': { hp: number; maxHp: number; amount: number; crit: boolean };
  'neighbor:defeated': { level: number; bounty: number };
  /** Rage meter 0..1. While raging it drains from 1 back to 0. */
  'neighbor:rage': { value: number; raging: boolean };
  'frenzy:charge': { progress: number; active: boolean };
  'frenzy:start': { durationMs: number };
  'frenzy:end': Record<string, never>;
  /** A kennel fell apart; `kennels` is how many are left (counting the free first one). */
  'kennel:collapsed': { kennels: number };
  'dogs:count': { alive: number; max: number };
  /** The time of day (hour 0..24) or the weather changed. Sent every ten game minutes. */
  'world:changed': { hour: number; weather: 'clear' | 'cloudy' | 'rain' | 'storm' };
  /** The boss clock. msLeft is -1 when the neighbor is no boss and there is no clock. */
  'encounter:timer': { msLeft: number; totalMs: number };
  /** A card pick is ready, for the neighbor just evicted. `boss` when he was an end boss. */
  'card:offer': CardOffer;
  'card:picked': { id: CardId; count: number };
  'banner': { title: string; subtitle?: string; color: number };
}

export type GameEventName = keyof GameEvents;

/** A thin typed wrapper over Phaser's emitter. */
export class EventBus {
  private readonly emitter = new Phaser.Events.EventEmitter();

  on<K extends GameEventName>(event: K, fn: (payload: GameEvents[K]) => void, context?: unknown): this {
    this.emitter.on(event, fn, context);
    return this;
  }

  off<K extends GameEventName>(event: K, fn: (payload: GameEvents[K]) => void, context?: unknown): this {
    this.emitter.off(event, fn, context);
    return this;
  }

  emit<K extends GameEventName>(event: K, payload: GameEvents[K]): void {
    this.emitter.emit(event, payload);
  }
}
