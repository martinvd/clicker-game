/** Screen layout. The game renders at a fixed 1600x900 and is scaled to fit the window. */
export const GAME_WIDTH = 1600;
export const GAME_HEIGHT = 900;

export const HUD_HEIGHT = 78;
export const PANEL_TOP = 640;

/** The lawn the dogs run across. Depth is sorted by y, so dogs further down draw in front. */
export const LAWN = {
  top: 452,
  bottom: 618,
} as const;

/** Where the neighbor stands, and how close dogs get before they start biting. */
export const NEIGHBOR_POS = { x: 1350, y: 596 } as const;
export const MELEE_LINE_X = 1200;

/**
 * Where a kennel may stand: the foot of the house, inside the home garden. Away from the back fence
 * (and the street behind it), the left edge, the upgrade panel below and the fight on the right,
 * with room under the house for its cooldown and wear bars.
 */
export const KENNEL_AREA = { left: 100, right: 470, top: LAWN.top + 50, bottom: PANEL_TOP - 45 } as const;

/** Kennel slots in the home yard, in build order: two staggered rows, the back row behind the fence gap. */
export const KENNEL_SLOTS: ReadonlyArray<{ x: number; y: number }> = [
  { x: 190, y: 594 },
  { x: 270, y: 506 },
  { x: 350, y: 594 },
  { x: 110, y: 506 },
  { x: 430, y: 506 },
].map((s) => ({
  // Never let a slot drift out of the garden, whatever the numbers above say.
  x: Math.min(KENNEL_AREA.right, Math.max(KENNEL_AREA.left, s.x)),
  y: Math.min(KENNEL_AREA.bottom, Math.max(KENNEL_AREA.top, s.y)),
}));

/** Where the bones counter sits in the HUD, so bone particles can fly to it. */
export const BONE_COUNTER_POS = { x: 64, y: 40 } as const;
