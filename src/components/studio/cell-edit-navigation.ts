export const CELL_EDIT_NAVIGATION_EVENT = "docbit:before-workspace-navigation";

/** Ask the mounted data grid to commit its active editor before changing workspace tabs. */
export function commitActiveCellBeforeNavigation(): boolean {
  if (typeof window === "undefined") return true;
  return window.dispatchEvent(new Event(CELL_EDIT_NAVIGATION_EVENT, { cancelable: true }));
}
