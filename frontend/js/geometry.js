// Geometry helpers mirrored from backend/app/domain.py (cell_width, door_count). Keep in sync.
export const cellWidth = (wall) => Math.floor(wall.width / wall.cells.length);
export const hasRail = (cell) => cell.kind === "hang" || cell.kind === "combo";

export function doorCount(wall, doors, c) {
  if (doors === "hinged") return wall.cells.length;
  if (doors === "sliding") return Math.max(2, Math.ceil(wall.width / c.sliding_panel_max));
  return 0;
}

export const RAIL_DROP = 80;  // mm from the inner top of the closet to the hanging rail

/** Heights above the floor in mm, the one source for drawing the closet and for "what can I reach" (reach.js). */
export function cellHeights(cell, height, c) {
  const base = c.panel + cell.drawers * c.drawer_height, top = height - c.panel;
  const shelfTop = hasRail(cell) ? top - c.hang_height : top;
  return {
    base, top, shelfTop,
    shelves: Array.from({ length: cell.shelves }, (_, i) => base + ((shelfTop - base) * (i + 1)) / (cell.shelves + 1)),  // middle of each board
    rail: hasRail(cell) ? top - RAIL_DROP : null,
  };
}
