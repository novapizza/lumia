import { test } from 'node:test'
import assert from 'node:assert/strict'
import { peakDb, dbToByte, byteToUnit, LevelSampler, barLevels, waveformGeometry } from '../shared/audio-levels.ts'

const near = (a: number, b: number, eps = 0.01) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`)

test('peak level in dBFS', () => {
  near(peakDb(new Float32Array([0, 0.5, -1])), 0)
  near(peakDb(Float32Array.of(0.01)), -40)
  assert.equal(peakDb(new Float32Array(4)), -Infinity)
})

test('dB to a byte: -50 dB and quieter is 0, 0 dB is 255', () => {
  assert.equal(dbToByte(0), 255)
  assert.equal(dbToByte(-50), 0)
  assert.equal(dbToByte(-80), 0)
  assert.equal(dbToByte(-Infinity), 0)
  assert.equal(dbToByte(-25), 128)
  assert.equal(dbToByte(6), 255)
  assert.equal(byteToUnit(255), 1)
  assert.equal(byteToUnit(0), 0)
})

test('the sampler keeps the loudest sample per 50 ms slot and fills slots a late timer skipped', () => {
  const s = new LevelSampler()
  s.add(0, -10)
  s.add(49, -5)
  s.add(120, -30)
  assert.deepEqual([...s.bytes()], [dbToByte(-5), dbToByte(-30), dbToByte(-30)])
})

test('a sample from before the last one is ignored (the clock only moves forward)', () => {
  const s = new LevelSampler()
  s.add(100, -10)
  s.add(20, 0)
  assert.deepEqual([...s.bytes()], [dbToByte(-10), dbToByte(-10), dbToByte(-10)])
})

test('each bar gets the loudest slot it covers', () => {
  assert.deepEqual(barLevels(Uint8Array.of(0, 255, 0, 0), 2), [1, 0])
})

test('more bars than slots: every bar has a level', () => {
  const out = barLevels(Uint8Array.of(0, 128, 255), 6)
  assert.equal(out.length, 6)
  assert.ok(out.every(v => typeof v === 'number' && v >= 0 && v <= 1))
})

test('no levels or no bars: nothing', () => {
  assert.deepEqual(barLevels(new Uint8Array(0), 5), [])
  assert.deepEqual(barLevels(Uint8Array.of(10), 0), [])
})

test('geometry: 2px bars 1px apart from the bottom, edges grown 1px left, right and up', () => {
  const g = waveformGeometry([0, 1], 24)
  assert.deepEqual(g.bars, [{ x: 1, y: 23, w: 2, h: 1 }, { x: 4, y: 1, w: 2, h: 23 }])
  assert.deepEqual(g.edges, [{ x: 0, y: 22, w: 4, h: 2 }, { x: 3, y: 0, w: 4, h: 24 }])
})
