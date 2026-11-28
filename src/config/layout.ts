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

/** Kennel slots in the home yard, in build order. */
export const KENNEL_SLOTS: ReadonlyArray<{ x: number; y: number }> = [
  { x: 150, y: 520 },
  { x: 300, y: 478 },
  { x: 280, y: 600 },
  { x: 110, y: 614 },
  { x: 430, y: 548 },
];

/** Where the bones counter sits in the HUD, so bone particles can fly to it. */
export const BONE_COUNTER_POS = { x: 64, y: 40 } as const;
