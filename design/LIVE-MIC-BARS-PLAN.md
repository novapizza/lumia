# Live Mic Bars Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** While the Mic is on, the recording toolbar's Mic button shows five live pitch-band bars instead of its icon.

**Architecture:** The hidden recorder host (which owns the mic stream) runs an `AnalyserNode`, turns its frequency data into five band levels every 50 ms (pure maths in `shared/mic-bands.ts`) and sends them fire-and-forget to main, which forwards them to the toolbar window. The toolbar sets five bar heights through refs, outside React state.

**Tech Stack:** Electron 42 IPC, React 19, Web Audio `AnalyserNode`, Tailwind 4, `node --test`.

**Spec:** `design/LIVE-MIC-BARS.md`

## Global Constraints

- Bands (Hz): 100–210, 210–440, 440–920, 920–1920, 1920–4000. Level = loudest FFT bin in the band, mapped -90 dB → 0, -20 dB → 1, clamped.
- Analyser: `fftSize` 2048, `smoothingTimeConstant` 0.5. One reading every 50 ms.
- Bars: 5, 2px wide, x = 1 + 3i inside a 16×16 box, centred vertically, height = even number 2..14 (2 = rest, the flat dashed line). Colour `currentColor` (the button's `fg-secondary`, `fg` on hover). No transitions.
- Live in the countdown and while recording; flat while paused; flat when no reading for 200 ms. Mic off → `mic_off` icon as today; no mic → disabled `mic_off` as today. `OnStrip`, tooltip and aria labels unchanged.
- New IPC goes in three places (setup module, preload, `src/electron.d.ts`). Tested modules import nothing (Node type stripping).
- Branch `feat/live-mic-bars` off `origin/master`. **No commits**: Jasper says when to commit (the PR is squashed to one commit then).
- Code comments and UI text: no em-dashes, no ` · `.

## Review Focus

- **Mic toggled off mid-speech**: bars must not freeze at their last height; the toolbar swaps to `mic_off` at once, and back on starts flat until a reading arrives. (Task 3, stale timer + swap.)
- **Pause while talking**: bars go flat immediately on pause, even if a reading already in flight arrives after. (Task 3: `live` false wins over incoming levels.)
- **No mic permission / no mic device**: no analyser, no messages, no errors; button stays disabled `mic_off`. (Task 2: start only when `micStreamRef.current` has an audio track; wrapped in try.)
- **Cancel or stop during the countdown**: analyser and its timer stopped, `AudioContext` closed, no messages after teardown. (Task 2: stop in `teardownStreams`.)
- **Garbage over IPC** (wrong length, NaN): main forwards only arrays of 5 finite numbers; the toolbar clamps to 0..1 via `barHeight`. (Task 1 test for `barHeight` clamping; Task 2 main check.)

---

### Task 1: Band maths (`shared/mic-bands.ts`)

**Files:**
- Create: `shared/mic-bands.ts`
- Test: `tests/mic-bands.test.ts`

**Interfaces:**
- Produces:
  - `MIC_BAND_EDGES_HZ: readonly number[]` = `[100, 210, 440, 920, 1920, 4000]`
  - `MIC_FFT_SIZE = 2048`, `MIC_SMOOTHING = 0.5`, `MIC_READ_MS = 50`, `MIC_STALE_MS = 200`
  - `bandLevels(freqDb: Float32Array, sampleRate: number, fftSize: number): number[]` → 5 values 0..1. Band b covers bins `floor(edge[b] / hz)` .. `ceil(edge[b+1] / hz)` inclusive, `hz = sampleRate / fftSize`, clipped to the array. Level = `clamp((maxDb + 90) / 70, 0, 1)`; `-Infinity` / NaN → 0.
  - `barHeight(level: number): number` → `max(2, 2 * round(clamp(level, 0, 1) * 7))`; NaN → 2.

- [ ] **Step 1: Write the failing tests**

```ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bandLevels, barHeight, MIC_FFT_SIZE } from '../shared/mic-bands.ts'

const SR = 48000                                 // bin width 23.4375 Hz at fftSize 2048
const silent = () => new Float32Array(MIC_FFT_SIZE / 2).fill(-120)

test('silence: every band 0', () => {
  assert.deepEqual(bandLevels(silent(), SR, MIC_FFT_SIZE), [0, 0, 0, 0, 0])
  assert.deepEqual(bandLevels(new Float32Array(1024).fill(-Infinity), SR, 2048), [0, 0, 0, 0, 0])
})

test('a tone lands in its own band', () => {
  const f = silent(); f[6] = -20                 // ≈140 Hz
  assert.deepEqual(bandLevels(f, SR, 2048), [1, 0, 0, 0, 0])
  const g = silent(); g[128] = -20               // 3000 Hz
  assert.deepEqual(bandLevels(g, SR, 2048), [0, 0, 0, 0, 1])
})

test('the dB range: -90 → 0, -55 → 0.5, louder than -20 clamps to 1', () => {
  const f = silent(); f[6] = -55; f[30] = 0      // band 0 half, band 2 (≈700 Hz) full
  const l = bandLevels(f, SR, 2048)
  assert.equal(l[0], 0.5); assert.equal(l[2], 1)
})

test('outside 100 Hz to 4 kHz is ignored', () => {
  const f = silent(); f[2] = 0; f[200] = 0       // ≈47 Hz, ≈4.7 kHz
  assert.deepEqual(bandLevels(f, SR, 2048), [0, 0, 0, 0, 0])
})

test('bar heights: even, 2 at rest, 14 at full, clamped', () => {
  assert.equal(barHeight(0), 2)
  assert.equal(barHeight(0.05), 2)
  assert.equal(barHeight(0.5), 8)
  assert.equal(barHeight(1), 14)
  assert.equal(barHeight(3), 14)
  assert.equal(barHeight(-1), 2)
  assert.equal(barHeight(NaN), 2)
})
```

- [ ] **Step 2: Run, expect failure**

Run: `pnpm test` → FAIL, cannot find `shared/mic-bands.ts`.

- [ ] **Step 3: Implement `shared/mic-bands.ts`** per the Interfaces block. Header comment: what the bars are (spec › What), no imports.

- [ ] **Step 4: Run, expect pass**

Run: `pnpm test` → all pass, including the 5 new tests.

---

### Task 2: Recorder host measures and sends; main forwards

**Files:**
- Modify: `src/windows/recorder-host/RecorderHost.tsx` (mic acquired ~line 192; `teardownStreams` ~line 355)
- Modify: `electron/video.ts` (next to `ipcMain.handle('recorder:tick', …)` ~line 921)
- Modify: `electron/preload/index.ts` (recorder block ~line 256; toolbar block ~line 288)
- Modify: `src/electron.d.ts` (~line 198 and ~line 220)

**Interfaces:**
- Consumes: Task 1's `bandLevels`, `MIC_FFT_SIZE`, `MIC_SMOOTHING`, `MIC_READ_MS`.
- Produces:
  - preload `recorderLevels(levels: number[]): void` → `ipcRenderer.send('recorder:levels', levels)` (fire-and-forget, not invoke)
  - preload `onToolbarLevels(cb: (levels: number[]) => void)` → listens on `'toolbar:levels'`
  - main `ipcMain.on('recorder:levels', …)`: forwards to `sendToToolbar('toolbar:levels', levels)` only if `Array.isArray(levels) && levels.length === 5 && levels.every(Number.isFinite)`

- [ ] **Step 1: Branch**

Run: `git fetch origin && git switch -c feat/live-mic-bars origin/master` (untracked `design/LIVE-MIC-BARS*.md` come along).

- [ ] **Step 2: Add the IPC** in `video.ts`, preload and `electron.d.ts` (both methods optional `?:` in the d.ts like their neighbours).

- [ ] **Step 3: Recorder host.** A ref `bandsRef: { ctx: AudioContext; timer: ReturnType<typeof setInterval> } | null`. `startMicBands()` right after `micStreamRef.current = micStream` (only when the stream has an audio track; whole body in try/catch, no bars on failure): own `AudioContext` (`resume()`), `createMediaStreamSource(mic)` → analyser (`fftSize` / `smoothingTimeConstant` from Task 1), a `Float32Array(analyser.frequencyBinCount)`, and an interval every `MIC_READ_MS` that, when the mic track is `enabled` and `!pausedRef.current`, reads `getFloatFrequencyData` and calls `recorderLevels(bandLevels(buf, ctx.sampleRate, MIC_FFT_SIZE))`. `stopMicBands()` clears the timer and closes the context; call it first in `teardownStreams`.

- [ ] **Step 4: Type-check**

Run: `pnpm exec tsc --noEmit -p tsconfig.node.json && pnpm exec tsc --noEmit -p tsconfig.web.json` → no errors.

---

### Task 3: Toolbar draws the bars

**Files:**
- Create: `src/windows/recording-toolbar/MicBars.tsx`
- Modify: `src/windows/recording-toolbar/RecordingToolbar.tsx` (`micButton` ~line 270)

**Interfaces:**
- Consumes: Task 1's `barHeight`, `MIC_STALE_MS`; Task 2's `onToolbarLevels`.
- Produces: `export function MicBars({ live }: { live: boolean }): JSX.Element`

- [ ] **Step 1: `MicBars`.** A `relative w-4 h-4` box with five `absolute w-[2px] bg-current` spans at `left: 1 + 3i px`, 2px tall and centred at first. On mount subscribe `onToolbarLevels`; each message (ignored while `!live`) sets every span's `height` and `top` (`(16 - h) / 2`) through refs from `barHeight`, and re-arms a `MIC_STALE_MS` timeout that sets all back to 2px. When `live` turns false, set all to 2px at once. On unmount clear the timeout and `removeAllListeners('toolbar:levels')`. `aria-hidden`. No React state, no transition classes.

- [ ] **Step 2: Use it.** In `micButton`, `micAvailable && micEnabled` renders `<MicBars live={phase !== 'paused'} />` in place of the `mic` icon; otherwise the `mic_off` icon as now. Keep `OnStrip`, `data-tip`, `aria-*`.

- [ ] **Step 3: Type-check and tests**

Run: both `tsc --noEmit` commands from Task 2 and `pnpm test` → clean.

- [ ] **Step 4: Check in the dev app** (restart `pnpm dev`: main and preload changed). Red banner first per Jasper's screen-test rule if anything is captured. Record a region: Mic off shows `mic_off`; Mic on in the countdown shows a dashed line that moves when talking; recording moves; Pause goes flat and stays flat while talking; Resume moves again; Mic off mid-word swaps to `mic_off`; hover turns the bars `fg`. Light and dark theme.

- [ ] **Step 5: Open questions.** Add "Live mic bars: built, check Windows" under Built, not tested in `design/OPEN-QUESTIONS.md` until Jasper has seen it.
