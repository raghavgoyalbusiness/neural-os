/** Layout numbers shared by the DOM panels and the 3D camera, so the brain is framed in the space the panels leave. */
export const SIDEBAR_RIGHT = 276; // sidebar (244) + 16px margins either side
export const WIDE_MIN = 1024; // Tailwind `lg`

export function isWide(width: number): boolean {
  return width >= WIDE_MIN;
}

/** Width of the workspace panel on a wide screen. Mirrors `lg:w-[min(600px,44vw)]`. */
export function panelWidth(width: number): number {
  return Math.min(600, width * 0.44);
}

/** Horizontal centre (0..1) of the free area between sidebar and open panel. */
export function focusCentre(width: number): number {
  const left = SIDEBAR_RIGHT;
  const right = width - 32 - panelWidth(width);
  return (left + right) / 2 / width;
}

/** Share of the screen height the mobile bottom sheet covers. Mirrors `max-lg:h-[62dvh]`. */
export const SHEET_HEIGHT = 0.62;
