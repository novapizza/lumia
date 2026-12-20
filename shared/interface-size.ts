// Interface size (Settings › Appearance › Choose interface size, 2026-12-11):
// the main window's page zoom, so text, icons, controls and spacing grow
// together. Main applies it with webContents.setZoomFactor; the capture
// overlays, the recording windows and the drawing layer always stay at 1.
// No Electron imports: unit-tested (tests/interface-size.test.ts).

/** The steps Settings offers, as zoom factors. 1 is the default. */
export const INTERFACE_SIZES = [1, 1.1, 1.25, 1.5] as const
export type InterfaceSize = (typeof INTERFACE_SIZES)[number]

/** A stored or sent value as a step: anything that isn't exactly one of
 *  the steps (a hand-edited settings.json, an old build's value) is 1. */
export function toInterfaceSize(value: unknown): InterfaceSize {
  return (INTERFACE_SIZES as readonly unknown[]).includes(value) ? value as InterfaceSize : 1
}

/** The AppBar's content height in CSS px (the bar is 53px: this plus its
 *  1px edge line below). The native title bar controls are centred on it. */
export const APP_BAR_CONTENT_PX = 52
/** macOS's traffic light circles, in points. They don't zoom. */
const TRAFFIC_LIGHT_PX = 14
/** The lights' left inset at 100%. */
const TRAFFIC_LIGHT_X = 20

/** macOS: where the traffic lights go at zoom z, centred on the zoomed
 *  AppBar: (20, 19) at 100%, (30, 32) at 150%. */
export function trafficLightPosition(z: number): { x: number; y: number } {
  return {
    x: Math.round(TRAFFIC_LIGHT_X * z),
    y: Math.round((APP_BAR_CONTENT_PX * z - TRAFFIC_LIGHT_PX) / 2),
  }
}

/** Windows: the titleBarOverlay's height at zoom z (the zoomed AppBar's
 *  content height, so the caption buttons fill it). */
export function titleBarOverlayHeight(z: number): number {
  return Math.round(APP_BAR_CONTENT_PX * z)
}

/** The main window's minimum size at 100%. */
export const MIN_WINDOW = { width: 900, height: 600 } as const

/** The main window's minimum size at zoom z, so the page keeps its 900×600
 *  CSS px; never more than the display's work area. */
export function minWindowSize(z: number, workArea: { width: number; height: number }): { width: number; height: number } {
  return {
    width: Math.min(Math.round(MIN_WINDOW.width * z), workArea.width),
    height: Math.min(Math.round(MIN_WINDOW.height * z), workArea.height),
  }
}

/** The window's bounds grown to at least `min`, kept inside the work area;
 *  null when it is big enough already (then it isn't touched). */
export function growToMinimum(
  bounds: { x: number; y: number; width: number; height: number },
  min: { width: number; height: number },
  workArea: { x: number; y: number; width: number; height: number },
): { x: number; y: number; width: number; height: number } | null {
  if (bounds.width >= min.width && bounds.height >= min.height) return null
  const width = Math.max(bounds.width, min.width)
  const height = Math.max(bounds.height, min.height)
  // Grow right and down; move back left / up only as far as the work area needs.
  const x = Math.max(workArea.x, Math.min(bounds.x, workArea.x + workArea.width - width))
  const y = Math.max(workArea.y, Math.min(bounds.y, workArea.y + workArea.height - height))
  return { x, y, width, height }
}
