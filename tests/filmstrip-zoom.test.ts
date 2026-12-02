import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  maxZoomSpanMs, fullView, clampView, isZoomed, zoomAt, panBy, follow, visiblePart, stripLayout, waveformLayout,
} from '../src/lib/filmstrip-zoom.ts'

const MIN8 = 480_000

test('maxZoomSpanMs: one 3px bar per 50 ms level slot', () => {
  assert.ok(Math.abs(maxZoomSpanMs(1100) - 18333.33) < 0.01)
})

test('zoomAt: the anchor keeps its place across the view', () => {
  assert.deepEqual(zoomAt(fullView(MIN8), 240_000, 2, MIN8, 18_000), { startMs: 120_000, spanMs: 240_000 })
  assert.equal(zoomAt(fullView(MIN8), 0, 2, MIN8, 18_000).startMs, 0)
})

test('zoomAt: never past the max zoom, never out past the whole clip', () => {
  assert.equal(zoomAt(fullView(MIN8), 100_000, 1000, MIN8, 18_000).spanMs, 18_000)
  assert.deepEqual(zoomAt({ startMs: 100_000, spanMs: 60_000 }, 120_000, 0.001, MIN8, 18_000), fullView(MIN8))
})

test('zoomAt: a clip shorter than the max zoom span does not zoom', () => {
  assert.deepEqual(zoomAt(fullView(5000), 2500, 4, 5000, 18_000), fullView(5000))
  assert.equal(isZoomed(zoomAt(fullView(5000), 2500, 4, 5000, 18_000), 5000), false)
})

test('isZoomed: only when less than the whole clip shows', () => {
  assert.equal(isZoomed(fullView(MIN8), MIN8), false)
  assert.equal(isZoomed({ startMs: 0, spanMs: 60_000 }, MIN8), true)
})

test('panBy: stops at the clip\'s ends', () => {
  assert.equal(panBy({ startMs: 0, spanMs: 60_000 }, -5000, MIN8).startMs, 0)
  assert.equal(panBy({ startMs: 400_000, spanMs: 60_000 }, 50_000, MIN8).startMs, 420_000)
  assert.equal(panBy({ startMs: 100_000, spanMs: 60_000 }, 5000, MIN8).startMs, 105_000)
})

test('follow: jumps so the playhead is at the left edge going forward, the right going back', () => {
  assert.equal(follow({ startMs: 0, spanMs: 60_000 }, 61_000, MIN8).startMs, 61_000)
  assert.equal(follow({ startMs: 100_000, spanMs: 60_000 }, 90_000, MIN8).startMs, 30_000)
  assert.equal(follow({ startMs: 0, spanMs: 60_000 }, 470_000, MIN8).startMs, 420_000) // not past the clip's end
})

test('follow: playing forward from before the view lands at the left edge, not the right', () => {
  // Play after panning ahead of the playhead: one jump, not two.
  assert.equal(follow({ startMs: 100_000, spanMs: 60_000 }, 90_000, MIN8, true).startMs, 90_000)
  assert.equal(follow({ startMs: 100_000, spanMs: 60_000 }, 170_000, MIN8, false).startMs, 110_000)
})

test('follow: a playhead in view leaves the view as it is', () => {
  const v = { startMs: 0, spanMs: 60_000 }
  assert.equal(follow(v, 30_000, MIN8), v)
  assert.equal(follow(v, 60_000, MIN8), v)
})

test('clampView: inside the clip, span within min and whole', () => {
  assert.equal(clampView({ startMs: 470_000, spanMs: 60_000 }, MIN8, 18_000).startMs, 420_000)
  assert.equal(clampView({ startMs: 0, spanMs: 1000 }, MIN8, 18_000).spanMs, 18_000)
  assert.deepEqual(clampView({ startMs: 100, spanMs: 9e9 }, MIN8, 18_000), fullView(MIN8))
  // A window grown while zoomed in fully: the min span grows past the view.
  assert.deepEqual(clampView({ startMs: 470_000, spanMs: 10_000 }, MIN8, 18_000), { startMs: 462_000, spanMs: 18_000 })
})

test('visiblePart: the part of a stretch inside the view, or null', () => {
  assert.deepEqual(visiblePart(10, 20, { startMs: 15, spanMs: 100 }), { fromMs: 15, toMs: 20 })
  assert.deepEqual(visiblePart(0, 500, { startMs: 15, spanMs: 100 }), { fromMs: 15, toMs: 115 })
  assert.equal(visiblePart(200, 300, { startMs: 15, spanMs: 100 }), null)
  assert.equal(visiblePart(0, 10, { startMs: 15, spanMs: 100 }), null)
})

test('stripLayout: not zoomed it is today\'s slots', () => {
  const l = stripLayout(1100, 60, fullView(MIN8), MIN8, 20)
  assert.equal(l.slots, 11)
  assert.equal(l.offsetPx, 0)
  assert.equal(l.first, 0)
  assert.equal(l.last, 10)
})

test('stripLayout: zoomed, one slot per 16:9 tile along the zoomed clip, only those in view', () => {
  const v = { startMs: 240_000, spanMs: 48_000 } // 10x
  const l = stripLayout(1100, 60, v, MIN8, 20)
  assert.equal(l.slots, Math.ceil(11_000 / (60 * 16 / 9)))
  assert.equal(l.slotPx, 11_000 / l.slots)
  assert.equal(l.offsetPx, 5500)
  assert.equal(l.first, Math.floor(5500 / l.slotPx))
  assert.equal(l.last, Math.ceil(6600 / l.slotPx) - 1)
})

test('waveformLayout: bars over the zoomed width, only those in view', () => {
  const full = waveformLayout(1100, fullView(MIN8), MIN8)
  assert.equal(full.bars, 366)
  assert.equal(full.offsetPx, 0)
  assert.equal(full.first, 0)
  assert.equal(full.last, 365)
  const z = waveformLayout(1100, { startMs: 240_000, spanMs: 48_000 }, MIN8)
  assert.equal(z.bars, Math.floor((11_000 - 1) / 3))
  assert.equal(z.offsetPx, 5500)
  assert.ok(z.first <= Math.floor((5500 - 1) / 3) && z.first >= Math.floor((5500 - 1) / 3) - 1)
  assert.ok(z.last >= Math.ceil((6600 - 1) / 3) - 1 && z.last < z.bars)
})
