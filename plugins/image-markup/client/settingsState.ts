/** Whether clicking a chat image opens the editor directly, as last read from the saved settings. */
let directAnnotate = false;

export function getDirectAnnotate(): boolean {
  return directAnnotate;
}

export function setDirectAnnotate(next: boolean): void {
  directAnnotate = next;
}
