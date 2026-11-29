import type { ToolbarPosition } from "../shared/settings";

let position: ToolbarPosition = "top";
let alwaysShow = false;

/** The position the next editor opens with, last read from the saved settings. */
export function getToolbarPosition(): ToolbarPosition {
  return position;
}

export function setToolbarPosition(next: ToolbarPosition): void {
  position = next;
}

/** Whether a floating Annotate button follows the pointer over chat images. */
export function getAlwaysShowAnnotate(): boolean {
  return alwaysShow;
}

export function setAlwaysShowAnnotate(next: boolean): void {
  alwaysShow = next;
}
