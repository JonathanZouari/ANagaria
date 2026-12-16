// Geometry helpers mirrored from backend/app/domain.py (cell_width, door_count). Keep in sync.
export const cellWidth = (wall) => Math.floor(wall.width / wall.cells.length);
export const hasRail = (cell) => cell.kind === "hang" || cell.kind === "combo";

export function doorCount(wall, doors, c) {
  if (doors === "hinged") return wall.cells.length;
  if (doors === "sliding") return Math.max(2, Math.ceil(wall.width / c.sliding_panel_max));
  return 0;
}
