import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  INTERFACE_SIZES, toInterfaceSize, trafficLightPosition, titleBarOverlayHeight, minWindowSize, growToMinimum,
} from '../shared/interface-size.ts'

test('the steps are 100, 110, 125 and 150%', () => {
  assert.deepEqual([...INTERFACE_SIZES], [1, 1.1, 1.25, 1.5])
})

test('toInterfaceSize keeps a step and turns anything else into 1', () => {
  for (const z of INTERFACE_SIZES) assert.equal(toInterfaceSize(z), z)
  for (const bad of [0.9, 1.2, 2, 0, -1, NaN, '1.25', null, undefined, {}]) assert.equal(toInterfaceSize(bad), 1)
})

test('traffic lights: (20, 19) at 100%, centred on the zoomed 52px bar', () => {
  assert.deepEqual(trafficLightPosition(1), { x: 20, y: 19 })
  assert.deepEqual(trafficLightPosition(1.1), { x: 22, y: 22 })
  assert.deepEqual(trafficLightPosition(1.25), { x: 25, y: 26 })
  assert.deepEqual(trafficLightPosition(1.5), { x: 30, y: 32 })
  // The 14px circles' centre is within half a point of the bar's centre.
  for (const z of INTERFACE_SIZES) assert.ok(Math.abs(trafficLightPosition(z).y + 7 - 26 * z) <= 0.5)
})

test('Windows title bar overlay height follows the bar', () => {
  assert.deepEqual(INTERFACE_SIZES.map(titleBarOverlayHeight), [52, 57, 65, 78])
})

test('minimum window size grows with the size, capped by the work area', () => {
  const big = { width: 2560, height: 1415 }
  assert.deepEqual(minWindowSize(1, big), { width: 900, height: 600 })
  assert.deepEqual(minWindowSize(1.1, big), { width: 990, height: 660 })
  assert.deepEqual(minWindowSize(1.25, big), { width: 1125, height: 750 })
  assert.deepEqual(minWindowSize(1.5, big), { width: 1350, height: 900 })
  assert.deepEqual(minWindowSize(1.5, { width: 1280, height: 775 }), { width: 1280, height: 775 })
})

test('growToMinimum leaves a big enough window alone', () => {
  const work = { x: 0, y: 25, width: 1440, height: 875 }
  assert.equal(growToMinimum({ x: 100, y: 100, width: 1250, height: 700 }, { width: 900, height: 600 }, work), null)
  assert.equal(growToMinimum({ x: 100, y: 100, width: 1250, height: 700 }, { width: 1250, height: 700 }, work), null)
})

test('growToMinimum grows right and down, and moves back only to stay in the work area', () => {
  const work = { x: 0, y: 25, width: 1440, height: 875 }
  // Room enough: the top-left corner stays.
  assert.deepEqual(growToMinimum({ x: 50, y: 40, width: 1250, height: 700 }, { width: 1350, height: 875 }, work),
    { x: 50, y: 25, width: 1350, height: 875 })
  // Near the right edge: moved left just enough.
  assert.deepEqual(growToMinimum({ x: 300, y: 100, width: 1000, height: 650 }, { width: 1350, height: 650 }, work),
    { x: 90, y: 100, width: 1350, height: 650 })
  // A second display to the left (negative x) works the same way.
  const left = { x: -1920, y: 0, width: 1920, height: 1050 }
  assert.deepEqual(growToMinimum({ x: -1000, y: 500, width: 900, height: 600 }, { width: 1350, height: 900 }, left),
    { x: -1350, y: 150, width: 1350, height: 900 })
})
