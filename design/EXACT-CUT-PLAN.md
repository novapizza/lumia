# Exact video cut Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (Jasper's choice: native, built in this session) to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every kept piece of a trim starts at its handle to the frame: each piece's start up to the next keyframe is re-encoded with WebCodecs in the main window, the rest copied, joined with the bundled ffmpeg; any failure falls back to today's keyframe cut with a "Cut to the nearest keyframe" toast.

**Architecture:** Pure, unit-tested parts in `shared/` (WebM reader / writer, piece planning, ffconcat list, encoder settings) and `electron/exact-cut-args.ts` (the ffmpeg argument lists). Main runs ffmpeg (extract the raw video around each start, head audio, tails, join) and keeps a job per trim in `electron/video.ts`. The renderer (`src/lib/exact-cut.ts`) decodes / encodes the heads and the Editor drives the flow with an abort signal (leaving the editor cancels).

**Tech Stack:** Electron 42 (Chromium WebCodecs `VideoDecoder` / `VideoEncoder`), TypeScript, the minimal LGPL ffmpeg (matroska + concat demuxers, webm / matroska muxers, no codecs), `node --test`.

**Spec:** `design/EXACT-CUT.md`

## Global Constraints

- No new npm dependency, no change to the bundled ffmpeg's components (`build/build-minimal-ffmpeg-*.sh` untouched). Every ffmpeg command must run on `/Applications/Lumia.app/Contents/Resources/ffmpeg` (the 3.1.0 minimal build); dev's `ffmpeg-static` is a superset and doesn't prove it.
- Video codecs: the source's own, VP9 (`V_VP9`) or VP8 (`V_VP8`, the recorder's fallback mimes). Audio is never re-encoded.
- Fallback toast, exact text: `Cut to the nearest keyframe` (kind `warning`, icon `cut`).
- Progress toast: `Trimming (n of m)` (kind `progress`), no " · ".
- Exactness check after the join: video duration within `40 ms × joins + 40 ms` of the plan, and no `Non-monotonous DTS` / `non monotonically increasing dts` in the join's log; else fallback.
- Leaving the editor while heads are made cancels: decoders / encoders closed, the job's temp files removed, nothing saved.
- Temp files: hidden (`.` prefix) beside the target in the save folder; removed when the job ends, is cancelled, or the app quits.
- `trim.exact: true` on rows trimmed exactly; an applied trim without it keeps Trim enabled.
- Tested modules import no Electron and use `.ts` extensions on value imports. No commits unless Jasper asks.

## Review Focus

- A recording without audio (Mic never on): head parts have no audio stream; the join must not fail on it.
- A piece shorter than one keyframe gap (whole piece is head, no tail), and a piece whose start is exactly a keyframe (no head).
- An old recording (VP8, or keyframes 1 to 1.7 s apart): longer heads still within the extract's reach.
- Cancel mid-way (Back to the Dashboard while "Trimming (3 of 7)"): no file written, no temp files left, no stale toast.
- Re-trim of an applied keyframe-cut trim: Trim enabled without moving a handle; afterwards `exact: true` and Trim disabled.

---

### Task 1: WebM reader and writer

**Files:**
- Create: `shared/webm.ts`, `tests/webm.test.ts`, `tests/fixtures/tiny-vp9.webm` (made once with dev's ffmpeg-static: `-f lavfi -i testsrc=size=64x36:rate=30 -t 2 -c:v libvpx-vp9 -g 15 -f webm`, a few KB)

**Interfaces:**
- Produces:
  - `interface WebmBlock { track: number; timeMs: number; keyframe: boolean; data: Uint8Array }`
  - `interface WebmVideoTrack { trackNumber: number; codecId: string; width: number; height: number; codecPrivate?: Uint8Array; colour?: Uint8Array /* the raw Colour element body, copied as is */ }`
  - `readWebm(bytes: Uint8Array): { timecodeScaleNs: number; video: WebmVideoTrack | null; blocks: WebmBlock[] }` (SimpleBlock and BlockGroup › Block, no lacing needed; unknown-size Segment / Cluster tolerated; times in ms from Cluster Timecode + block offset × scale)
  - `writeWebmVideo(o: { codecId: string; width: number; height: number; codecPrivate?: Uint8Array; colour?: Uint8Array; durationMs: number; frames: { timeMs: number; keyframe: boolean; data: Uint8Array }[] }): Uint8Array` (EBML header DocType `webm`, Segment of known size, Info with TimecodeScale 1 000 000 and Duration, one video track 1, a new Cluster whenever a block's offset would pass 32 767 ms, SimpleBlocks with the keyframe flag)

- [ ] **Step 1: Failing tests:** `readWebm` on the fixture: `video.codecId === 'V_VP9'`, `width 64`, `height 36`, first block keyframe, keyframes at 0 and about every 500 ms, block times strictly increasing; round trip: `readWebm(writeWebmVideo({... frames}))` returns the same frames, times and keyframe flags, `codecPrivate` and `colour` bytes equal; a frame at 40 000 ms lands in a second cluster with its time intact.
- [ ] **Step 2:** `pnpm test` → fails (module missing).
- [ ] **Step 3:** Implement `shared/webm.ts` (EBML variable-length ids / sizes, unsigned and float elements).
- [ ] **Step 4:** `pnpm test` → passes.

### Task 2: Piece planning, ffconcat list, encoder settings

**Files:**
- Create: `shared/exact-cut.ts`, `tests/exact-cut.test.ts`
- Modify: `shared/recording.ts` (move `computeVideoBitrate` and its three constants here from `src/windows/recorder-host/RecorderHost.tsx`, which then imports it)

**Interfaces:**
- Consumes: `WebmBlock` (Task 1)
- Produces:
  - `keyframesAround(blocks: WebmBlock[], sMs: number, eMs: number): { pMs: number; kMs: number | null } | null` (P: last keyframe at or before S, null result when there is none; K: first keyframe after S and before E, else null)
  - `planPiece(sMs: number, eMs: number, pMs: number, kMs: number | null): { head?: { fromMs: number; toMs: number }; tail?: { fromMs: number; toMs: number } }` (S == P: tail only; K null: head S..E only; else both)
  - `ffconcatList(parts: { path: string; durationMs: number }[]): string` (`ffconcat version 1.0`, `file '<path>'` with ffmpeg quote escaping as `cutWebm` does, then `duration <s.mmm>`)
  - `withinJoinTolerance(actualMs: number, plannedMs: number, joins: number): boolean` (`|actual − planned| ≤ 40 × joins + 40`)
  - `headEncoderConfig(codecId: string, width: number, height: number, fps: number): VideoEncoderConfig`-shaped plain object `{ codec: string; width; height; bitrate: number; framerate: number; latencyMode: 'quality' }` (`V_VP8` → `'vp8'`; `V_VP9` → `vp09.00.<level>.08`, level 31 up to 1280×720, 41 up to 1920×1080, 50 up to 2560×1440, 51 up to 4096×2176, else 61; bitrate `2 × computeVideoBitrate(width, height, fps)`, capped at 40 Mb/s)

- [ ] **Step 1: Failing tests:** keyframes `[0, 500, 1000]`: `keyframesAround(..., 600, 2000)` → `{ pMs: 500, kMs: 1000 }`; S 500 → `{ pMs: 500, kMs: 1000 }`; E 900 → `kMs: null`. `planPiece(600, 2000, 500, 1000)` → head 600..1000, tail 1000..2000; `planPiece(500, 2000, 500, 1000)` → tail only; `planPiece(600, 900, 500, null)` → head only. `ffconcatList` output for a path with a `'` matches `cutWebm`'s escaping and has `duration 0.400`. `withinJoinTolerance(13880, 13750, 5)` true, `(14100, 13750, 5)` false. `headEncoderConfig('V_VP9', 3840, 2160, 30).codec === 'vp09.00.51.08'`, `('V_VP8', …).codec === 'vp8'`, bitrate = 2 × the recorder's, capped.
- [ ] **Step 2:** `pnpm test` → fails.
- [ ] **Step 3:** Implement; RecorderHost imports `computeVideoBitrate` from `shared/recording.ts`.
- [ ] **Step 4:** `pnpm test` and `tsc --noEmit -p tsconfig.web.json` → pass.

### Task 3: ffmpeg argument lists, checked on the shipped ffmpeg

**Files:**
- Create: `electron/exact-cut-args.ts` (no Electron import), `tests/exact-cut-args.test.ts`, `scripts/check-exact-cut.sh` (manual check; not run by `pnpm test`)

**Interfaces:**
- Produces (each returns the argv after `ffmpeg`):
  - `extractVideoArgs(src: string, dst: string, sMs: number, untilMs: number): string[]` (`-y -ss S -i src -t (until−S) -map 0:v -c copy -copyts -avoid_negative_ts disabled -f webm dst`: video only, source timestamps kept, starts at P)
  - `headAudioArgs(src: string, dst: string, pMs: number, sMs: number, kMs: number): string[]` (`-y -ss P -i src -ss (S−P) -t (K−S) -map 0:a? -vn -c copy -f webm dst`)
  - `headMuxArgs(video: string, audio: string | null, dst: string): string[]` (video `-map 0:v`, audio `-map 1:a` when given, `-c copy -f webm`)
  - `tailArgs(src: string, dst: string, kMs: number, eMs: number): string[]` (as `trimWebm`'s, from K)
  - `joinArgs(list: string, dst: string): string[]` (as `cutWebm`'s join)
  - `EXTRACT_REACH_MS = 4000` (beyond the longest gap seen, 1.7 s)

- [ ] **Step 1: Failing tests:** each builder's exact argv for fixed inputs (seconds with 3 decimals, as `trimWebm`).
- [ ] **Step 2:** `pnpm test` → fails. **Step 3:** implement. **Step 4:** passes.
- [ ] **Step 5:** `scripts/check-exact-cut.sh <recording> <S> <E>`: runs extract → (heads made by dev's ffmpeg-static libvpx in place of WebCodecs) → head audio → mux → tail → join with `/Applications/Lumia.app/Contents/Resources/ffmpeg`, then prints the joined duration vs plan and any monotonic warnings. Run on `~/Pictures/Lumia/recording-2026-12-01-10-01-37.webm` with the three spike pieces. Expected: duration within tolerance (13.75 s ± 0.28 s), no warnings, `-copyts` extract's first block at P (2128, 4180, 9886).

### Task 4: Main: the job, IPC and the exact join

**Files:**
- Modify: `electron/ffmpeg-remux.ts` (export `runFfmpeg(args, label): Promise<{ ok: boolean; error?: string; log: string }>` over `runTrimProcess`, which keeps its stderr tail for the monotonic check, honouring `cutJobRunning`; add `cutWebmExact`), `electron/video.ts`, `electron/types.ts`, `src/types.ts`, `electron/preload/index.ts`, `src/electron.d.ts`

**Interfaces:**
- Consumes: Tasks 2 and 3.
- Produces (IPC, all `isAllowedPath`-checked, inputs validated like `video:trim`):
  - `video:exact-prep(historyId: string, starts: { sMs: number; eMs: number }[]) → { ok: true; jobId: string; sources: { index: number; path: string }[] } | { ok: false; error: string }` (one `extractVideoArgs` run per start, `untilMs = min(E, S + EXTRACT_REACH_MS)`)
  - `video:exact-head(jobId: string, index: number, kMs: number | null, pMs: number, bytes: Uint8Array | null) → { ok: boolean }` (writes the head video, or records "no head" when bytes is null; bytes ≤ 64 MB)
  - `video:exact-cancel(jobId: string) → void` (removes the job's files)
  - `video:trim(..., cuts, exactJobId?: string)` → adds `exact: boolean` to its result. With a complete job: `cutWebmExact(original, dst, parts)`; if that fails or misses the tolerance, `cutWebm` as today with `exact: false`. Row: `trim.exact: true` and `actualStartMs = startMs` when exact.
  - `VideoTrim` / `HistoryItem.trim` gain `exact?: boolean`.
  - Jobs: a `Map` in `video.ts`; each holds its temp paths; dropped on trim end, cancel, a new prep for the same row, and `will-quit`.
- [ ] **Step 1:** `tsc --noEmit` on both configs and `pnpm test` → pass (no unit test reaches main's Electron code; Task 3's script proved the commands).

### Task 5: Renderer: make the heads

**Files:**
- Create: `src/lib/exact-cut.ts`

**Interfaces:**
- Consumes: Tasks 1 to 4.
- Produces: `makeExactJob(historyId: string, pieces: { startMs: number; endMs: number }[], o: { signal: AbortSignal; onProgress: (done: number, total: number) => void }): Promise<string>` (resolves the job id when every head is sent; rejects on any failure or abort, after `video:exact-cancel`).
  - Per source: `fetch(mediaUrl(path))` (`src/lib/filmstrip-build.ts`), `readWebm`, `keyframesAround`, `planPiece`. With a head: `VideoDecoder` configured from the track (`vp8`, or `vp09.00.51.08` checked with `isConfigSupported`, `codedWidth` / `codedHeight`, `description` = CodecPrivate if any) decodes blocks from P to before K; frames with `timestamp ≥ S` go to a `VideoEncoder` (`headEncoderConfig`, `isConfigSupported` first, refusal = failure), the first with `keyFrame: true`; every `VideoFrame` closed; output times shifted to start at 0; `writeWebmVideo` (copying `codecPrivate` from the encoder's decoder config and the source's `colour`); `videoExactHead`. Progress counts sources.
  - One source at a time; `signal` checked between frames and sources.
- [ ] **Step 1:** `tsc --noEmit -p tsconfig.web.json` → pass.

### Task 6: Editor: drive it, cancel, fallback, redo

**Files:**
- Modify: `src/windows/editor/Editor.tsx`

- [ ] **Step 1:** `applyTrim` (not for Reset / whole-clip): `AbortController` in a ref; `toast('Trimming (0 of m)', { kind: 'progress' })`; `makeExactJob(...)` with `onProgress` updating the toast; then `videoTrim(..., cuts, jobId)`. A rejected `makeExactJob` (not aborted) → `videoTrim` without a job. Result `exact === false` after an attempt → `toast('Cut to the nearest keyframe', { kind: 'warning', icon: 'cut' })` instead of the success toast (the clipboard copy still runs). Aborted → nothing saved, `dismissToast()`.
- [ ] **Step 2:** Unmount (Back, window close) aborts the controller.
- [ ] **Step 3:** The trim bar is `disabled` while `trimBusy`; `trimDirty` is also true when `appliedTrim && !appliedTrim.exact`.
- [ ] **Step 4:** `pnpm test`, both `tsc` → pass.
- [ ] **Step 5: In the app** (`pnpm dev`, restart: main changed): on the 49 s clip, Auto cut at -27 dB, Trim → no fallback toast; then measure the file with Task 3's silence comparison (each cut removes what it planned within one frame). Cancel by Back mid-way on the 9-minute clip: no `.…` files left in `~/Pictures/Lumia`. Then Jasper looks.
