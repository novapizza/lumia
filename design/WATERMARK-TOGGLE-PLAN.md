# Watermark Toggle Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A switch in Settings that turns the Lumia watermark off for new images and recordings.

**Architecture:** One boolean setting, `addWatermark` (default `true`), read in main at the two places the mark is applied: the image path in `electron/capture.ts` skips `applyWatermarkToImage`, and the `recorder:get-watermark` handler in `electron/video.ts` returns `null` (the recorder already treats `null` as no mark). A pure helper in `shared/watermark.ts` reads the setting, so a store from an older build (no key) counts as on.

**Tech Stack:** Electron main + React renderer, electron-store, `node --test` with type stripping.

**Spec:** the short design Jasper approved in chat, 2026-12-02 (below, under Global Constraints). Background: plain switch chosen over an unlock code; codes and paid removal parked.

## Global Constraints

- Branch `feat/watermark-toggle` off `master`, in its own worktree (the `feat/exact-cut` checkout stays put).
- Row in "Settings › General › Capturing and recording", directly after "Copy to clipboard".
- Label: `Add watermark`. Description: `Marks new images and recordings with the Lumia logo.`
- Default on. A missing key (older store) means on.
- New files only: saved images and recordings keep their mark. Read at capture time (images) and at recording start (video); flipping it mid-recording doesn't change that recording.
- No change to the watermark's look, no codes, no payment.
- Tested modules import by value with explicit `.ts` extensions.
- Commits: no Claude attribution lines.

## Review Focus

1. Store written by an older build has no `addWatermark` key: images and recordings stay watermarked. Pinned by the `watermarkOn` test (missing key → true).
2. A non-boolean value sent to `settings:set` (`'false'`, `0`, `null`) must not be stored. Guard in the handler; checked by reading the diff (handler isn't unit-testable).
3. Toggle off, then a scroll capture and an extension capture: both unstamped (they share `capture.ts`'s one stamping call; check in the dev app).
4. Toggle changed while a recording runs: that recording keeps what it started with (the recorder fetches marks once at start; check by reading `RecorderHost.tsx:187`, no change needed).
5. Clipboard copy and editor open with the toggle off get the unstamped image (they use the same `img` below the stamping call; check in the dev app).

---

### Task 1: `addWatermark` setting, wired to images, recordings and Settings

**Files:**
- Modify: `shared/watermark.ts` (add helper)
- Modify: `electron/settings.ts` (`AppSettings` ~line 86, defaults ~line 191, `getSettings` copy ~line 294)
- Modify: `electron/index.ts:2588-2600` (`settings:set` guard)
- Modify: `electron/capture.ts:1052`
- Modify: `electron/video.ts:832`
- Modify: `src/electron.d.ts:36`, `src/windows/settings/Settings.tsx` (type ~36, defaults ~60, load ~248, row after "Copy to clipboard" ~595)
- Test: `tests/watermark-setting.test.ts`

**Interfaces:**
- Produces: `watermarkOn(s: { addWatermark?: unknown }): boolean` in `shared/watermark.ts`; setting key `addWatermark: boolean`.

- [ ] **Step 1: Write the failing test** `tests/watermark-setting.test.ts`

```ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { watermarkOn } from '../shared/watermark.ts'

test('watermark is on unless the setting is false', () => {
  assert.equal(watermarkOn({ addWatermark: true }), true)
  assert.equal(watermarkOn({ addWatermark: false }), false)
})

test('a store from an older build (no key) keeps the watermark', () => {
  assert.equal(watermarkOn({}), true)
})
```

- [ ] **Step 2: Run it, expect FAIL**

Run: `pnpm test`
Expected: FAIL, `watermarkOn` is not exported.

- [ ] **Step 3: Add `watermarkOn` to `shared/watermark.ts`**

`s.addWatermark !== false`, with a one-line comment naming the two callers.

- [ ] **Step 4: Run tests, expect PASS**

Run: `pnpm test`
Expected: all pass.

- [ ] **Step 5: Setting in main**

`electron/settings.ts`: `addWatermark: boolean` in `AppSettings` with a short doc comment (Settings › General, 2026-12-02, images + recordings, new files only), `addWatermark: true` in defaults, copied in `getSettings` next to `copyAfterCapture`.
`electron/index.ts` `settings:set`: `if (key === 'addWatermark' && typeof value !== 'boolean') return`.

- [ ] **Step 6: Apply it**

`electron/capture.ts:1052`: `const img = watermarkOn(getSettings()) ? applyWatermarkToImage(base, scale) : base`. Update the comment above it.
`electron/video.ts:832`: handler returns `null` when `!watermarkOn(getSettings())`, else `getWatermarkMarks()`.

- [ ] **Step 7: Settings row**

`src/electron.d.ts` and `Settings.tsx` type: `addWatermark: boolean`. Defaults: `true`. Load: `addWatermark: s.addWatermark !== false`. Row after "Copy to clipboard", same shape as its neighbours:
label `Add watermark`, description `Marks new images and recordings with the Lumia logo.`, `Toggle` calling `update('addWatermark', v)` and `setSetting('addWatermark', v)`, `label="Add watermark"`. Short JSX comment naming where it's read (capture.ts, video.ts).

- [ ] **Step 8: Type-check and test**

Run: `pnpm test && npx tsc --noEmit -p tsconfig.node.json && npx tsc --noEmit -p tsconfig.web.json`
Expected: tests pass, both type-checks print nothing.

- [ ] **Step 9: Check in the dev app** (main changed, so restart `pnpm dev`)

Toggle off: a region capture, a scroll capture and a short region recording come out without the mark; the clipboard copy too. Toggle on: the mark is back. Restart: the toggle keeps its state.

- [ ] **Step 10: Commit**

```bash
git add shared/watermark.ts electron/settings.ts electron/index.ts electron/capture.ts electron/video.ts src/electron.d.ts src/windows/settings/Settings.tsx tests/watermark-setting.test.ts
git commit -m "feat(settings): switch to turn the watermark off"
```
