/* The exact video cut's ffmpeg commands (2026-12-02, design/EXACT-CUT.md),
   as argument lists for the bundled minimal ffmpeg (matroska + concat
   demuxers, webm + matroska muxers, no codecs). No Electron import:
   unit-tested. Checked on the shipped binary by scripts/check-exact-cut.ts.

   S a piece's start, E its end, P the keyframe at or before S, K the first
   keyframe after S. */

import { EXTRACT_REACH_MS } from '../shared/exact-cut.ts'
export { EXTRACT_REACH_MS }

const sec = (ms: number) => (ms / 1000).toFixed(3)

/** The video from P (where an input seek to S lands) to `untilMs`, packets
 *  copied with the source's own timestamps, for the editor window to decode
 *  and re-encode. */
export function extractVideoArgs(src: string, dst: string, sMs: number, untilMs: number): string[] {
  return [
    // -to with the absolute end: with -copyts an output -t counts from 0 and
    // drops every packet (seen on the shipped ffmpeg, 2026-12-02).
    '-y', '-ss', sec(sMs), '-i', src, '-to', sec(untilMs), '-map', '0:v', '-c', 'copy',
    '-copyts', '-avoid_negative_ts', 'disabled', '-f', 'webm', dst,
  ]
}

/** The head's audio, S to K exactly: an input seek to the keyframe P (fast),
 *  then the cut on the output side, packet by packet (20 ms Opus). */
export function headAudioArgs(src: string, dst: string, pMs: number, sMs: number, kMs: number): string[] {
  return [
    '-y', '-ss', sec(pMs), '-i', src, '-ss', sec(sMs - pMs), '-t', sec(kMs - sMs), '-map', '0:a?', '-vn', '-c', 'copy',
    '-f', 'webm', dst,
  ]
}

/** The re-encoded head video and its audio in one part (video alone when
 *  the recording has no sound). -copyts keeps each at its own time: without
 *  it the mux moved the audio's first packet to 0, so a head's sound ran up
 *  to one Opus packet (60 ms in Lumia's recordings) ahead of its picture
 *  (code review, 2026-12-02). */
export function headMuxArgs(video: string, audio: string | null, dst: string): string[] {
  return audio
    ? ['-y', '-i', video, '-i', audio, '-map', '0:v', '-map', '1:a?', '-c', 'copy', '-copyts', '-f', 'webm', dst]
    : ['-y', '-i', video, '-map', '0:v', '-c', 'copy', '-copyts', '-f', 'webm', dst]
}

/** K to E copied, as trimWebm cuts: K is a keyframe, so the copy starts
 *  exactly there. */
export function tailArgs(src: string, dst: string, kMs: number, eMs: number): string[] {
  return [
    '-y', '-ss', sec(kMs), '-i', src, '-t', sec(eMs - kMs), '-map', '0', '-c', 'copy',
    '-avoid_negative_ts', 'make_zero', '-f', 'webm', dst,
  ]
}

/** All parts joined, as cutWebm joins its pieces. -nostats: the progress
 *  lines could push a timestamp warning out of the log tail that
 *  cutWebmExact checks. */
export function joinArgs(list: string, dst: string): string[] {
  return ['-y', '-nostats', '-f', 'concat', '-safe', '0', '-i', list, '-map', '0', '-c', 'copy', '-f', 'webm', dst]
}
