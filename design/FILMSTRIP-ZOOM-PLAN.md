# Filmstrip zoom Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task (Jasper chose native: built in this session). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ⌘-scroll zooms the video trim bar's filmstrip around the pointer, plain scroll pans, a thin bar shows the stretch in view; everything on the strip draws and edits at the zoomed scale.

**Architecture:** A view (`startMs`, `spanMs`) lives in `TrimTrack`. All view maths sits in a new pure module (`src/lib/filmstrip-zoom.ts`, unit-tested). The two canvases paint only the stretch in view, laid out along the zoomed clip so panning slides them. Everything else on the track goes through one view-aware position helper.

**Tech Stack:** React 19, TypeScript, Tailwind 4, `node --test` with type stripping.

**Spec:** `design/FILMSTRIP-ZOOM.md`

## Global Constraints

- No commits unless Jasper asks (branch `feat/filmstrip-zoom` exists).
- No hover / transition / animation classes; no shadows; colours by role only (`line`, `line-strong`).
- Max zoom: one 3px waveform bar per `LEVEL_SLOT_MS` (50 ms) → `minSpanMs = trackWidthPx * 50 / 3`. Never zoom past full view (`spanMs <= durationMs`).
- Edge auto-scroll: the Dashboard's numbers, `EDGE = 48` px, `MAX_SCROLL_STEP = 24` px per frame.
- Tested modules must not import DOM or Electron; value imports use explicit `.ts` extensions.
- Type-check: `pnpm exec tsc --noEmit -p tsconfig.web.json` and `-p tsconfig.node.json`.

## Review Focus

- A clip shorter than the max zoom span (a few seconds): `zoomAt` returns the full view, no indicator.
- Window resized while zoomed: `minSpanMs` changes; the view is re-clamped, never past the clip's end.
- A new clip opened in the same editor: the view resets to full (`durationMs` change).
- Playback crossing the view's right edge: the view jumps so the playhead is at the left edge, not a smooth follow every frame.
- ⌘ held for the trash, then wheel: zoom wins, the trash hides while the wheel is moving (300 ms after the last event).

---

### Task 1: View maths

**Files:**
- Create: `src/lib/filmstrip-zoom.ts`
- Test: `tests/filmstrip-zoom.test.ts`

**Interfaces:**
- Produces:
  - `interface View { startMs: number; spanMs: number }`
  - `maxZoomSpanMs(trackWidthPx: number): number` (`trackWidthPx * LEVEL_SLOT_MS / 3`, import from `../../shared/audio-levels.ts`)
  - `fullView(durationMs: number): View`
  - `clampView(v: View, durationMs: number, minSpanMs: number): View` (span within `[min(minSpanMs, durationMs), durationMs]`, start within `[0, durationMs - span]`)
  - `isZoomed(v: View, durationMs: number): boolean` (`spanMs < durationMs - 0.5`)
  - `zoomAt(v: View, anchorMs: number, factor: number, durationMs: number, minSpanMs: number): View` (factor > 1 zooms in; `anchorMs` keeps its fraction across the view; clamped)
  - `panBy(v: View, deltaMs: number, durationMs: number): View`
  - `follow(v: View, ms: number, durationMs: number): View` (in view: same object; past the end: `startMs = ms`; before the start: `startMs = ms - spanMs`; clamped)
  - `visiblePart(fromMs: number, toMs: number, v: View): { fromMs: number; toMs: number } | null`
  - `stripLayout(trackWidthPx: number, heightPx: number, v: View, durationMs: number, tiles: number): { slots: number; slotPx: number; offsetPx: number; first: number; last: number }` (not zoomed: `slots = slotCount(...)` as today; zoomed: one slot per 16:9 tile of the zoomed content width `trackWidthPx * durationMs / spanMs`, uncapped; `offsetPx` = view start in content px; `first`/`last` the slots touching the view)
  - `waveformLayout(trackWidthPx: number, v: View, durationMs: number): { bars: number; offsetPx: number; first: number; last: number }` (bars over the content width at `x = 1 + 3i`, as `waveformGeometry`; `first`/`last` the bars touching the view)

- [ ] **Step 1: Write failing tests** in `tests/filmstrip-zoom.test.ts`:
  - `maxZoomSpanMs(1100)` ≈ `18333.33`
  - `zoomAt(fullView(480000), 240000, 2, 480000, 18000)` → `{ startMs: 120000, spanMs: 240000 }`; anchor at 0 keeps `startMs` 0
  - `zoomAt` past max → `spanMs === 18000`; zoom out past full → `fullView(480000)`
  - short clip: `zoomAt(fullView(5000), 2500, 4, 5000, 18000)` deep-equals `fullView(5000)`
  - `panBy({startMs: 0, spanMs: 60000}, -5000, 480000).startMs === 0`; to the end clamps at `420000`
  - `follow({startMs: 0, spanMs: 60000}, 61000, 480000).startMs === 61000`; `follow(..., 30000, ...)` returns the same object; backward from `{startMs: 100000,...}` to `90000` → `startMs 30000`
  - `clampView({startMs: 470000, spanMs: 60000}, 480000, 18000).startMs === 420000`
  - `visiblePart(10, 20, {startMs: 15, spanMs: 100})` → `{fromMs: 15, toMs: 20}`; fully outside → `null`
  - `stripLayout(1100, 60, fullView(480000), 480000, 20).slots === 11`, `offsetPx 0`; at `spanMs 48000` (10×): `slots === Math.ceil(11000 / (60 * 16 / 9))`, `first`/`last` cover only the view
  - `waveformLayout(1100, fullView(480000), 480000).bars === 366`; at 10× `bars === Math.floor((11000 - 1) / 3)`
- [ ] **Step 2:** `pnpm test` → the new file fails (module not found).
- [ ] **Step 3:** Implement `src/lib/filmstrip-zoom.ts` (imports `slotCount` from `./filmstrip.ts`, `LEVEL_SLOT_MS` from `../../shared/audio-levels.ts`).
- [ ] **Step 4:** `pnpm test` → all pass.

### Task 2: Paint the stretch in view

**Files:**
- Modify: `src/lib/filmstrip-build.ts` (`paintStrip`), `src/lib/waveform-paint.ts` (`paintWaveform`)

**Interfaces:**
- Consumes: `View`, `stripLayout`, `waveformLayout` (Task 1)
- Produces: `paintStrip(canvas, strip, widthPx, heightPx, view?: { v: View; durationMs: number })` and `paintWaveform(canvas, levels, widthPx, heightPx, view?: { v: View; durationMs: number })`. Without `view` both paint exactly as today.

- [ ] **Step 1:** `paintStrip`: with a view, draw slots `first..last` from `stripLayout`, slot `s` at content x `s * slotPx` shifted by `-offsetPx`, tile `tileForSlot(s, slots, strip.tiles)`.
- [ ] **Step 2:** `paintWaveform`: with a view, `barLevels(levels, bars)` over all bars from `waveformLayout`, geometry for bars `first..last` only, translated by `-offsetPx` (one extra `translate` on the context).
- [ ] **Step 3:** `pnpm exec tsc --noEmit -p tsconfig.web.json` → no errors.

### Task 3: Zoom in the trim bar

**Files:**
- Modify: `src/components/VideoTrimBar.tsx` (`TrimTrack`)

**Interfaces:**
- Consumes: everything from Tasks 1 and 2.

- [ ] **Step 1: View state.** `const [view, setView] = useState<View>(() => fullView(durationMs))`; reset to full when `durationMs` changes; re-clamp when `trackWidth` changes (`minSpanMs = maxZoomSpanMs(trackWidth)`). `pct(ms)` becomes `(ms - view.startMs) / view.spanMs * 100`; `msAt` the inverse. `minCutMs` uses `view.spanMs` instead of `durationMs`. Canvases pass `{ v: view, durationMs }`.
- [ ] **Step 2: Off-view drawing.** Dims, cut washes and frame bars use `visiblePart` (skip when null); handles, playhead, landing bracket render only when `view.startMs <= ms <= view.startMs + view.spanMs`. ⌘ trash and piece lengths sit over the middle of the piece's visible part. `squareLeft` also when `view.startMs > 0`, `squareRight` also when the view ends before `durationMs`.
- [ ] **Step 3: Wheel.** Native `wheel` listener (`passive: false`) on the TrimTrack wrapper. Zoom when `metaKey` (mac) / `ctrlKey` (Windows), or `ctrlKey` on mac (pinch): `factor = Math.exp(-deltaY * k)`, `k = 0.01` for a mac `ctrlKey` pinch, else `0.002`; anchor = `msAt(clientX)`; `preventDefault`. Else while zoomed: `panBy` by `(deltaX || deltaY)` px converted to ms; `preventDefault`. Else leave the event alone. A zoom sets `wheelZooming` true, cleared 300 ms after the last zoom event; the ⌘ trash and hot zone hide while it's true.
- [ ] **Step 4: Follow.** Effect on `currentMs`: when no drag is running, `setView(v => follow(v, currentMs, durationMs))`.
- [ ] **Step 5: Edge auto-scroll.** While `dragRef.current` is set and zoomed, a rAF loop: pointer (last `clientX`, kept in a ref by `onPointerMove`) within `EDGE` px of the strip's left / right end or past it pans by `ceil(MAX_SCROLL_STEP * min(1, depth / EDGE))` px a frame, then re-applies the drag at the pointer (latest `applyDrag` via a ref). Stops at the clip's ends and when the drag ends.
- [ ] **Step 6: Indicator.** While `isZoomed`: a 4px `rounded-full` thumb under the strip, centred in the bar's bottom padding (`top: TRACK_HEIGHT_PX + 9px` within the wrapper, inside the `px-4`), left / width from the view as a fraction of the clip, min width 16px; `bg-line`, `bg-line-strong` while dragged. Pointer down on the thumb drags it (pointer capture, pans by the pointer's ms delta at full-clip scale); pointer down beside it centres the view on that time. Its row is a 10px tall hit area so it's easy to catch.
- [ ] **Step 7:** `pnpm test`, both `tsc --noEmit` → pass.
- [ ] **Step 8: Check in the app.** `pnpm dev` (restart if it was running before the edits to shared files; renderer-only changes hot-reload). Open the 8 min recording: ⌘-scroll zooms around the pointer, scroll pans, indicator drags, Auto cut pieces separate, a handle drag past the edge scrolls, playback pages. Then Jasper looks.
