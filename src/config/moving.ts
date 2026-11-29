/**
 * Verhuizen (moving house): the prestige reset. Once you have reached level 20 you can pack up and move
 * to a new house. You start over from level 1, but you take moving boxes (verhuisdozen) with you, and
 * every box makes your dogs bite harder, last longer and dig up more bones for good.
 */

export const MOVE_FROM_LEVEL = 20;

/** Each box: this much extra bite damage, dog health and bones, added up. */
export const BOX_BONUS = 0.1;

/** Boxes you get for moving out while the neighbor in front of you is at this level. Grows faster the further you got. */
export function boxesFor(level: number): number {
  if (level < MOVE_FROM_LEVEL) return 0;
  const past = level - MOVE_FROM_LEVEL;
  return Math.floor(5 + past * 1.5 + (past * past) / 8);
}

export const boxMultiplier = (boxes: number) => 1 + BOX_BONUS * boxes;
