import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseMissionControlIds, missionControlOpened } from '../electron/mission-control.ts'

test('the helper line is read as window ids', () => {
  assert.deepEqual(parseMissionControlIds('39,88661,88662'), [39, 88661, 88662])
  assert.deepEqual(parseMissionControlIds('  39 '), [39])
})

test('an empty or broken helper line means no windows', () => {
  assert.deepEqual(parseMissionControlIds(''), [])
  assert.deepEqual(parseMissionControlIds('null'), [])
  assert.deepEqual(parseMissionControlIds('39,,x'), [39])
})

test('a Dock window already on screen when the overlay opened is not Mission Control', () => {
  // "Click wallpaper to reveal desktop: Always" keeps a full-display Dock
  // window (layer 20) on screen the whole time (user report, 2026-11-30).
  assert.equal(missionControlOpened([39], new Set([39])), false)
})

test('a full-display window that appears after the overlay opened is Mission Control', () => {
  // macOS 27.2: Mission Control brings a WindowManager window per display.
  assert.equal(missionControlOpened([39, 88661, 88662], new Set([39])), true)
  assert.equal(missionControlOpened([39, 88661], new Set()), true)
})

test('nothing on screen is not Mission Control', () => {
  assert.equal(missionControlOpened([], new Set()), false)
  assert.equal(missionControlOpened([], new Set([39])), false)
})
