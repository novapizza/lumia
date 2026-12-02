/* The exact video cut's planning (2026-12-02, design/EXACT-CUT.md). No DOM,
   no Electron: unit-tested.

   Per kept piece: S its start, E its end, P the keyframe at or before S, K
   the first keyframe after S. The head (S to K) is re-encoded in the editor
   window; the tail (K to E) is copied; ffmpeg joins head, tail, head, … */

import type { WebmBlock } from './webm.ts'
import { computeVideoBitrate } from './recording.ts'

/** How far past S the raw video is taken to find K: more than the longest
 *  keyframe gap seen (1.7 s in recordings from before 2026-12-01). */
export const EXTRACT_REACH_MS = 4000

/** The shortest head: K is at least this far after S. Lumia's recordings
 *  carry Opus audio in 60 ms packets; a head shorter than one (a real edit:
 *  19 ms, S 3650, K 3669) got an audio part with no packet, which ffmpeg
 *  then couldn't open, and every trim with such a piece fell back
 *  (2026-12-02). A keyframe closer than this is re-encoded through to the
 *  next one. */
export const MIN_HEAD_MS = 100

/** P and K for a piece starting at `sMs` and ending at `eMs`, from the
 *  blocks of the video around it (`track`: the video track's number when the
 *  blocks hold other tracks too). K is the first keyframe at least
 *  MIN_HEAD_MS after S; null when none comes before E. The result is null
 *  when no keyframe comes at or before S. */
export function keyframesAround(blocks: WebmBlock[], sMs: number, eMs: number, track?: number): { pMs: number; kMs: number | null } | null {
  let pMs: number | null = null
  let kMs: number | null = null
  for (const b of blocks) {
    if (!b.keyframe || (track !== undefined && b.track !== track)) continue
    if (b.timeMs <= sMs) pMs = b.timeMs
    else if (kMs === null && b.timeMs >= sMs + MIN_HEAD_MS && b.timeMs < eMs) kMs = b.timeMs
  }
  return pMs === null ? null : { pMs, kMs }
}

/** What to make of a piece: a head when S isn't a keyframe, a tail when a
 *  keyframe comes before E. */
export function planPiece(sMs: number, eMs: number, pMs: number, kMs: number | null): {
  head?: { fromMs: number; toMs: number }
  tail?: { fromMs: number; toMs: number }
} {
  if (sMs === pMs) return { tail: { fromMs: sMs, toMs: eMs } }
  if (kMs === null) return { head: { fromMs: sMs, toMs: eMs } }
  return { head: { fromMs: sMs, toMs: kMs }, tail: { fromMs: kMs, toMs: eMs } }
}

/** The concat demuxer's list: every part with its planned length, so the
 *  join doesn't drift by each part's rounded length (the 2026-12-01 test:
 *  0.13 s over 6 parts without). Quotes escaped as cutWebm does. */
export function ffconcatList(parts: { path: string; durationMs: number }[]): string {
  const quote = (f: string) => `'${f.replace(/'/g, "'\\''")}'`
  return ['ffconcat version 1.0', ...parts.flatMap(p => [`file ${quote(p.path)}`, `duration ${(p.durationMs / 1000).toFixed(3)}`])].join('\n') + '\n'
}

/** The joined file is as long as planned: within about a frame per join. */
export function withinJoinTolerance(actualMs: number, plannedMs: number, joins: number): boolean {
  return Math.abs(actualMs - plannedMs) <= 40 * joins + 40
}

/** VP9 levels by the largest picture they allow (luma samples). */
const VP9_LEVELS: [number, string][] = [
  [1280 * 720, '31'], [1920 * 1080, '41'], [2560 * 1440, '50'], [4096 * 2176, '51'],
]

/** The head encoder's settings: the source's codec, a VP9 level that fits the
 *  size, twice the recorder's bitrate (a head must not look softer than the
 *  copied video next to it), at most 40 Mb/s. */
export function headEncoderConfig(codecId: string, width: number, height: number, fps: number): {
  codec: string; width: number; height: number; bitrate: number; framerate: number; latencyMode: 'quality'
} {
  const area = width * height
  const level = VP9_LEVELS.find(([max]) => area <= max)?.[1] ?? '61'
  const codec = codecId === 'V_VP8' ? 'vp8' : `vp09.00.${level}.08`
  const bitrate = Math.min(40_000_000, 2 * computeVideoBitrate(width, height, fps))
  return { codec, width, height, bitrate, framerate: fps, latencyMode: 'quality' }
}
