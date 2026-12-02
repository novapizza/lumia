/* The video trim bar's zoom (2026-12-01, design/FILMSTRIP-ZOOM.md), as
   numbers (no DOM here: unit-tested).

   The bar shows a stretch of the recording, the view: from `startMs`,
   `spanMs` long. Fully zoomed out it's the whole clip (today's bar); fully
   zoomed in one 3px waveform bar per level slot (50 ms), the levels' own
   detail. The strip and the waveform are laid along the zoomed clip, so
   panning slides them instead of reshuffling. */

import { slotCount } from './filmstrip.ts'
import { LEVEL_SLOT_MS } from '../../shared/audio-levels.ts'

export interface View { startMs: number; spanMs: number }

/** A waveform bar and its gap (waveformGeometry: 2px wide, 1px apart). */
const BAR_PITCH_PX = 3

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))

/** The shortest view a track this wide shows: one bar per level slot. */
export function maxZoomSpanMs(trackWidthPx: number): number {
  return trackWidthPx * LEVEL_SLOT_MS / BAR_PITCH_PX
}

export function fullView(durationMs: number): View {
  return { startMs: 0, spanMs: Math.max(0, durationMs) }
}

/** The view kept inside the clip: no shorter than `minSpanMs` (or the whole
 *  clip, when that's shorter), no longer than the clip. */
export function clampView(v: View, durationMs: number, minSpanMs: number): View {
  const d = Math.max(0, durationMs)
  const spanMs = clamp(v.spanMs, Math.min(minSpanMs, d), d)
  return { startMs: clamp(v.startMs, 0, d - spanMs), spanMs }
}

export function isZoomed(v: View, durationMs: number): boolean {
  return v.spanMs < durationMs - 0.5
}

/** Zoom by `factor` (over 1 zooms in) with `anchorMs` (the time under the
 *  pointer) kept where it is across the view. */
export function zoomAt(v: View, anchorMs: number, factor: number, durationMs: number, minSpanMs: number): View {
  if (factor <= 0 || v.spanMs <= 0) return clampView(v, durationMs, minSpanMs)
  const frac = (anchorMs - v.startMs) / v.spanMs
  const spanMs = clamp(v.spanMs / factor, Math.min(minSpanMs, durationMs), durationMs)
  return clampView({ startMs: anchorMs - frac * spanMs, spanMs }, durationMs, minSpanMs)
}

export function panBy(v: View, deltaMs: number, durationMs: number): View {
  return { startMs: clamp(v.startMs + deltaMs, 0, Math.max(0, durationMs - v.spanMs)), spanMs: v.spanMs }
}

/** The view with `ms` (the playhead) in it: unchanged when it's in view;
 *  past the end the playhead goes to the left edge, before the start to the
 *  right edge (the view jumps along, it doesn't scroll every frame). With
 *  `forward` (playback, a step forward) the playhead goes to the left edge
 *  wherever it was: playing from before the view would otherwise jump to
 *  the right edge and then again a moment later. */
export function follow(v: View, ms: number, durationMs: number, forward?: boolean): View {
  if (ms >= v.startMs && ms <= v.startMs + v.spanMs) return v
  const startMs = (forward ?? ms > v.startMs) ? ms : ms - v.spanMs
  return panBy({ startMs, spanMs: v.spanMs }, 0, durationMs)
}

/** The part of the stretch `fromMs`..`toMs` inside the view, or null. */
export function visiblePart(fromMs: number, toMs: number, v: View): { fromMs: number; toMs: number } | null {
  const lo = Math.max(fromMs, v.startMs)
  const hi = Math.min(toMs, v.startMs + v.spanMs)
  return hi > lo ? { fromMs: lo, toMs: hi } : null
}

/** The zoomed clip's width: the track's width times the zoom. */
function contentWidth(trackWidthPx: number, v: View, durationMs: number): number {
  return v.spanMs > 0 ? trackWidthPx * durationMs / v.spanMs : trackWidthPx
}

/** The strip's slots along the zoomed clip: `slots` of `slotPx`, slot s at
 *  x = s * slotPx - offsetPx on the track; `first`..`last` touch the view.
 *  Not zoomed: today's slots (slotCount). Zoomed: one per 16:9 tile of the
 *  track's height, as many as the zoomed width holds (tiles repeat). */
export function stripLayout(trackWidthPx: number, heightPx: number, v: View, durationMs: number, tiles: number):
  { slots: number; slotPx: number; offsetPx: number; first: number; last: number } {
  const zoomed = isZoomed(v, durationMs) && durationMs > 0
  const w = zoomed ? contentWidth(trackWidthPx, v, durationMs) : trackWidthPx
  const slots = zoomed ? Math.max(1, Math.ceil(w / (heightPx * 16 / 9))) : slotCount(trackWidthPx, heightPx, tiles)
  const slotPx = w / slots
  const offsetPx = zoomed ? v.startMs / durationMs * w : 0
  const first = clamp(Math.floor(offsetPx / slotPx), 0, slots - 1)
  const last = clamp(Math.ceil((offsetPx + trackWidthPx) / slotPx) - 1, first, slots - 1)
  return { slots, slotPx, offsetPx, first, last }
}

/** The waveform's bars along the zoomed clip (bar i at x = 1 + 3i -
 *  offsetPx, as waveformGeometry lays them); `first`..`last` touch the view. */
export function waveformLayout(trackWidthPx: number, v: View, durationMs: number):
  { bars: number; offsetPx: number; first: number; last: number } {
  const w = durationMs > 0 ? contentWidth(trackWidthPx, v, durationMs) : trackWidthPx
  const bars = Math.max(0, Math.floor((w - 1) / BAR_PITCH_PX))
  const offsetPx = durationMs > 0 ? v.startMs / durationMs * w : 0
  const first = clamp(Math.floor((offsetPx - 1) / BAR_PITCH_PX), 0, Math.max(0, bars - 1))
  const last = clamp(Math.ceil((offsetPx + trackWidthPx - 1) / BAR_PITCH_PX), first, Math.max(0, bars - 1))
  return { bars, offsetPx, first, last }
}
