import { test } from 'node:test'
import assert from 'node:assert/strict'
import { watermarkOn } from '../shared/watermark.ts'

test('watermark is on unless the setting is false', () => {
  assert.equal(watermarkOn({ addWatermark: true }), true)
  assert.equal(watermarkOn({ addWatermark: false }), false)
})

test('a store from an older build (no key) keeps the watermark', () => {
  assert.equal(watermarkOn({}), true)
})
