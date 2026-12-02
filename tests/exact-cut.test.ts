import { test } from 'node:test'
import assert from 'node:assert/strict'
import { keyframesAround, planPiece, ffconcatList, withinJoinTolerance, headEncoderConfig, MIN_HEAD_MS } from '../shared/exact-cut.ts'
import { computeVideoBitrate } from '../shared/recording.ts'

const kf = (t: number) => ({ track: 1, timeMs: t, keyframe: true, data: new Uint8Array(1) })
const fr = (t: number) => ({ track: 1, timeMs: t, keyframe: false, data: new Uint8Array(1) })
const blocks = [kf(0), fr(250), kf(500), fr(750), kf(1000), fr(1250)]

test('keyframesAround: the keyframe at or before the start, and the first after it', () => {
  assert.deepEqual(keyframesAround(blocks, 600, 2000), { pMs: 500, kMs: 1000 })
  assert.deepEqual(keyframesAround(blocks, 500, 2000), { pMs: 500, kMs: 1000 })
  assert.deepEqual(keyframesAround(blocks, 600, 900), { pMs: 500, kMs: null })
  assert.equal(keyframesAround([fr(100), kf(500)], 200, 2000), null)
})

test('keyframesAround: K at least 0.1 s after S, so a head always holds an audio packet', () => {
  // A real edit (2026-12-02): S 3650, next keyframe 3669; a 19 ms head had no
  // Opus packet (60 ms each) and the whole trim fell back.
  assert.equal(MIN_HEAD_MS, 100)
  assert.deepEqual(keyframesAround(blocks, 480, 2000), { pMs: 0, kMs: 1000 })
  assert.deepEqual(keyframesAround(blocks, 380, 2000), { pMs: 0, kMs: 500 })
  assert.deepEqual(keyframesAround(blocks, 950, 2000), { pMs: 500, kMs: null }) // none before E after the skip: the whole piece is head
})

test('keyframesAround: only the video track counts', () => {
  const mixed = [kf(0), { track: 2, timeMs: 700, keyframe: true, data: new Uint8Array(1) }, kf(1000)]
  assert.deepEqual(keyframesAround(mixed, 600, 2000, 1), { pMs: 0, kMs: 1000 })
})

test('planPiece: head to the next keyframe, tail copied from it', () => {
  assert.deepEqual(planPiece(600, 2000, 500, 1000), { head: { fromMs: 600, toMs: 1000 }, tail: { fromMs: 1000, toMs: 2000 } })
})

test('planPiece: a start on a keyframe has no head; no keyframe before the end, no tail', () => {
  assert.deepEqual(planPiece(500, 2000, 500, 1000), { tail: { fromMs: 500, toMs: 2000 } })
  assert.deepEqual(planPiece(600, 900, 500, null), { head: { fromMs: 600, toMs: 900 } })
})

test('ffconcatList: each part with its planned length, quotes escaped like cutWebm', () => {
  const list = ffconcatList([{ path: "/a/it's.webm", durationMs: 400 }, { path: '/a/b.webm', durationMs: 5750.4 }])
  assert.equal(list, "ffconcat version 1.0\nfile '/a/it'\\''s.webm'\nduration 0.400\nfile '/a/b.webm'\nduration 5.750\n")
})

test('withinJoinTolerance: 40 ms per join plus 40 ms', () => {
  assert.equal(withinJoinTolerance(13_880, 13_750, 5), true)
  assert.equal(withinJoinTolerance(14_100, 13_750, 5), false)
  assert.equal(withinJoinTolerance(13_510, 13_750, 5), true)  // 240 ms: right at the limit
  assert.equal(withinJoinTolerance(13_500, 13_750, 5), false)
})

test('headEncoderConfig: the source codec, a VP9 level that fits the size, twice the recorder\'s bitrate', () => {
  assert.equal(headEncoderConfig('V_VP9', 3840, 2160, 30).codec, 'vp09.00.51.08')
  assert.equal(headEncoderConfig('V_VP9', 1920, 1080, 30).codec, 'vp09.00.41.08')
  assert.equal(headEncoderConfig('V_VP9', 1280, 720, 30).codec, 'vp09.00.31.08')
  assert.equal(headEncoderConfig('V_VP9', 2560, 1440, 30).codec, 'vp09.00.50.08')
  assert.equal(headEncoderConfig('V_VP9', 5120, 2880, 30).codec, 'vp09.00.61.08')
  assert.equal(headEncoderConfig('V_VP8', 1920, 1080, 30).codec, 'vp8')
  const c = headEncoderConfig('V_VP9', 1920, 1080, 30)
  assert.equal(c.bitrate, 2 * computeVideoBitrate(1920, 1080, 30))
  assert.equal(c.width, 1920)
  assert.equal(c.height, 1080)
  assert.equal(c.framerate, 30)
  assert.equal(headEncoderConfig('V_VP9', 7680, 4320, 60).bitrate, 24_000_000) // twice the recorder's 12 Mb/s cap
})
