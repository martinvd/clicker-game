import type { GameState } from '../core/GameState';
import type { Effects } from '../fx/Effects';
import type { Dog } from '../entities/Dog';
import type { Neighbor } from '../entities/Neighbor';
import type { NeighborYard } from '../entities/NeighborYard';
import type { ShedCat } from '../entities/ShedCat';
import type { WorldClock } from './WorldClock';

/** What entities may see and do in the battle. Keeps entities decoupled from the scene class. */
export interface BattleContext {
  readonly state: GameState;
  readonly fx: Effects;
  readonly dogs: readonly Dog[];
  readonly neighbor: Neighbor | null;
  /** His wife in the window and his barbecue. */
  readonly yard: NeighborYard;
  /** The cat from his shed, while it is out on the lawn. */
  readonly cat: ShedCat | null;
  readonly frenzyActive: boolean;
  /** Time of day and weather. */
  readonly world: WorldClock;
  /** True between an eviction and the next neighbor standing up. */
  readonly intermission: boolean;
  /** The door of the kennel closest to this lane, for dogs running home. */
  kennelDoorNear(y: number): { x: number; y: number };
  damageNeighbor(amount: number, crit: boolean, x: number, y: number): void;
  /** The player hits him directly (a clicked sore spot): always lands in full, whatever he hides behind. */
  strikeNeighbor(amount: number, x: number, y: number): void;
  /** A cat bolts out of his shed at (x, y). Does nothing while one is already out. */
  releaseCat(x: number, y: number, hp: number): void;
  throwAt(fromX: number, fromY: number, target: Dog): void;
}
