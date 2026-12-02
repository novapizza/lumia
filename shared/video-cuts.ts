/** Cuts in a recording (2026-11-30): stretches taken out of the middle of
 *  the trimmed clip, by hand (X) or suggested from the mic's levels
 *  (Auto cut, C). No imports: unit-tested, shared by the editor and main.
 *
 *  An edit is the trim (startMs..endMs of the original) plus its cuts; what's
 *  kept is the pieces between them. Main cuts each piece losslessly (it can
 *  only start on a keyframe, every 0.5 s) and joins them. */

/** A stretch taken out. `auto`: Auto cut made it (2026-12-02); a rerun
 *  rebuilds those and keeps the others (design/AUTO-CUT-REDO.md). */
export interface Cut {
  startMs: number
  endMs: number
  auto?: true
  /** A side whose handle the user dragged (2026-12-02): Auto cut leaves the
   *  silence against it alone instead of merging it into the cut. */
  pinStart?: true
  pinEnd?: true
}
/** Where Auto cut found the trim's edges before it moved them, and the hand
 *  cuts the move swallowed (beyond the new edge), so a rerun puts both back
 *  (code review, 2026-12-02). */
export interface AutoEdges extends EdgePins { startMs?: number; endMs?: number; startCuts?: Cut[]; endCuts?: Cut[] }
/** Edges the user set by hand (Jasper, 2026-12-02): Auto cut never moves
 *  them, and leaves silence right against them alone. */
export interface EdgePins { startPinned?: true; endPinned?: true }
export interface VideoEdit { startMs: number; endMs: number; cuts: Cut[] }

/** Shortest kept piece between or beside cuts: 0.25 s (2026-11-30; 0.5 s
 *  first). The whole trim stays at least 0.5 s (MIN_TRIM_SELECTION_MS in the
 *  trim bar, MIN_TRIM_MS in main). */
export const MIN_PIECE_MS = 250
/** Shortest cut, one minimum for every cut (Jasper, 2026-12-01): X makes
 *  cuts this long, a dragged cut handle keeps this far from the other, Auto
 *  cut makes them from pauses of SILENCE_MIN_MS less its padding, normalizeEdit
 *  drops shorter ones. History: 0.25 s, 1 s, 0.5 s (2026-11-30), this. */
export const MIN_CUT_MS = 250
/** A level in dBFS as a byte on shared/audio-levels.ts' scale
 *  (-50 dB = 0, 0 dB = 255). */
export function silenceByte(db: number): number {
  return Math.max(0, Math.min(255, Math.round((db + 50) / 50 * 255)))
}
/** The byte back in dBFS, for the threshold line's label. */
export function byteToDb(b: number): number {
  return -50 + (b / 255) * 50
}
/** silentCuts' default threshold: -40 dB, (-40 + 50) / 50 * 255 = 51. Auto
 *  cut uses each clip's own (autoThresholdByte) and the line the user drags. */
export const SILENCE_MAX_BYTE = 51
/** Auto cut's own threshold stays within these (2026-12-01)... */
export const AUTO_DB_MIN = -45
export const AUTO_DB_MAX = -25
/** ...and falls back to -30 dB when the clip shows no clear gap between
 *  noise and voice: groups closer than 10 dB, or one group only (Jasper,
 *  2026-12-01; -40 first). */
const AUTO_FALLBACK_DB = -30
const AUTO_MIN_GAP_DB = 10
/** ...for at least 0.5 s (Jasper, 2026-12-01; 1 s before)... */
export const SILENCE_MIN_MS = 500
/** ...keeping 0.1 s of it next to the sound on each side (Jasper,
 *  2026-12-01, a try; 0.25 s before, 0.05 s tried). */
export const SILENCE_PAD_MS = 100
/** One level per 50 ms (audio-levels' LEVEL_SLOT_MS). */
const SLOT_MS = 50
/** A blip as long as the padding (in slots, at least one) inside a silence
 *  doesn't split it: a click or a breath a hair over the line broke a 1.08 s
 *  pause into two too short to cut (2026-12-01). Never longer than the
 *  padding, so speech starting right after a blip is never cut into. */
export const SILENCE_BLIP_SLOTS = Math.max(1, Math.floor(SILENCE_PAD_MS / SLOT_MS))

/** The edit made tidy: cuts inside the trim, sorted, overlapping ones and
 *  ones closer than MIN_PIECE_MS merged, a cut within MIN_PIECE_MS of the
 *  start or end moved into that edge, then ones under MIN_CUT_MS dropped. An edit
 *  whose cuts would leave nothing keeps its trim without the cuts. */
export function normalizeEdit(e: VideoEdit): VideoEdit {
  let startMs = Math.round(e.startMs)
  let endMs = Math.round(e.endMs)
  const clamped = e.cuts
    .map((c): Cut => ({
      startMs: Math.max(startMs, Math.round(c.startMs)), endMs: Math.min(endMs, Math.round(c.endMs)),
      ...(c.auto ? { auto: true as const } : {}), ...(c.pinStart ? { pinStart: true as const } : {}), ...(c.pinEnd ? { pinEnd: true as const } : {}),
    }))
    .filter(c => c.endMs > c.startMs)
    .sort((a, b) => a.startMs - b.startMs)
  // Join first, then drop what's still too short: a short cut beside others
  // (a removed small piece, 2026-11-30) must join them, not vanish.
  let cuts: Cut[] = []
  for (const c of clamped) {
    const last = cuts[cuts.length - 1]
    if (last && c.startMs - last.endMs < MIN_PIECE_MS) {
      // The merged cut ends where the later-ending part does, with its pin.
      if (c.endMs > last.endMs) {
        last.endMs = c.endMs
        if (c.pinEnd) last.pinEnd = true
        else delete last.pinEnd
      } else if (c.endMs === last.endMs && c.pinEnd) last.pinEnd = true
      // Marked only when every part was Auto cut's: hand work stays hand work.
      if (!c.auto) delete last.auto
    } else cuts.push({ ...c })
  }
  while (cuts.length && cuts[0].startMs - startMs < MIN_PIECE_MS) startMs = cuts.shift()!.endMs
  while (cuts.length && endMs - cuts[cuts.length - 1].endMs < MIN_PIECE_MS) endMs = cuts.pop()!.startMs
  cuts = cuts.filter(c => c.endMs - c.startMs >= MIN_CUT_MS)
  if (endMs - startMs < MIN_PIECE_MS) return { startMs: Math.round(e.startMs), endMs: Math.round(e.endMs), cuts: [] }
  return { startMs, endMs, cuts }
}

/** What's kept: the pieces between the trim's edges and the cuts, in order. */
export function keptPieces(e: VideoEdit): Cut[] {
  const n = normalizeEdit(e)
  const out: Cut[] = []
  let from = n.startMs
  for (const c of n.cuts) { out.push({ startMs: from, endMs: c.startMs }); from = c.endMs }
  out.push({ startMs: from, endMs: n.endMs })
  return out
}

/** Take kept piece `index` out (Cmd + its delete button, 2026-11-30): it
 *  joins the cuts beside it, or moves the trim's start or end. Null for the
 *  only piece: something is always kept. */
export function removePiece(e: VideoEdit, index: number): VideoEdit | null {
  const pieces = keptPieces(e)
  const p = pieces[index]
  if (!p || pieces.length <= 1) return null
  return normalizeEdit({ ...e, cuts: [...e.cuts, p] })
}

export function keptLengthMs(e: VideoEdit): number {
  return keptPieces(e).reduce((sum, p) => sum + p.endMs - p.startMs, 0)
}

/** The cut a time falls in (its start included, its end not). */
export function cutAt(cuts: Cut[], ms: number): Cut | undefined {
  return cuts.find(c => ms >= c.startMs && ms < c.endMs)
}

/** The cut a time falls in or sits on an edge of: X takes that cut back,
 *  and a click in a cut leaves the playhead on its edge (snapOutOfCut). */
export function cutAtOrEdge(cuts: Cut[], ms: number): Cut | undefined {
  return cuts.find(c => ms >= c.startMs && ms <= c.endMs)
}

/** A time in a cut moved out of it: to the edge `dir` points at (a frame
 *  step), else the nearer edge (a tie goes back to the cut's start); any
 *  other time as it is. The playhead never stands inside a cut, as it never
 *  stands outside the trim. */
export function snapOutOfCut(cuts: Cut[], ms: number, dir?: 'back' | 'forward'): number {
  const c = cutAt(cuts, ms)
  if (!c) return ms
  if (dir) return dir === 'forward' ? c.endMs : c.startMs
  return ms - c.startMs <= c.endMs - ms ? c.startMs : c.endMs
}

/** X near a handle: closer than this to a cut (either side) or to the
 *  trim's start or end, X moves that handle to the playhead instead of
 *  making a new cut: the smallest piece, MIN_PIECE_MS (Jasper, 2026-11-30;
 *  0.5 s first). Before a cut a new one also needs room for itself. */
export const NEAR_HANDLE_MS = MIN_PIECE_MS

/** X at `ms`. Closer than NEAR_HANDLE_MS to the handle behind it (a cut's end,
 *  the trim's start) or ahead of it (a cut's start, the trim's end): the
 *  nearer of those moves to `ms` (a tie goes behind). Else a new cut, `lenMs`
 *  long (the track's two cut handles in ms), at least MIN_CUT_MS, leaving at
 *  least MIN_PIECE_MS before the next handle; without room for that, the
 *  handle ahead moves to `ms`. Null when `ms` isn't in a kept piece. */
export function addCutAt(e: VideoEdit, ms: number, lenMs = MIN_CUT_MS): VideoEdit | null {
  const n = normalizeEdit(e)
  const piece = keptPieces(n).find(p => ms >= p.startMs && ms < p.endMs)
  if (!piece) return null
  const behind = ms - piece.startMs
  const ahead = piece.endMs - ms
  const moveBehind = () => piece.startMs === n.startMs
    ? normalizeEdit({ ...n, startMs: ms })
    : normalizeEdit({ ...n, cuts: n.cuts.map(c => c.endMs === piece.startMs ? { startMs: c.startMs, endMs: ms } : c) })
  const moveAhead = () => piece.endMs === n.endMs
    ? normalizeEdit({ ...n, endMs: ms })
    : normalizeEdit({ ...n, cuts: n.cuts.map(c => c.startMs === piece.endMs ? { startMs: ms, endMs: c.endMs } : c) })
  if (behind < NEAR_HANDLE_MS || ahead < NEAR_HANDLE_MS) return behind <= ahead ? moveBehind() : moveAhead()
  // No room for a whole cut and a MIN_PIECE_MS piece before the next handle:
  // that handle moves here instead (the cut grows back, or the trim ends).
  if (ahead < MIN_CUT_MS + MIN_PIECE_MS) return moveAhead()
  // A new cut, never so long that the piece left before the next handle is
  // under MIN_PIECE_MS, or it would be merged into that cut (a long clip's
  // 12px of track can be more than MIN_CUT_MS).
  const end = Math.min(ms + Math.max(MIN_CUT_MS, lenMs), piece.endMs - MIN_PIECE_MS)
  return normalizeEdit({ ...n, cuts: [...n.cuts, { startMs: ms, endMs: end }] })
}

/** The clip's own silence threshold (Jasper, 2026-12-01; a global setting
 *  before): the trim's levels split into two groups, room noise and voice,
 *  at the split that sets them furthest apart (Otsu's method on the bytes'
 *  histogram). Several splits do equally well when there's a gap with no
 *  levels in it; the middle of that gap is taken. Kept within AUTO_DB_MIN
 *  to AUTO_DB_MAX; no clear gap gives AUTO_FALLBACK_DB. */
export function autoThresholdByte(levels: Uint8Array, startMs: number, endMs: number): number {
  const fallback = silenceByte(AUTO_FALLBACK_DB)
  const from = Math.max(0, Math.floor(startMs / SLOT_MS))
  const to = Math.min(levels.length, Math.ceil(endMs / SLOT_MS))
  const hist = new Array<number>(256).fill(0)
  let n = 0, sum = 0
  for (let i = from; i < to; i++) { hist[levels[i]]++; n++; sum += levels[i] }
  let best = 0, lo = -1, hi = -1, gap = 0
  let w0 = 0, s0 = 0
  for (let t = 0; t < 255; t++) {
    w0 += hist[t]; s0 += t * hist[t]
    const w1 = n - w0
    if (w0 === 0 || w1 === 0) continue
    const m0 = s0 / w0, m1 = (sum - s0) / w1
    const v = w0 * w1 * (m1 - m0) ** 2
    if (v > best) { best = v; lo = hi = t; gap = m1 - m0 }
    else if (v === best) hi = t
  }
  if (best <= 0 || gap < silenceByte(-50 + AUTO_MIN_GAP_DB)) return fallback
  const t = Math.round((lo + hi) / 2)
  return Math.max(silenceByte(AUTO_DB_MIN), Math.min(silenceByte(AUTO_DB_MAX), t))
}

/** Auto cut's suggestions: every stretch of the trim at or below `maxByte`
 *  (the setting's silenceByte; SILENCE_MAX_BYTE by default) for at least SILENCE_MIN_MS, less SILENCE_PAD_MS where
 *  it meets sound (none against the trim's edges). Not normalized: hand them
 *  to normalizeEdit with the edit's own cuts. */
export function silentCuts(levels: Uint8Array, startMs: number, endMs: number, maxByte = SILENCE_MAX_BYTE): Cut[] {
  const out: Cut[] = []
  let runFrom = -1
  const close = (runEndMs: number) => {
    const a = Math.max(startMs, runFrom * SLOT_MS)
    const b = Math.min(endMs, runEndMs)
    runFrom = -1
    if (b - a < SILENCE_MIN_MS) return
    const cut = { startMs: a > startMs ? a + SILENCE_PAD_MS : a, endMs: b < endMs ? b - SILENCE_PAD_MS : b }
    if (cut.endMs > cut.startMs) out.push(cut)
  }
  for (let i = 0; i < levels.length; i++) {
    const quiet = levels[i] <= maxByte
    if (quiet && runFrom < 0) runFrom = i
    else if (!quiet && runFrom >= 0) {
      // A short blip with silence after it: the silence goes on.
      let j = i
      while (j < levels.length && j - i <= SILENCE_BLIP_SLOTS && levels[j] > maxByte) j++
      if (j < levels.length && j - i <= SILENCE_BLIP_SLOTS) { i = j; continue }
      close(i * SLOT_MS)
    }
  }
  // The recorder's levels can stop a little before the file does (22 ms on
  // a real clip, 2026-12-01): a silence still open where they end reaches
  // the clip's end when less than a piece is missing, or its padding plus
  // that gap left a silent last piece.
  if (runFrom >= 0) {
    const dataEnd = levels.length * SLOT_MS
    close(endMs - dataEnd < MIN_PIECE_MS ? Math.max(endMs, dataEnd) : dataEnd)
  }
  return out
}

/** What Auto cut starts from when it runs again: the hand cuts only, and the
 *  edges where they were before Auto cut moved them. */
export function autoBase(e: VideoEdit, edges?: AutoEdges): VideoEdit {
  return {
    startMs: edges?.startMs ?? e.startMs,
    endMs: edges?.endMs ?? e.endMs,
    cuts: [...(edges?.startCuts ?? []), ...e.cuts.filter(c => !c.auto), ...(edges?.endCuts ?? [])],
  }
}

/** Auto cut on `base` at the line `byte`: its silences marked and added, the
 *  edit tidied; `autoEdges` holds base's edge for each side that moved. */
export function autoCutEdit(base: VideoEdit, levels: Uint8Array, byte: number, pins: EdgePins = {}): { edit: VideoEdit; autoEdges?: AutoEdges } {
  // A silence that would move a pinned edge, or merge into a cut's pinned
  // side (within a piece of it), stays.
  const touchesPin = (c: Cut) => base.cuts.some(h =>
    (h.pinStart && c.startMs < h.startMs && c.endMs > h.startMs - MIN_PIECE_MS) ||
    (h.pinEnd && c.endMs > h.endMs && c.startMs < h.endMs + MIN_PIECE_MS))
  const found = silentCuts(levels, base.startMs, base.endMs, byte)
    .filter(c => !(pins.startPinned && c.startMs - base.startMs < MIN_PIECE_MS) && !(pins.endPinned && base.endMs - c.endMs < MIN_PIECE_MS))
    .filter(c => !touchesPin(c))
    .map(c => ({ ...c, auto: true as const }))
  const edit = normalizeEdit({ ...base, cuts: [...base.cuts, ...found] })
  // Hand cuts the moved edges swallowed lie wholly outside the new trim.
  const swallowed = (keep: (c: Cut) => boolean) => base.cuts.filter(c => !c.auto && keep(c)).map(c => ({ startMs: c.startMs, endMs: c.endMs }))
  const startCuts = swallowed(c => c.endMs <= edit.startMs)
  const endCuts = swallowed(c => c.startMs >= edit.endMs)
  const autoEdges: AutoEdges = {
    ...(pins.startPinned ? { startPinned: true as const } : edit.startMs !== Math.round(base.startMs) ? { startMs: Math.round(base.startMs), ...(startCuts.length ? { startCuts } : {}) } : {}),
    ...(pins.endPinned ? { endPinned: true as const } : edit.endMs !== Math.round(base.endMs) ? { endMs: Math.round(base.endMs), ...(endCuts.length ? { endCuts } : {}) } : {}),
  }
  return { edit, ...(Object.keys(autoEdges).length ? { autoEdges } : {}) }
}

/** After a hand edit: a side whose edge moved keeps no remembered place and
 *  is pinned (the new place is the user's); the other side stays as it was.
 *  Undefined when nothing is left. */
export function keepAutoEdges(edges: AutoEdges | undefined, before: VideoEdit, after: VideoEdit): AutoEdges | undefined {
  const e = edges ?? {}
  const side = (moved: boolean, at?: number, cuts?: Cut[], pinned?: true, key: 'start' | 'end' = 'start'): AutoEdges =>
    moved ? { [`${key}Pinned`]: true }
      : { ...(at !== undefined ? { [`${key}Ms`]: at, ...(cuts ? { [`${key}Cuts`]: cuts } : {}) } : {}), ...(pinned ? { [`${key}Pinned`]: true } : {}) }
  const kept: AutoEdges = {
    ...side(before.startMs !== after.startMs, e.startMs, e.startCuts, e.startPinned, 'start'),
    ...side(before.endMs !== after.endMs, e.endMs, e.endCuts, e.endPinned, 'end'),
  }
  return Object.keys(kept).length ? kept : undefined
}
