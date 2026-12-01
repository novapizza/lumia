/** The live mic bars in the recording toolbar (2026-11-30,
 *  design/LIVE-MIC-BARS.md). No imports: unit-tested.
 *
 *  While the Mic is on, the Mic button shows five bars in place of its icon,
 *  one per pitch band of the mic signal, low on the left. The recorder host
 *  reads its AnalyserNode every 50 ms and sends the five levels (0..1) to the
 *  toolbar through main. A bar's level is the loudest FFT bin in its band,
 *  from -90 dB (0) to -20 dB (1). The bars are 2px wide, 1px apart, centred
 *  in the 16px icon slot, 2px tall at rest (a flat dashed line). */

/** The bands' edges in Hz: 100–210, 210–440, 440–920, 920–1920, 1920–4000. */
export const MIC_BAND_EDGES_HZ: readonly number[] = [100, 210, 440, 920, 1920, 4000]
export const MIC_FFT_SIZE = 2048
export const MIC_SMOOTHING = 0.5
/** How often the recorder host reads the analyser and sends the levels. */
export const MIC_READ_MS = 50
/** The toolbar drops the bars flat when no reading came for this long. */
export const MIC_STALE_MS = 200

const DB_SILENT = -90
const DB_FULL = -20

/** Five levels (0..1) from an analyser's frequency data in dB (one value per
 *  bin, bin width sampleRate / fftSize). A band covers the bins from its low
 *  edge rounded down to its high edge rounded up. */
export function bandLevels(freqDb: Float32Array, sampleRate: number, fftSize: number): number[] {
  const hz = sampleRate / fftSize
  const out: number[] = []
  for (let b = 0; b < MIC_BAND_EDGES_HZ.length - 1; b++) {
    const from = Math.floor(MIC_BAND_EDGES_HZ[b] / hz)
    const to = Math.min(freqDb.length - 1, Math.ceil(MIC_BAND_EDGES_HZ[b + 1] / hz))
    let max = -Infinity
    for (let i = from; i <= to; i++) if (freqDb[i] > max) max = freqDb[i]
    const level = (max - DB_SILENT) / (DB_FULL - DB_SILENT)
    out.push(level > 0 ? Math.min(1, level) : 0)
  }
  return out
}

/** A bar's height in px for a level: an even number from 2 (rest) to 14, so
 *  a bar centred in the 16px slot sits on whole pixels. */
export function barHeight(level: number): number {
  const l = level > 0 ? Math.min(1, level) : 0
  return Math.max(2, 2 * Math.round(l * 7))
}
