# Auto cut, run again: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (Jasper: native). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turning Auto cut on again rebuilds from the hand cuts and the trim edges as they were before Auto cut moved them, so a lower line takes cuts away and gives edges back; marks, edges and the line's level are saved with the trim.

**Architecture:** Pure rules in `shared/video-cuts.ts` (marks survive `normalizeEdit`, `autoBase`, `autoCutEdit`, `keepAutoEdges`), unit-tested. The editor keeps `autoEdges` / `autoByte` beside the cuts and sends them with Trim; main validates and saves them in `trim`.

**Tech Stack:** TypeScript, React 19, Electron IPC, `node --test`.

**Spec:** `design/AUTO-CUT-REDO.md`

## Global Constraints

- `Cut` gains `auto?: true`; `trim` gains `autoEdges?: { startMs?: number; endMs?: number }` and `autoByte?: number` (integer 0 to 255).
- A merged cut is marked only when every cut merged into it was.
- Marks alone never make the trim dirty (`cutsKey` unchanged).
- No commits unless Jasper asks. Tested modules: no Electron, `.ts` value imports.

## Review Focus

- Reopening a trimmed clip and turning Auto cut on: the line starts at the saved level, the base has the saved edges.
- An X cut made after Auto cut survives a rerun at a lower line.
- Dragging a trim edge after Auto cut moved it: a rerun keeps the dragged place.
- Reset (snap back to the applied trim) restores marks, edges and level too; removing the trim clears them.
- Old trims (no marks, no `autoEdges`): every cut counts as a hand cut, as before.

---

### Task 1: The rules

**Files:** Modify `shared/video-cuts.ts`; Test `tests/video-cuts.test.ts`

**Interfaces — Produces:**
- `Cut { startMs: number; endMs: number; auto?: true }`
- `interface AutoEdges { startMs?: number; endMs?: number }`
- `normalizeEdit` keeps `auto` on cuts it doesn't merge; a merged cut keeps it only if all parts had it.
- `autoBase(e: VideoEdit, edges?: AutoEdges): VideoEdit` (unmarked cuts only; `edges.startMs ?? e.startMs`, `edges.endMs ?? e.endMs`)
- `autoCutEdit(base: VideoEdit, levels: Uint8Array, byte: number): { edit: VideoEdit; autoEdges?: AutoEdges }` (`normalizeEdit` of base plus `silentCuts` marked `auto: true`; `autoEdges` holds base's edge for each side the result moved, undefined when neither moved)
- `keepAutoEdges(edges: AutoEdges | undefined, before: VideoEdit, after: VideoEdit): AutoEdges | undefined` (a side whose edge changed by hand loses its remembered place; undefined when none left)

- [ ] **Step 1: Failing tests:**
  - `normalizeEdit(edit(0, 10000, [[2000, 3000, auto], [5000, 6000]]))` keeps the first marked, the second not; merging `[2000, 3000, auto]` with `[3100, 4000]` gives one unmarked cut; two marked give a marked one.
  - `autoBase({ 1000, 8000, cuts: [auto 2000–3000, hand 5000–6000] }, { endMs: 9000 })` → `{ 1000, 9000, [5000–6000] }`.
  - Rerun: levels quiet 2–4 s and 8–10 s (clip 10 s, loud elsewhere), plus a hand cut 5.5–6 s: `autoCutEdit` at a byte above both quiet stretches → two marked cuts and the end moved before 10 s with `autoEdges.endMs === 10000`; then `autoCutEdit(autoBase(result.edit, result.autoEdges), levels, 0)` (nothing counts as silence) → only the hand cut and `endMs === 10000`.
  - `keepAutoEdges({ startMs: 0, endMs: 10000 }, edit(500, 9000), edit(800, 9000))` → `{ endMs: 10000 }`; both changed → `undefined`.
- [ ] **Step 2:** `pnpm test` → fails. **Step 3:** implement. **Step 4:** passes.

### Task 2: Editor and main

**Files:** Modify `src/windows/editor/Editor.tsx`, `electron/video.ts`, `electron/types.ts`, `src/types.ts`, `electron/preload/index.ts`, `src/electron.d.ts`

**Interfaces — Consumes:** Task 1.

- [ ] **Step 1: Editor state** `autoEdges` / `autoByte` beside `cuts`: loaded from the applied trim wherever `setCuts(appliedTrim?.cuts ?? [])` runs (open, Reset's snap back); cleared when the trim is removed. Auto cut on: base `autoBase({ sel, cuts }, autoEdges)`, line at `autoByte ?? autoThresholdByte(...)`; each line move `autoCutEdit(base, levels, byte)` → sel, cuts, `autoEdges`, `autoByte`. Hand edits (bar's `onChange` / `onCutsChange`, D / F, X, ⌘ trash) pass through `keepAutoEdges(autoEdges, before, after)`.
- [ ] **Step 2: Trim** sends `{ autoEdges, autoByte }` as `video:trim`'s 7th argument (`meta`); main keeps a cut's `auto` only when it is `true`, `autoEdges` sides only when finite and inside 0..original length, `autoByte` only as an integer 0..255, and saves them in `trim`. `VideoTrim` / `HistoryItem.trim` types gain them.
- [ ] **Step 3:** `pnpm test`, both `tsc --noEmit` → pass.
- [ ] **Step 4: In the app** (Jasper; `pnpm dev` restart, main changed): Auto cut at a high line, Trim, reopen, Auto cut on: line where it was; lower it: cuts go, a moved end comes back; an X cut made before stays.
