// Make a MediaRecorder WebM seekable, losslessly, via a bundled ffmpeg.
//
// MediaRecorder emits a "streaming" WebM: the Segment has no Cues element (the
// timestamp→byte-offset seek index) and usually no Duration. The result plays
// from the start but the scrubber is dead in EVERY player (Lumia, VLC,
// browsers) — it's a property of the file, not the player.
//
// `ffmpeg -i in.webm -c copy out.webm` rebuilds the container with a proper
// SeekHead + Cues + Duration. `-c copy` means NO re-encode — the audio/video
// bitstream is untouched, only container metadata is rewritten — and ffmpeg
// streams both input and output from disk, so memory stays flat regardless of
// file size (unlike the previous in-memory ts-ebml remux, which ballooned a
// 200 MB recording to ~2 GB of RAM).
import { spawn, type ChildProcess } from 'child_process'
import { rename, unlink, writeFile } from 'fs/promises'
import { dirname, join, basename } from 'path'
import { app } from 'electron'
import { fpsFromFfmpegInfo } from '../shared/recording'
import { ffconcatList, withinJoinTolerance } from '../shared/exact-cut'
import { headAudioArgs, headMuxArgs, tailArgs, joinArgs } from './exact-cut-args'

/** Resolve the ffmpeg binary.
 *  - Packaged: the afterPack hook (build/embed-ffmpeg.cjs) places a per-arch
 *    binary in Resources. ffmpeg-static can't be used here because it only
 *    ships the build-host's arch, which would be wrong for the cross-arch
 *    installers.
 *  - Dev: ffmpeg-static's host-arch binary is exactly right. */
function resolveFfmpegPath(): string | null {
  if (app.isPackaged) {
    return join(process.resourcesPath, process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg')
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    return (require('ffmpeg-static') as string | null) ?? null
  } catch {
    return null
  }
}

/** Losslessly remux a WebM in place so it has a Cues seek index + Duration.
 *  Returns true on success. On any failure the original file is left intact
 *  (it still plays, just may not seek) — a recording is never lost. */
export async function remuxWebmInPlace(filePath: string): Promise<boolean> {
  const ffmpeg = resolveFfmpegPath()
  if (!ffmpeg) {
    console.warn('[ffmpeg] binary not found — skipping seekable remux')
    return false
  }

  // Write to a sibling temp file, then atomically replace, so an interrupted
  // ffmpeg can never leave a truncated recording at the real path.
  const tmp = join(dirname(filePath), `.${basename(filePath)}.remux.webm`)

  const ok = await new Promise<boolean>((resolve) => {
    const proc = spawn(
      ffmpeg,
      ['-y', '-i', filePath, '-c', 'copy', '-f', 'webm', tmp],
      { windowsHide: true },
    )
    let tail = ''
    proc.stderr.on('data', (d) => { tail = (tail + d.toString()).slice(-2000) })
    proc.on('error', (err) => { console.error('[ffmpeg] spawn failed', err); resolve(false) })
    proc.on('close', (code) => {
      if (code === 0) return resolve(true)
      console.error(`[ffmpeg] remux exited ${code}: ${tail.slice(-500)}`)
      resolve(false)
    })
  })

  if (!ok) {
    await unlink(tmp).catch(() => { /* nothing to clean */ })
    return false
  }
  try {
    await rename(tmp, filePath)
    return true
  } catch (err) {
    console.error('[ffmpeg] replacing original failed', err)
    await unlink(tmp).catch(() => { /* ignore */ })
    return false
  }
}

// ── Lossless trim ──────────────────────────────────────────────────────────
//
// `ffmpeg -ss S -i in.webm -t D -c copy out.webm` cuts by time WITHOUT
// decoding: compressed packets are copied straight from input to output, so
// memory stays at a few MB and CPU near zero regardless of clip length — the
// job is disk-bound, about as slow as a file copy. No chunking/buffering on
// our side is needed (or helpful: splitting would add a keyframe snap at every
// chunk boundary).
//
// Trade-off of stream copy: the output can only START on a keyframe, so ffmpeg
// begins at the keyframe at or before S. The clip may start slightly early but
// never drops requested footage. Recordings ask MediaRecorder for a keyframe
// every 0.5 s (RecorderHost, since 2026-12-01 for cuts; 1 s before) to keep
// that snap small.

export interface TrimResult {
  ok: boolean
  error?: string
  /** Output duration ffmpeg reported (ms). Longer than end−start when the
   *  start snapped back to an earlier keyframe. Undefined if unparseable. */
  outputDurationMs?: number
  /** The last 4000 characters of ffmpeg's log (exact cut: the join's
   *  timestamp warnings). */
  log?: string
}

/** Trims longer than this are treated as hung and killed. Stream copy runs at
 *  disk speed, so even multi-GB recordings finish well inside it. */
const TRIM_TIMEOUT_MS = 5 * 60 * 1000

// One trim at a time app-wide: a second request while one runs is rejected
// rather than queued, so a double-click can't start two disk-heavy copies.
let activeTrim: ChildProcess | null = null
let quitHookInstalled = false
// A cut with several pieces runs ffmpeg several times; this holds the whole
// job so no other trim slips in between two runs.
let cutJobRunning = false

export function isTrimRunning(): boolean {
  return activeTrim !== null || cutJobRunning
}

/** Container duration of a media file, read with `ffmpeg -i <file>` (demux
 *  only — works with the minimal build, which has no ffprobe). ffmpeg exits
 *  non-zero because no output is given; the header it prints is all we need.
 *
 *  NOTE: the progress `time=` stamp of the trim run itself is NOT usable for
 *  this — with stream copy it reports the requested length even when the cut
 *  snapped back to an earlier keyframe. The output's Duration header is the
 *  real length (verified: 4.0 s asked → 4.30 s file with 1 s keyframes,
 *  9.30 s file with a single keyframe at 0). */
async function probeDurationMs(ffmpeg: string, file: string): Promise<number | undefined> {
  return (await probeInfo(ffmpeg, file)).durationMs
}

/** What `ffmpeg -i` says about a file: its length, and its video stream's
 *  frame rate when the header names one. Both undefined when the file can't
 *  be read. */
async function probeInfo(ffmpeg: string, file: string): Promise<{ durationMs?: number; fps?: number }> {
  return new Promise((resolve) => {
    const proc = spawn(ffmpeg, ['-hide_banner', '-i', file], { windowsHide: true })
    let err = ''
    proc.stderr?.on('data', (d) => { if (err.length < 8000) err += d.toString() })
    const timer = setTimeout(() => { try { proc.kill('SIGKILL') } catch { /* ignore */ } }, 15_000)
    proc.on('error', () => { clearTimeout(timer); resolve({}) })
    proc.on('close', () => {
      clearTimeout(timer)
      const m = /Duration:\s*(\d+):(\d{2}):(\d{2}(?:\.\d+)?)/.exec(err)
      if (!m) return resolve({})
      const ms = (Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3])) * 1000
      resolve({ durationMs: Number.isFinite(ms) ? Math.round(ms) : undefined, fps: fpsFromFfmpegInfo(err) })
    })
  })
}

/** Length of a media file in ms from its Duration header, or undefined when
 *  ffmpeg is missing or the file has no readable header. */
export async function probeWebmDurationMs(file: string): Promise<number | undefined> {
  const ffmpeg = resolveFfmpegPath()
  if (!ffmpeg) return undefined
  return probeDurationMs(ffmpeg, file)
}

/** Length and (when the header names one) frame rate of a media file, from
 *  one ffmpeg run. `{}` when ffmpeg is missing or the file can't be read. */
export async function probeWebmInfo(file: string): Promise<{ durationMs?: number; fps?: number }> {
  const ffmpeg = resolveFfmpegPath()
  if (!ffmpeg) return {}
  return probeInfo(ffmpeg, file)
}

/** Losslessly cut [startMs, endMs) of `src` into a new file at `dst`. The
 *  source is never modified. Output goes to a sibling temp file first and is
 *  renamed into place only on success, so a failed/killed trim never leaves a
 *  truncated file at `dst`. */
export async function trimWebm(src: string, dst: string, startMs: number, endMs: number): Promise<TrimResult> {
  const ffmpeg = resolveFfmpegPath()
  if (!ffmpeg) return { ok: false, error: 'Video tools are missing from this install' }
  if (activeTrim) return { ok: false, error: 'Another trim is already running' }

  const tmp = join(dirname(dst), `.${basename(dst)}.trim.webm`)
  const sec = (ms: number) => (ms / 1000).toFixed(3)

  const result = await runTrimProcess(ffmpeg, [
    '-y',
    '-ss', sec(startMs),          // input-side seek: jumps via the Cues index, no decode
    '-i', src,
    '-t', sec(endMs - startMs),   // duration (unambiguous, unlike -to with input -ss)
    '-map', '0',                  // keep every stream (video + mic audio)
    '-c', 'copy',
    '-avoid_negative_ts', 'make_zero',
    '-f', 'webm',
    tmp,
  ], 'trim')

  if (!result.ok) {
    await unlink(tmp).catch(() => { /* nothing to clean */ })
    return result
  }
  try {
    await rename(tmp, dst)
  } catch (err) {
    console.error('[ffmpeg] moving trimmed file into place failed', err)
    await unlink(tmp).catch(() => { /* ignore */ })
    return { ok: false, error: 'Could not save the trimmed file' }
  }
  return { ok: true, outputDurationMs: await probeDurationMs(ffmpeg, dst) }
}

/** One ffmpeg run for a trim or a join: tracked as the active trim, killed
 *  after TRIM_TIMEOUT_MS or when the app quits. */
function runTrimProcess(ffmpeg: string, args: string[], label: string): Promise<TrimResult> {
  if (!quitHookInstalled) {
    quitHookInstalled = true
    // Never leave an orphan ffmpeg writing to disk after the app is gone.
    app.on('will-quit', () => { try { activeTrim?.kill('SIGKILL') } catch { /* ignore */ } })
  }
  return new Promise<TrimResult>((resolve) => {
    const proc = spawn(ffmpeg, args, { windowsHide: true })
    activeTrim = proc
    // Only the tail of stderr is kept: ffmpeg's progress output is unbounded
    // on long inputs and we only need the last lines for an error report.
    let tail = ''
    proc.stderr?.on('data', (d) => { tail = (tail + d.toString()).slice(-4000) })
    const timer = setTimeout(() => {
      console.error(`[ffmpeg] ${label} timed out, killing`)
      try { proc.kill('SIGKILL') } catch { /* ignore */ }
    }, TRIM_TIMEOUT_MS)
    proc.on('error', (err) => {
      clearTimeout(timer)
      console.error(`[ffmpeg] ${label} spawn failed`, err)
      resolve({ ok: false, error: 'Could not start the video tool' })
    })
    proc.on('close', (code, signal) => {
      clearTimeout(timer)
      if (code === 0) return resolve({ ok: true, log: tail })
      console.error(`[ffmpeg] ${label} exited ${code ?? signal}: ${tail.slice(-500)}`)
      resolve({ ok: false, error: signal ? 'Trim was cancelled' : 'Trim failed' })
    })
  }).finally(() => { activeTrim = null })
}

/** One ffmpeg run (exact cut: the raw video around a piece's start, head
 *  audio, mux, tails), tracked like a trim's. */
export async function runFfmpeg(args: string[], label: string): Promise<TrimResult> {
  const ffmpeg = resolveFfmpegPath()
  if (!ffmpeg) return { ok: false, error: 'Video tools are missing from this install' }
  if (activeTrim) return { ok: false, error: 'Another trim is already running' }
  return runTrimProcess(ffmpeg, args, label)
}

/** Whether a file has an audio stream (`ffmpeg -i` lists it); null when the
 *  file couldn't be read, so an exact cut falls back rather than guess (a
 *  wrong "no" would drop the sound from the whole file). */
export async function probeHasAudio(file: string): Promise<boolean | null> {
  const ffmpeg = resolveFfmpegPath()
  if (!ffmpeg) return null
  return new Promise((resolve) => {
    const proc = spawn(ffmpeg, ['-hide_banner', '-i', file], { windowsHide: true })
    let err = ''
    proc.stderr?.on('data', (d) => { if (err.length < 8000) err += d.toString() })
    const timer = setTimeout(() => { try { proc.kill('SIGKILL') } catch { /* ignore */ } }, 15_000)
    proc.on('error', () => { clearTimeout(timer); resolve(null) })
    proc.on('close', () => {
      clearTimeout(timer)
      if (!/Stream #\d+:\d+.*: Video:/.test(err)) return resolve(null)
      resolve(/Stream #\d+:\d+.*: Audio:/.test(err))
    })
  })
}

export interface CutResult {
  ok: boolean
  error?: string
  /** How far the first piece's start snapped back to its keyframe (ms). */
  firstSnapMs?: number
}

/** Losslessly keep `pieces` of `src` (each [startMs, endMs) of the original,
 *  in order) as one file at `dst` (2026-11-30, cuts). One piece is a plain
 *  trim. Several: each is trimmed to a hidden part file beside `dst` (each
 *  starts on its keyframe, like a trim), then ffmpeg's concat demuxer joins
 *  them with `-c copy`. Part files and the list are removed either way;
 *  `dst` appears only when everything worked. */
export async function cutWebm(src: string, dst: string, pieces: { startMs: number; endMs: number }[]): Promise<CutResult> {
  if (pieces.length === 0) return { ok: false, error: 'Nothing to keep' }
  if (isTrimRunning()) return { ok: false, error: 'Another trim is already running' }
  const snapOf = (r: TrimResult, p: { startMs: number; endMs: number }) =>
    r.outputDurationMs != null ? Math.max(0, r.outputDurationMs - (p.endMs - p.startMs)) : 0
  if (pieces.length === 1) {
    const r = await trimWebm(src, dst, pieces[0].startMs, pieces[0].endMs)
    return r.ok ? { ok: true, firstSnapMs: snapOf(r, pieces[0]) } : { ok: false, error: r.error }
  }
  const ffmpeg = resolveFfmpegPath()
  if (!ffmpeg) return { ok: false, error: 'Video tools are missing from this install' }

  cutJobRunning = true
  const dir = dirname(dst)
  const parts = pieces.map((_, i) => join(dir, `.${basename(dst)}.part${i}.webm`))
  const list = join(dir, `.${basename(dst)}.parts.txt`)
  const tmp = join(dir, `.${basename(dst)}.join.webm`)
  const cleanUp = () => Promise.all([...parts, list, tmp].map(f => unlink(f).catch(() => { /* not there */ })))
  try {
    let firstSnapMs = 0
    for (let i = 0; i < pieces.length; i++) {
      // trimWebm only refuses while ffmpeg itself runs (activeTrim), not
      // for this job, so the parts go through it.
      const r = await trimWebm(src, parts[i], pieces[i].startMs, pieces[i].endMs)
      if (!r.ok) { await cleanUp(); return { ok: false, error: r.error } }
      if (i === 0) firstSnapMs = snapOf(r, pieces[0])
    }
    // ffconcat list: one line per part, single quotes escaped the ffmpeg way.
    const quote = (f: string) => `'${f.replace(/'/g, "'\\''")}'`
    await writeFile(list, ['ffconcat version 1.0', ...parts.map(f => `file ${quote(f)}`)].join('\n') + '\n')
    const joined = await runTrimProcess(ffmpeg, [
      '-y', '-f', 'concat', '-safe', '0', '-i', list,
      '-map', '0', '-c', 'copy', '-f', 'webm', tmp,
    ], 'join')
    if (!joined.ok) { await cleanUp(); return { ok: false, error: joined.error } }
    try {
      await rename(tmp, dst)
    } catch (err) {
      console.error('[ffmpeg] moving the joined file into place failed', err)
      await cleanUp()
      return { ok: false, error: 'Could not save the trimmed file' }
    }
    await cleanUp()
    return { ok: true, firstSnapMs }
  } finally {
    cutJobRunning = false
  }
}

/** A part of an exact cut (2026-12-02, design/EXACT-CUT.md): a head (its
 *  re-encoded video from the editor window, from S to K; P is the keyframe
 *  before S, for the audio's seek) or a tail copied from the original. */
export type ExactPart =
  | { kind: 'head'; video: string; pMs: number; fromMs: number; toMs: number }
  | { kind: 'tail'; fromMs: number; toMs: number }

/** Keep `parts` of `src` as one file at `dst`, every piece starting to the
 *  frame: each head gets its audio copied exactly (S to K) and muxed in, each
 *  tail is copied from its keyframe, and the concat demuxer joins them with
 *  each part's planned length. Refuses a result whose length is off by more
 *  than about a frame per join, or whose join warned about timestamps; the
 *  caller then falls back to cutWebm. Work files are removed either way. */
export async function cutWebmExact(src: string, dst: string, parts: ExactPart[]): Promise<{ ok: boolean; error?: string }> {
  if (parts.length === 0) return { ok: false, error: 'Nothing to keep' }
  if (isTrimRunning()) return { ok: false, error: 'Another trim is already running' }
  const ffmpeg = resolveFfmpegPath()
  if (!ffmpeg) return { ok: false, error: 'Video tools are missing from this install' }
  cutJobRunning = true
  const dir = dirname(dst)
  const base = `.${basename(dst)}`
  const files: string[] = []
  const work = (name: string) => { const f = join(dir, `${base}.${name}`); files.push(f); return f }
  const cleanUp = () => Promise.all(files.map(f => unlink(f).catch(() => { /* not there */ })))
  try {
    const hasAudio = await probeHasAudio(src)
    if (hasAudio === null) return { ok: false, error: "Couldn't read the recording's streams" }
    const list: { path: string; durationMs: number }[] = []
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i]
      const out = work(`exact${i}.webm`)
      if (p.kind === 'head') {
        const audio = hasAudio ? work(`exact${i}.a.webm`) : null
        if (audio) {
          const a = await runTrimProcess(ffmpeg, headAudioArgs(src, audio, p.pMs, p.fromMs, p.toMs), 'exact audio')
          if (!a.ok) { await cleanUp(); return { ok: false, error: a.error } }
        }
        const m = await runTrimProcess(ffmpeg, headMuxArgs(p.video, audio, out), 'exact head')
        if (!m.ok) { await cleanUp(); return { ok: false, error: m.error } }
      } else {
        const t = await runTrimProcess(ffmpeg, tailArgs(src, out, p.fromMs, p.toMs), 'exact tail')
        if (!t.ok) { await cleanUp(); return { ok: false, error: t.error } }
      }
      list.push({ path: out, durationMs: p.toMs - p.fromMs })
    }
    const listFile = work('exact.txt')
    await writeFile(listFile, ffconcatList(list))
    const joined = work('exact.join.webm')
    const j = await runTrimProcess(ffmpeg, joinArgs(listFile, joined), 'exact join')
    if (!j.ok) { await cleanUp(); return { ok: false, error: j.error } }
    const planned = list.reduce((n, p) => n + p.durationMs, 0)
    const actual = await probeDurationMs(ffmpeg, joined)
    if (/non.?monoton/i.test(j.log ?? '') || actual === undefined || !withinJoinTolerance(actual, planned, list.length - 1)) {
      console.error(`[ffmpeg] exact join off: planned ${planned} ms, got ${actual} ms`)
      await cleanUp()
      return { ok: false, error: 'Exact cut came out wrong' }
    }
    try {
      await rename(joined, dst)
    } catch (err) {
      console.error('[ffmpeg] moving the exact cut into place failed', err)
      await cleanUp()
      return { ok: false, error: 'Could not save the trimmed file' }
    }
    await cleanUp()
    return { ok: true }
  } finally {
    cutJobRunning = false
  }
}
