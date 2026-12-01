/** The mic's loudness over a recording, for the waveform on the video
 *  editor's filmstrip (2026-11-30). No imports: unit-tested.
 *
 *  The recorder measures the mic every 50 ms of recorded time (a pause adds
 *  nothing) and saves one byte per 50 ms slot: 0 = -50 dBFS or quieter,
 *  255 = 0 dBFS, linear in dB between (thumbnails/<id>-levels.bin). The
 *  editor draws it under the strip's bottom 24px while unmuted
 *  (VideoTrimBar): 2px white bars 1px apart, each with a 1px dark edge on
 *  its top and sides, the gap between two bars their shared border. */

export const LEVEL_SLOT_MS = 50
export const LEVEL_FLOOR_DB = -50
/** Biggest levels file main accepts (about 14 hours at one byte per 50 ms). */
export const LEVELS_MAX_BYTES = 1_048_576

/** The loudest sample as dBFS; -Infinity when all are zero. */
export function peakDb(samples: Float32Array): number {
  let peak = 0
  for (let i = 0; i < samples.length; i++) {
    const a = Math.abs(samples[i])
    if (a > peak) peak = a
  }
  return peak > 0 ? 20 * Math.log10(peak) : -Infinity
}

export function dbToByte(db: number): number {
  if (!(db > LEVEL_FLOOR_DB)) return 0
  return Math.max(0, Math.min(255, Math.round((db - LEVEL_FLOOR_DB) / -LEVEL_FLOOR_DB * 255)))
}

export function byteToUnit(b: number): number {
  return Math.max(0, Math.min(1, b / 255))
}

/** Collects levels on the recorder's clock: one slot per 50 ms of recorded
 *  time holding the loudest sample in it. A sample also fills the slots
 *  since the last one that nothing filled (a timer that ran late leaves no
 *  gap); a sample from before the last one is ignored. */
export class LevelSampler {
  private slots: number[] = []
  private lastMs = -Infinity

  add(recordedMs: number, db: number): void {
    if (!(recordedMs >= this.lastMs)) return
    this.lastMs = recordedMs
    const idx = Math.floor(recordedMs / LEVEL_SLOT_MS)
    while (this.slots.length < idx) this.slots.push(db)
    if (this.slots.length === idx) this.slots.push(db)
    else if (db > this.slots[idx]) this.slots[idx] = db
  }

  bytes(): Uint8Array {
    return Uint8Array.from(this.slots, dbToByte)
  }
}

/** One level per bar (0..1): the loudest slot in the bar's share of the
 *  recording. With more bars than slots, a bar takes the slot it falls in. */
export function barLevels(levels: Uint8Array, bars: number): number[] {
  const n = levels.length
  if (n === 0 || bars <= 0) return []
  const out: number[] = []
  for (let b = 0; b < bars; b++) {
    const from = Math.min(n - 1, Math.floor(b * n / bars))
    const to = Math.max(from + 1, Math.floor((b + 1) * n / bars))
    let max = 0
    for (let i = from; i < to && i < n; i++) if (levels[i] > max) max = levels[i]
    out.push(byteToUnit(max))
  }
  return out
}

export interface Rect { x: number; y: number; w: number; h: number }

/** Where the bars and their edges go in a canvas `heightPx` tall: bar i at
 *  x = 1 + 3i, 2px wide, at least 1px tall, standing on the bottom; its edge
 *  the bar grown 1px left, right and up. Fill all edges as one path first
 *  (one fill, so the shared borders don't stack), then the bars. */
export function waveformGeometry(levels01: number[], heightPx: number): { bars: Rect[]; edges: Rect[] } {
  const bars: Rect[] = []
  const edges: Rect[] = []
  levels01.forEach((level, i) => {
    const h = Math.max(1, Math.round(level * (heightPx - 1)))
    const x = 1 + 3 * i
    const y = heightPx - h
    bars.push({ x, y, w: 2, h })
    edges.push({ x: x - 1, y: y - 1, w: 4, h: h + 1 })
  })
  return { bars, edges }
}
