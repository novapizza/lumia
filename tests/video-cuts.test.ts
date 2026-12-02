import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  normalizeEdit, keptPieces, keptLengthMs, removePiece, cutAt, NEAR_HANDLE_MS, cutAtOrEdge, snapOutOfCut, addCutAt, silentCuts,
  MIN_PIECE_MS, MIN_CUT_MS, SILENCE_MAX_BYTE, silenceByte, autoThresholdByte, AUTO_DB_MIN, AUTO_DB_MAX,
  autoBase, autoCutEdit, keepAutoEdges,
} from '../shared/video-cuts.ts'

const edit = (startMs: number, endMs: number, cuts: [number, number][] = []) =>
  ({ startMs, endMs, cuts: cuts.map(([a, b]) => ({ startMs: a, endMs: b })) })

test('no cuts: one piece, the trim itself', () => {
  assert.deepEqual(keptPieces(edit(1000, 9000)), [{ startMs: 1000, endMs: 9000 }])
  assert.equal(keptLengthMs(edit(1000, 9000)), 8000)
})

test('cuts split the kept part into pieces, in order', () => {
  const e = edit(0, 10000, [[6000, 7000], [2000, 3000]])
  assert.deepEqual(keptPieces(e), [
    { startMs: 0, endMs: 2000 }, { startMs: 3000, endMs: 6000 }, { startMs: 7000, endMs: 10000 },
  ])
  assert.equal(keptLengthMs(e), 8000)
})

test('overlapping cuts merge, and so do cuts closer than a piece', () => {
  assert.deepEqual(normalizeEdit(edit(0, 10000, [[2000, 4000], [3000, 5000]])).cuts, [{ startMs: 2000, endMs: 5000 }])
  assert.deepEqual(normalizeEdit(edit(0, 10000, [[2000, 4000], [4000 + MIN_PIECE_MS - 1, 6000]])).cuts, [{ startMs: 2000, endMs: 6000 }])
  assert.equal(normalizeEdit(edit(0, 10000, [[2000, 4000], [4000 + MIN_PIECE_MS, 6000]])).cuts.length, 2)
})

test('a cut reaching the start or end moves that edge instead', () => {
  assert.deepEqual(normalizeEdit(edit(1000, 9000, [[1200, 3000]])), edit(3000, 9000))
  assert.deepEqual(normalizeEdit(edit(1000, 9000, [[0, 3000]])), edit(3000, 9000))
  assert.deepEqual(normalizeEdit(edit(1000, 9000, [[7000, 8800]])), edit(1000, 7000))
})

test('cuts outside the trim are dropped, cuts under 0.25 s too', () => {
  assert.deepEqual(normalizeEdit(edit(1000, 9000, [[9500, 9900], [4000, 4200]])), edit(1000, 9000))
})

test('a 0.25 s cut is kept: one minimum for every cut (2026-12-01)', () => {
  assert.deepEqual(normalizeEdit(edit(1000, 9000, [[4000, 4250]])), edit(1000, 9000, [[4000, 4250]]))
})

test('a cut that would remove everything leaves the trim alone', () => {
  assert.deepEqual(normalizeEdit(edit(1000, 9000, [[500, 9500]])), edit(1000, 9000))
})

test('cutAt: the cut a time falls in, start included, end not', () => {
  const cuts = edit(0, 10000, [[2000, 3000]]).cuts
  assert.deepEqual(cutAt(cuts, 2000), { startMs: 2000, endMs: 3000 })
  assert.deepEqual(cutAt(cuts, 2999), { startMs: 2000, endMs: 3000 })
  assert.equal(cutAt(cuts, 3000), undefined)
  assert.equal(cutAt(cuts, 1999), undefined)
})

test('addCutAt: a 0.25 s cut from the playhead, kept inside its piece', () => {
  assert.equal(MIN_CUT_MS, 250)
  assert.deepEqual(addCutAt(edit(0, 10000), 4000)?.cuts, [{ startMs: 4000, endMs: 4250 }])
  // longer when the track asks for more (its two handles' width in ms), never shorter
  assert.deepEqual(addCutAt(edit(0, 10000), 4000, 1400)?.cuts, [{ startMs: 4000, endMs: 5400 }])
  assert.deepEqual(addCutAt(edit(0, 10000), 4000, 100)?.cuts, [{ startMs: 4000, endMs: 4250 }])
  // no room for 0.25 s + a 0.25 s piece before the end: the end moves
  assert.deepEqual(addCutAt(edit(0, 10000), 9800), edit(0, 9800))
  assert.deepEqual(addCutAt(edit(0, 10000), 9600), edit(0, 9600))
  // nor before the next cut: it joins it
  assert.deepEqual(addCutAt(edit(0, 10000, [[5000, 6000]]), 4900), edit(0, 10000, [[4900, 6000]]))
  // in a cut or outside the trim: nothing
  assert.equal(addCutAt(edit(0, 10000, [[4000, 6000]]), 5000), null)
  assert.equal(addCutAt(edit(1000, 9000), 500), null)
})

test('silentCuts: a quiet stretch, padded 0.1 s', () => {
  // 50 ms slots: loud 0..1 s, quiet 1..3 s, loud 3..4 s
  const levels = new Uint8Array(80).fill(200)
  levels.fill(SILENCE_MAX_BYTE, 20, 60)
  assert.deepEqual(silentCuts(levels, 0, 4000), [{ startMs: 1100, endMs: 2900 }])
})

test('silentCuts: a 0.5 s pause gives a 0.3 s cut (0.1 s kept each side)', () => {
  const levels = new Uint8Array(80).fill(200)
  levels.fill(10, 20, 30)                       // quiet 1..1.5 s
  assert.deepEqual(silentCuts(levels, 0, 4000), [{ startMs: 1100, endMs: 1400 }])
})

test('silentCuts: under 0.5 s is kept; louder than the threshold is not silence', () => {
  const levels = new Uint8Array(80).fill(200)
  levels.fill(10, 20, 29)                       // 0.45 s quiet
  levels.fill(SILENCE_MAX_BYTE + 1, 50, 75)     // 1.25 s just above the threshold
  assert.deepEqual(silentCuts(levels, 0, 4000), [])
})

test('silentCuts: a blip as long as the padding (100 ms) inside a silence does not split it', () => {
  // A real clip (2026-12-01): a 1.08 s pause with one slot a hair above the line.
  const one = new Uint8Array(80).fill(200)
  one.fill(10, 20, 60)
  one[40] = SILENCE_MAX_BYTE + 1
  assert.deepEqual(silentCuts(one, 0, 4000), [{ startMs: 1100, endMs: 2900 }])
  const two = new Uint8Array(80).fill(200)
  two.fill(10, 20, 60)
  two.fill(200, 40, 42)
  assert.deepEqual(silentCuts(two, 0, 4000), [{ startMs: 1100, endMs: 2900 }])
})

test('silentCuts: sound longer than the padding splits a silence, so a word is never cut into', () => {
  const levels = new Uint8Array(80).fill(200)
  levels.fill(10, 20, 60)                        // quiet 1..3 s
  levels.fill(200, 40, 43)                       // 150 ms of sound at 2 s
  assert.deepEqual(silentCuts(levels, 0, 4000), [
    { startMs: 1100, endMs: 1900 }, { startMs: 2250, endMs: 2900 },
  ])
})

test('silentCuts: no padding against the trim edges, and only inside the trim', () => {
  const levels = new Uint8Array(100).fill(0)     // 5 s of silence
  levels.fill(200, 40, 60)                       // talking 2..3 s
  assert.deepEqual(silentCuts(levels, 500, 5000), [
    { startMs: 500, endMs: 1900 }, { startMs: 3100, endMs: 5000 },
  ])
})

test('snapOutOfCut: a time in a cut goes to the nearer kept edge', () => {
  const cuts = edit(0, 10000, [[2000, 3000]]).cuts
  assert.equal(snapOutOfCut(cuts, 2400), 2000)
  assert.equal(snapOutOfCut(cuts, 2600), 3000)
  assert.equal(snapOutOfCut(cuts, 2500), 2000)   // a tie goes back
  assert.equal(snapOutOfCut(cuts, 1500), 1500)   // outside: untouched
})

test('cutAtOrEdge: also the cut a time sits on the edge of', () => {
  const cuts = edit(0, 10000, [[2000, 3000]]).cuts
  assert.deepEqual(cutAtOrEdge(cuts, 3000), { startMs: 2000, endMs: 3000 })
  assert.deepEqual(cutAtOrEdge(cuts, 2000), { startMs: 2000, endMs: 3000 })
  assert.equal(cutAtOrEdge(cuts, 3001), undefined)
})

test('snapOutOfCut with a direction: a step lands past the cut that way', () => {
  const cuts = edit(0, 10000, [[2000, 3000]]).cuts
  assert.equal(snapOutOfCut(cuts, 2100, 'forward'), 3000)
  assert.equal(snapOutOfCut(cuts, 2900, 'back'), 2000)
  assert.equal(snapOutOfCut(cuts, 1500, 'forward'), 1500)
})

test('removePiece: a kept piece becomes part of the cuts', () => {
  const e = edit(0, 10000, [[2000, 3000], [6000, 7000]])
  assert.deepEqual(removePiece(e, 1), edit(0, 10000, [[2000, 7000]]))   // the middle joins both cuts
  assert.deepEqual(removePiece(e, 0), edit(3000, 10000, [[6000, 7000]])) // the first moves the start
  assert.deepEqual(removePiece(e, 2), edit(0, 6000, [[2000, 3000]]))    // the last moves the end
  assert.equal(removePiece(edit(0, 10000), 0), null)                    // the only piece stays
})

test('X before a cut: 0.5 s or more away makes a new cut, closer moves its start', () => {
  assert.equal(MIN_PIECE_MS, 250)
  assert.deepEqual(addCutAt(edit(0, 10000, [[5000, 6000]]), 4500)?.cuts, [{ startMs: 4500, endMs: 4750 }, { startMs: 5000, endMs: 6000 }])
  assert.deepEqual(addCutAt(edit(0, 10000, [[5000, 6000]]), 4510)?.cuts, [{ startMs: 4510, endMs: 6000 }])
})

test('X near a handle (under 0.25 s) moves it to the playhead; 0.25 s after one makes a new cut', () => {
  assert.equal(NEAR_HANDLE_MS, 250)
  const e = edit(0, 10000, [[2000, 3000]])
  assert.deepEqual(addCutAt(e, 3200)?.cuts, [{ startMs: 2000, endMs: 3200 }])                                   // after: its end comes forward
  assert.deepEqual(addCutAt(e, 3250)?.cuts, [{ startMs: 2000, endMs: 3000 }, { startMs: 3250, endMs: 3500 }])   // 0.25 s after: a new cut
  assert.deepEqual(addCutAt(e, 1600)?.cuts, [{ startMs: 1600, endMs: 3000 }])                                   // before, no room: its start goes back
  assert.deepEqual(addCutAt(edit(0, 10000), 9600), edit(0, 9600))                                               // the trim's end
  assert.deepEqual(addCutAt(edit(0, 10000), 200), edit(200, 10000))                                             // the trim's start
  assert.deepEqual(addCutAt(edit(0, 10000), 250)?.cuts, [{ startMs: 250, endMs: 500 }])
})

test('X between two near cuts', () => {
  const e = edit(0, 10000, [[2000, 3000], [3800, 5000]])
  assert.deepEqual(addCutAt(e, 3200)?.cuts, [{ startMs: 2000, endMs: 3200 }, { startMs: 3800, endMs: 5000 }])   // near the first
  assert.deepEqual(addCutAt(e, 3600)?.cuts, [{ startMs: 2000, endMs: 3000 }, { startMs: 3600, endMs: 5000 }])   // near the second
  assert.deepEqual(addCutAt(e, 3400)?.cuts, [{ startMs: 2000, endMs: 3000 }, { startMs: 3400, endMs: 5000 }])   // no room for a cut: the one ahead
})

test('a new cut the track asks to be longer still leaves 0.25 s before the next cut', () => {
  const e = edit(0, 28651, [[11998, 13000]])
  assert.deepEqual(addCutAt(e, 10000, 1300)?.cuts, [{ startMs: 10000, endMs: 11300 }, { startMs: 11998, endMs: 13000 }])
  assert.deepEqual(addCutAt(e, 10500, 1300)?.cuts, [{ startMs: 10500, endMs: 11748 }, { startMs: 11998, endMs: 13000 }])
})

test('removePiece: a 0.25 s piece between two cuts joins them', () => {
  assert.deepEqual(removePiece(edit(0, 10000, [[2000, 3000], [3250, 4000]]), 1), edit(0, 10000, [[2000, 4000]]))
})

test('silenceByte: dB to a byte on the levels scale', () => {
  assert.equal(silenceByte(-40), SILENCE_MAX_BYTE)
  assert.equal(silenceByte(-30), 102)
  assert.equal(silenceByte(-45), 26)
})

test('silentCuts with a higher threshold counts a louder stretch as silence', () => {
  const levels = new Uint8Array(80).fill(200)
  levels.fill(90, 20, 60)                          // about -32 dB for 2 s
  assert.deepEqual(silentCuts(levels, 0, 4000), [])
  assert.deepEqual(silentCuts(levels, 0, 4000, silenceByte(-30)), [{ startMs: 1100, endMs: 2900 }])
})

test('silentCuts: levels that stop just short of the clip still reach its end', () => {
  // The recorder's levels ended 22 ms before the file (a real clip, 2026-12-01):
  // the silence at the end must run to the end, not keep 0.1 s + 22 ms.
  const levels = new Uint8Array(363).fill(200)   // 18 150 ms
  levels.fill(0, 330)                             // silent from 16.5 s
  assert.deepEqual(silentCuts(levels, 4300, 18172), [{ startMs: 16600, endMs: 18172 }])
  assert.deepEqual(normalizeEdit({ startMs: 4300, endMs: 18172, cuts: silentCuts(levels, 4300, 18172) }), edit(4300, 16600))
})

test('autoThresholdByte: the middle of the gap between room noise and voice', () => {
  const levels = new Uint8Array(80)
  levels.fill(20, 0, 40)        // noise
  levels.fill(110, 40, 80).fill(100, 40, 60)   // voice 100..110
  // plateau of equal splits from 20 to 99: its middle
  assert.equal(autoThresholdByte(levels, 0, 4000), 60)
})

test('autoThresholdByte: kept between -45 and -25 dB', () => {
  assert.deepEqual([AUTO_DB_MIN, AUTO_DB_MAX], [-45, -25])
  const loud = new Uint8Array(80); loud.fill(100, 0, 40); loud.fill(250, 40)
  assert.equal(autoThresholdByte(loud, 0, 4000), silenceByte(-25))
  const quiet = new Uint8Array(80); quiet.fill(0, 0, 40); quiet.fill(51, 40)   // a gap, but low levels
  assert.equal(autoThresholdByte(quiet, 0, 4000), silenceByte(-45))
})

test('autoThresholdByte: no clear gap (all voice, all silence) falls back to -30 dB', () => {
  assert.equal(autoThresholdByte(new Uint8Array(80).fill(200), 0, 4000), silenceByte(-30))
  assert.equal(autoThresholdByte(new Uint8Array(80).fill(5), 0, 4000), silenceByte(-30))
  const close = new Uint8Array(80); close.fill(150, 0, 40); close.fill(180, 40)   // two groups 6 dB apart
  assert.equal(autoThresholdByte(close, 0, 4000), silenceByte(-30))
})

test('autoThresholdByte: only the trim counts', () => {
  const levels = new Uint8Array(120).fill(200)
  levels.fill(20, 0, 40)        // noise only before 2 s
  assert.equal(autoThresholdByte(levels, 2000, 6000), silenceByte(-30))
})

// ── Auto cut, run again (2026-12-02, design/AUTO-CUT-REDO.md) ──
const auto = (startMs: number, endMs: number) => ({ startMs, endMs, auto: true as const })
const hand = (startMs: number, endMs: number) => ({ startMs, endMs })

test('normalizeEdit keeps Auto cut\'s mark; a merge keeps it only when every part had it', () => {
  assert.deepEqual(normalizeEdit({ startMs: 0, endMs: 10000, cuts: [auto(2000, 3000), hand(5000, 6000)] }).cuts,
    [auto(2000, 3000), hand(5000, 6000)])
  assert.deepEqual(normalizeEdit({ startMs: 0, endMs: 10000, cuts: [auto(2000, 3000), hand(3100, 4000)] }).cuts, [hand(2000, 4000)])
  assert.deepEqual(normalizeEdit({ startMs: 0, endMs: 10000, cuts: [auto(2000, 3000), auto(3100, 4000)] }).cuts, [auto(2000, 4000)])
})

test('autoBase: the hand cuts, with the edges Auto cut moved put back', () => {
  assert.deepEqual(autoBase({ startMs: 1000, endMs: 8000, cuts: [auto(2000, 3000), hand(5000, 6000)] }, { endMs: 9000 }),
    { startMs: 1000, endMs: 9000, cuts: [hand(5000, 6000)] })
  assert.deepEqual(autoBase({ startMs: 1000, endMs: 8000, cuts: [hand(5000, 6000)] }),
    { startMs: 1000, endMs: 8000, cuts: [hand(5000, 6000)] })
})

test('autoCutEdit run again with a lower line takes cuts away and gives the edge back, hand cut kept', () => {
  const levels = new Uint8Array(200).fill(200)   // 10 s, loud
  levels.fill(10, 40, 80)                         // quiet 2..4 s
  levels.fill(10, 160, 200)                       // quiet 8..10 s (to the end)
  const base = { startMs: 0, endMs: 10000, cuts: [hand(5500, 6000)] }
  const first = autoCutEdit(base, levels, SILENCE_MAX_BYTE)
  assert.equal(first.edit.cuts.filter(c => c.auto).length, 1)
  assert.ok(first.edit.cuts.some(c => !c.auto && c.startMs === 5500))
  assert.ok(first.edit.endMs < 10000)
  assert.deepEqual(first.autoEdges, { endMs: 10000 })
  const again = autoCutEdit(autoBase(first.edit, first.autoEdges), levels, 0)
  assert.deepEqual(again.edit, { startMs: 0, endMs: 10000, cuts: [hand(5500, 6000)] })
  assert.equal(again.autoEdges, undefined)
})

test('keepAutoEdges: an edge moved by hand forgets where Auto cut found it and is pinned', () => {
  assert.deepEqual(keepAutoEdges({ startMs: 0, endMs: 10000 }, edit(500, 9000), edit(800, 9000)), { startPinned: true, endMs: 10000 })
  // the side's swallowed hand cuts go with it
  assert.deepEqual(keepAutoEdges({ startMs: 0, startCuts: [hand(100, 400)], endMs: 10000, endCuts: [hand(9500, 9800)] }, edit(500, 9000), edit(800, 9000)),
    { startPinned: true, endMs: 10000, endCuts: [hand(9500, 9800)] })
  assert.deepEqual(keepAutoEdges({ startMs: 0, endMs: 10000 }, edit(500, 9000), edit(800, 8000)), { startPinned: true, endPinned: true })
  assert.deepEqual(keepAutoEdges({ endMs: 10000 }, edit(500, 9000), edit(500, 9000, [[2000, 3000]])), { endMs: 10000 })
  assert.deepEqual(keepAutoEdges(undefined, edit(500, 9000), edit(800, 9000)), { startPinned: true })
  assert.equal(keepAutoEdges(undefined, edit(500, 9000), edit(500, 9000, [[2000, 3000]])), undefined)
  // a pin stays until something else moves that side
  assert.deepEqual(keepAutoEdges({ endPinned: true }, edit(500, 9000), edit(500, 9000, [[2000, 3000]])), { endPinned: true })
})

test('autoCutEdit: a pinned edge stays where the user put it, silence against it stays too', () => {
  // Jasper (2026-12-02): an end dragged out into a silent stretch snapped back
  // every time Auto cut came on again.
  const levels = new Uint8Array(200).fill(200)
  levels.fill(10, 40, 80)                         // quiet 2..4 s
  levels.fill(10, 160, 200)                       // quiet 8..10 s (to the end)
  const r = autoCutEdit({ startMs: 0, endMs: 10000, cuts: [] }, levels, SILENCE_MAX_BYTE, { endPinned: true })
  assert.equal(r.edit.endMs, 10000)
  assert.deepEqual(r.edit.cuts, [auto(2100, 3900)])
  assert.deepEqual(r.autoEdges, { endPinned: true })
})

test('autoCutEdit: a hand cut swallowed by an edge Auto cut moved comes back on a rerun', () => {
  // Code review (2026-12-02): an X cut at 1-2 s, silence 0-1.1 s: the start
  // moved to 2 s and the hand cut went with it; a rerun gave the start back
  // without the cut, so the second played again.
  const levels = new Uint8Array(200).fill(200)
  levels.fill(10, 0, 22)                          // quiet 0..1.1 s
  const first = autoCutEdit({ startMs: 0, endMs: 10000, cuts: [hand(1000, 2000)] }, levels, SILENCE_MAX_BYTE)
  assert.equal(first.edit.startMs, 2000)
  assert.deepEqual(first.autoEdges, { startMs: 0, startCuts: [hand(1000, 2000)] })
  const again = autoCutEdit(autoBase(first.edit, first.autoEdges), levels, 0)
  assert.deepEqual(again.edit, { startMs: 0, endMs: 10000, cuts: [hand(1000, 2000)] })
})

test('normalizeEdit keeps a cut\'s pinned sides; a merge keeps the pins of the sides it keeps', () => {
  const cut = (a: number, b: number, extra: object = {}) => ({ startMs: a, endMs: b, ...extra })
  assert.deepEqual(normalizeEdit({ startMs: 0, endMs: 10000, cuts: [cut(2000, 3000, { pinStart: true, pinEnd: true })] }).cuts,
    [cut(2000, 3000, { pinStart: true, pinEnd: true })])
  assert.deepEqual(normalizeEdit({ startMs: 0, endMs: 10000, cuts: [cut(2000, 3000, { pinStart: true, pinEnd: true }), cut(3100, 4000, { auto: true })] }).cuts,
    [cut(2000, 4000, { pinStart: true })])
})

test('autoCutEdit: silence against a cut handle the user dragged stays (it is not merged into the cut)', () => {
  // Jasper (2026-12-02): a cut's start dragged from 6.7 s to 8.52 s snapped
  // back every time Auto cut came on, the quiet 6.7-8.5 s merging into it.
  const levels = new Uint8Array(300).fill(200)    // 15 s, loud
  levels.fill(10, 134, 170)                       // quiet 6.7..8.5 s
  levels.fill(10, 240, 260)                       // quiet 12..13 s
  const pinned = { startMs: 8500, endMs: 10750, pinStart: true as const }
  const r = autoCutEdit({ startMs: 0, endMs: 15000, cuts: [pinned] }, levels, SILENCE_MAX_BYTE)
  assert.deepEqual(r.edit.cuts, [pinned, auto(12100, 12900)])
  // not pinned: merged, as before
  const loose = autoCutEdit({ startMs: 0, endMs: 15000, cuts: [hand(8500, 10750)] }, levels, SILENCE_MAX_BYTE)
  assert.equal(loose.edit.cuts[0].startMs, 6800)
})
