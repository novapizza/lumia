import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { readWebm, writeWebmVideo } from '../shared/webm.ts'

const fixture = new Uint8Array(readFileSync(new URL('./fixtures/tiny-vp9.webm', import.meta.url)))

test('readWebm: the video track of a file ffmpeg wrote', () => {
  const r = readWebm(fixture)
  assert.equal(r.timecodeScaleNs, 1_000_000)
  assert.equal(r.video?.codecId, 'V_VP9')
  assert.equal(r.video?.width, 64)
  assert.equal(r.video?.height, 36)
})

test('readWebm: its blocks, in order, with the keyframes ffmpeg made', () => {
  const r = readWebm(fixture)
  const v = r.blocks.filter(b => b.track === r.video!.trackNumber)
  assert.equal(v.length, 60)
  assert.equal(v[0].keyframe, true)
  assert.deepEqual(v.filter(b => b.keyframe).map(b => b.timeMs), [0, 500, 1000, 1500])
  for (let i = 1; i < v.length; i++) assert.ok(v[i].timeMs > v[i - 1].timeMs)
  assert.ok(v.every(b => b.data.length > 0))
})

test('writeWebmVideo: what it writes reads back the same', () => {
  const frames = [
    { timeMs: 0, keyframe: true, data: new Uint8Array([1, 2, 3]) },
    { timeMs: 33, keyframe: false, data: new Uint8Array([4, 5]) },
    { timeMs: 67, keyframe: false, data: new Uint8Array(300).fill(7) },
  ]
  const codecPrivate = new Uint8Array([9, 9])
  const colour = new Uint8Array([0x55, 0xb9, 0x81, 0x01]) // a raw Colour body (MatrixCoefficients 1)
  const out = writeWebmVideo({ codecId: 'V_VP9', width: 3840, height: 2160, codecPrivate, colour, durationMs: 100, frames })
  const r = readWebm(out)
  assert.equal(r.video?.codecId, 'V_VP9')
  assert.equal(r.video?.width, 3840)
  assert.equal(r.video?.height, 2160)
  assert.deepEqual(r.video?.codecPrivate, codecPrivate)
  assert.deepEqual(r.video?.colour, colour)
  assert.deepEqual(r.blocks.map(b => ({ timeMs: b.timeMs, keyframe: b.keyframe, data: b.data })), frames)
})

test('writeWebmVideo: a frame past 32.767 s starts a new cluster and keeps its time', () => {
  const frames = [
    { timeMs: 0, keyframe: true, data: new Uint8Array([1]) },
    { timeMs: 40_000, keyframe: false, data: new Uint8Array([2]) },
  ]
  const r = readWebm(writeWebmVideo({ codecId: 'V_VP8', width: 64, height: 36, durationMs: 40_033, frames }))
  assert.deepEqual(r.blocks.map(b => b.timeMs), [0, 40_000])
  assert.equal(r.video?.codecId, 'V_VP8')
})

test('readWebm: an empty or broken buffer throws, never hangs', () => {
  assert.throws(() => readWebm(new Uint8Array(0)))
  assert.throws(() => readWebm(new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0xff])))
})
