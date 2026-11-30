/** Mission Control detection while a capture overlay is open (macOS).
 *  No Electron imports: unit-tested.
 *
 *  The `window-at-point` helper's `mc` query lists the ids of the Dock and
 *  WindowManager windows that cover most of a display. Mission Control
 *  brings new ones (macOS 27.2: a WindowManager window per display at layer
 *  19, and the Dock's own at layer 20). But some are there all the time:
 *  with "Click wallpaper to reveal desktop" set to Always, the Dock keeps a
 *  full-display window on screen (user report, 2026-11-30, macOS 26.3.1).
 *  Counting that one read as Mission Control from the first poll, so every
 *  overlay stepped aside at once: no drag, no Esc. So the windows already
 *  on screen when the overlay opens are the baseline, and only a window
 *  that isn't in it counts. */

/** The helper's `mc` reply ("39,88661", "" for none) as window ids. */
export function parseMissionControlIds(line: string): number[] {
  return line.split(',')
    .map(s => Number(s.trim()))
    .filter(n => Number.isInteger(n) && n > 0)
}

/** Mission Control is showing when a covering window is new since the
 *  overlay opened. */
export function missionControlOpened(current: readonly number[], baseline: ReadonlySet<number>): boolean {
  return current.some(id => !baseline.has(id))
}
