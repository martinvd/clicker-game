import type { GameState } from '../core/GameState';
import type { Effects } from '../fx/Effects';
import type { Dog } from '../entities/Dog';
import type { Neighbor } from '../entities/Neighbor';
import type { NeighborYard } from '../entities/NeighborYard';

/** What entities may see and do in the battle. Keeps entities decoupled from the scene class. */
export interface BattleContext {
  readonly state: GameState;
  readonly fx: Effects;
  readonly dogs: readonly Dog[];
  readonly neighbor: Neighbor | null;
  /** His wife in the window and his barbecue. */
  readonly yard: NeighborYard;
  readonly frenzyActive: boolean;
  /** True between an eviction and the next neighbor standing up. */
  readonly intermission: boolean;
  /** The door of the kennel closest to this lane, for dogs running home. */
  kennelDoorNear(y: number): { x: number; y: number };
  damageNeighbor(amount: number, crit: boolean, x: number, y: number): void;
  throwAt(fromX: number, fromY: number, target: Dog): void;
}
