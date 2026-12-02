import { barLevels, waveformGeometry } from '../../shared/audio-levels'
import { fullView, waveformLayout, type View } from './filmstrip-zoom'

/** The waveform's look (Jasper, 2026-11-30, mockup
 *  waveform-shared-border-v3): white bars over the bottom of the filmstrip,
 *  each with a 1px dark edge on its top and sides, no band behind them. */
export const WAVEFORM_BAND_PX = 24
const BAR_FILL = 'rgba(255, 255, 255, 0.92)'
const EDGE_FILL = 'rgba(0, 0, 0, 0.55)'

/** Paint the levels into a canvas the size of the filmstrip track
 *  (`widthPx` × `heightPx` CSS px), standing on its bottom edge; or clear it
 *  when `levels` is null. At the device's pixel ratio (max 2), like the
 *  strip. All edges go in one path filled once: neighbours' edges overlap
 *  in the 1px gap between them (their shared border), and filling them one
 *  by one would stack the transparency there. With a `view` (the trim bar
 *  zoomed, 2026-12-01) the bars are laid along the zoomed clip and only
 *  those in view are drawn. */
export function paintWaveform(canvas: HTMLCanvasElement, levels: Uint8Array | null, widthPx: number, heightPx: number, view?: { v: View; durationMs: number }): void {
  if (!levels || widthPx <= 0) { canvas.width = 0; canvas.height = 0; return }
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  canvas.width = Math.round(widthPx * dpr)
  canvas.height = Math.round(heightPx * dpr)
  const g = canvas.getContext('2d')
  if (!g) return
  const { bars, offsetPx, first, last } = view
    ? waveformLayout(widthPx, view.v, view.durationMs)
    : waveformLayout(widthPx, fullView(1), 1)
  // The offset on whole device pixels, so panned bars stay crisp.
  g.setTransform(dpr, 0, 0, dpr, -Math.round(offsetPx * dpr), (heightPx - WAVEFORM_BAND_PX) * dpr)
  const all = waveformGeometry(barLevels(levels, bars), WAVEFORM_BAND_PX)
  const rects = all.bars.slice(first, last + 1)
  const edges = all.edges.slice(first, last + 1)
  const edge = new Path2D()
  for (const r of edges) edge.rect(r.x, r.y, r.w, r.h)
  g.fillStyle = EDGE_FILL
  g.fill(edge)
  g.fillStyle = BAR_FILL
  for (const r of rects) g.fillRect(r.x, r.y, r.w, r.h)
}
