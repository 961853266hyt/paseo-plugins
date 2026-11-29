import type { ToolbarPosition } from "../shared/settings";

let position: ToolbarPosition = "top";

/** The position the next editor opens with, last read from the saved settings. */
export function getToolbarPosition(): ToolbarPosition {
  return position;
}

export function setToolbarPosition(next: ToolbarPosition): void {
  position = next;
}
