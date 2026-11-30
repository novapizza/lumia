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
  const f = silent(); f[6] = -20                 // about 140 Hz
  assert.deepEqual(bandLevels(f, SR, 2048), [1, 0, 0, 0, 0])
  const g = silent(); g[128] = -20               // 3000 Hz
  assert.deepEqual(bandLevels(g, SR, 2048), [0, 0, 0, 0, 1])
})

test('the dB range: -90 is 0, -55 is 0.5, louder than -20 clamps to 1', () => {
  const f = silent(); f[6] = -55; f[30] = 0      // band 0 half, band 2 (about 700 Hz) full
  const l = bandLevels(f, SR, 2048)
  assert.equal(l[0], 0.5)
  assert.equal(l[2], 1)
})

test('outside 100 Hz to 4 kHz is ignored', () => {
  const f = silent(); f[2] = 0; f[200] = 0       // about 47 Hz and 4.7 kHz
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
